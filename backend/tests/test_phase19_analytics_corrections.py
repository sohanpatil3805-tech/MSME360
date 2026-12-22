"""Monthly averages and expense categories on the Analytics and Cash Flow pages."""

from datetime import date
from decimal import Decimal as D
from io import StringIO

from django.core.management import call_command
from rest_framework.test import APITestCase

from apps.accounts.models import User, UserRole
from apps.businesses.models import Business
from apps.core.demo_data.generator import DEFAULT_DEMO_OWNER_EMAIL
from apps.financial_data.models import (
    FinancialTransaction,
    TransactionDirection,
    TransactionType,
)
from apps.memberships.models import BusinessMembership, MembershipRole

REFERENCE = "2026-12-22"
WINDOWS = ("30d", "90d", "6m", "12m", "current_fy")


class AnalyticsRequests(APITestCase):
    def _data(self, path, **params):
        response = self.client.get(
            f"/api/v1/businesses/{self.business.id}/{path}/",
            {"reference_date": REFERENCE, **params},
        )
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["data"]

    def _check_categories(self, **window):
        overview = self._data("analytics/overview", **window)
        dates = {"date_from": overview["date_from"], "date_to": overview["date_to"]}
        analytics = self._data("analytics/expenses", **window)["categories"]
        cashflow = self._data("cashflow/categories", **dates)["expenses"]
        summary = self._data("cashflow/summary", **dates)
        for rows in (analytics, cashflow):
            self.assertEqual(sum(D(r["amount"]) for r in rows), D(overview["total_expenses"]))
        self.assertEqual(summary["total_expenses"], overview["total_expenses"])


class MonthlyAverageTests(AnalyticsRequests):
    def setUp(self):
        self.owner = User.objects.create_user(
            email="avg.owner@msme360.example",
            password="Test-pass-123!",
            first_name="Test",
            role=UserRole.MSME_OWNER,
        )
        self.business = Business.objects.create(
            business_name="Average Works", business_code="AVG-001", created_by=self.owner
        )
        BusinessMembership.objects.create(
            business=self.business, user=self.owner, role=MembershipRole.OWNER
        )
        self.client.force_authenticate(user=self.owner)

    def _add(self, day, amount, kind=TransactionType.SALES, category="SALES"):
        credit = kind in (TransactionType.SALES, TransactionType.OWNER_CONTRIBUTION)
        FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=day,
            transaction_type=kind,
            category=category,
            amount=D(amount),
            direction=TransactionDirection.CREDIT if credit else TransactionDirection.DEBIT,
        )

    def _average(self, **window):
        data = self._data("analytics/overview", **window)
        return data["average_months"], D(data["avg_monthly_revenue"])

    def test_each_window_is_divided_by_its_length_in_months(self):
        # 31000 on the 5th, 15th and 20th of every month since January 2025
        for index in range(24):
            for day in (5, 15, 20):
                self._add(date(2025 + index // 12, index % 12 + 1, day), "31000")

        self.assertEqual(self._average(period="12m"), (12.0, D("93000.00")))
        self.assertEqual(self._average(period="previous_fy"), (12.0, D("93000.00")))
        # 23 Nov to 22 Dec has 3 sales, daily rows must not become the divisor
        self.assertEqual(self._average(period="30d"), (1.0, D("93000.00")))
        # 24 Sep to 22 Dec: 7/30 + 1 + 1 + 22/31 = 2.94 months, 9 sales
        self.assertEqual(self._average(period="90d"), (2.94, D("94897.96")))
        # 1 April to 22 December: 8 + 22/31 months, 27 sales
        self.assertEqual(self._average(period="current_fy"), (8.71, D("96096.44")))
        self.assertEqual(
            self._average(date_from="2026-10-01", date_to="2026-11-30"), (2.0, D("93000.00"))
        )
        self.assertEqual(
            self._average(date_from="2026-02-01", date_to="2026-02-28"), (1.0, D("93000.00"))
        )
        # half of November plus half of October, 5 October is outside
        self.assertEqual(
            self._average(date_from="2026-10-17", date_to="2026-11-15"), (1.0, D("93000.00"))
        )

    def test_same_average_for_daily_weekly_and_monthly_rows(self):
        for month in range(1, 13):
            self._add(date(2026, month, 1), "5000")
        seen = {}
        for start, end in (("10-01", "10-31"), ("08-01", "10-31"), ("01-01", "11-30")):
            data = self._data(
                "analytics/overview", date_from=f"2026-{start}", date_to=f"2026-{end}"
            )
            seen[data["granularity"]] = data["avg_monthly_revenue"]
        self.assertEqual(
            seen, {"daily": "5000.00", "weekly": "5000.00", "monthly": "5000.00"}
        )

    def test_short_new_and_empty_periods(self):
        self.assertEqual(self._average(period="90d"), (0.0, D("0.00")))

        # records start in November, so the year is divided by Nov + 22 days of Dec
        self._add(date(2026, 11, 10), "17100")
        self.assertEqual(self._average(period="12m"), (1.71, D("10000.00")))
        # 3 days are not scaled up to a month
        self.assertEqual(
            self._average(date_from="2026-11-09", date_to="2026-11-11"), (1.0, D("17100.00"))
        )
        self.assertEqual(
            self._average(date_from="2026-01-01", date_to="2026-03-31"), (0.0, D("0.00"))
        )

    def test_month_without_records_counts_and_passport_stays_the_same(self):
        for month in (1, 2, 3, 4, 5, 7, 8, 9, 10, 11):
            self._add(date(2026, month, 10), "11000")
        self._add(date(2025, 12, 10), "11000")
        window = {"date_from": "2025-12-01", "date_to": "2026-11-30"}
        data = self._data("analytics/overview", **window)
        self.assertEqual(data["months_with_data"], 11)
        self.assertEqual(self._average(**window), (12.0, D("10083.33")))

        passport = self._data("credit-passport")["financial_summary"]
        self.assertEqual(passport["months_with_data"], 11)
        self.assertEqual(passport["average_monthly_revenue"], "11000.00")

    def test_owner_draws_and_transfers_are_not_expense_categories(self):
        day = date(2026, 12, 10)
        self._add(day, "600", TransactionType.EXPENSE, "RENT")
        self._add(day, "300", TransactionType.LOAN_REPAYMENT, "LOAN_EMI")
        self._add(day, "5000", TransactionType.OWNER_DRAW, "OWNER_DRAW")
        self._add(day, "2000", TransactionType.BANK_TRANSFER, "TRANSFER")
        # a draw saved under a normal category must not leak in either
        self._add(day, "70", TransactionType.OWNER_DRAW, "RENT")
        # previous 30 days: only the 300 of rent is a real expense
        self._add(date(2026, 11, 10), "300", TransactionType.EXPENSE, "RENT")
        self._add(date(2026, 11, 10), "900", TransactionType.OWNER_DRAW, "RENT")

        for window in WINDOWS:
            self._check_categories(period=window)
        data = self._data("analytics/expenses", period="30d")
        self.assertEqual(
            [(r["category"], r["amount"], r["share_percent"]) for r in data["categories"]],
            [("RENT", "600.00", 66.7), ("LOAN_EMI", "300.00", 33.3)],
        )
        self.assertEqual(
            data["change_insights"],
            ["Rent expenses increased by 100.0% compared with the previous period."],
        )
        # cash outflows still show all the money that left
        outflows = self._data("cashflow/categories", period="30d")["outflows"]
        self.assertEqual(sum(D(r["amount"]) for r in outflows), D("7970"))


class ManufacturingDemoTests(AnalyticsRequests):
    @classmethod
    def setUpTestData(cls):
        call_command(
            "seed_demo_data",
            "--scenario",
            "manufacturing",
            "--seed",
            "42",
            "--reference-date",
            REFERENCE,
            stdout=StringIO(),
        )
        cls.business = Business.objects.get(business_code="DEMO-MFG-001")

    def setUp(self):
        self.client.force_authenticate(user=User.objects.get(email=DEFAULT_DEMO_OWNER_EMAIL))

    def test_averages(self):
        for period, months in (("30d", D("1")), ("90d", D("2.94")), ("12m", D("12"))):
            data = self._data("analytics/overview", period=period)
            self.assertEqual(D(str(data["average_months"])), months)
            for total, average in (
                ("total_revenue", "avg_monthly_revenue"),
                ("total_expenses", "avg_monthly_expenses"),
            ):
                self.assertGreater(D(data[total]), 0)
                self.assertAlmostEqual(D(data[average]) * months, D(data[total]), delta=D("0.1"))
            # daily and weekly rows are more than the months
            if period != "12m":
                self.assertGreater(len(data["monthly_series"]), 3)
                self.assertLessEqual(data["months_with_data"], 4)

    def test_categories_add_up(self):
        for window in WINDOWS:
            self._check_categories(period=window)
