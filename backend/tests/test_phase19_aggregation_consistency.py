"""Totals must use every eligible transaction, not one page of the list (Phase 19 audit)."""

from datetime import date, timedelta
from decimal import Decimal as D

from rest_framework.test import APITestCase

from apps.accounts.models import User, UserRole
from apps.businesses.models import Business
from apps.financial_data.health_services import collect_inputs
from apps.financial_data.models import (
    FinancialTransaction,
    ReconciliationStatus,
    TransactionDirection,
    TransactionType,
)
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePaymentStatus,
    InvoiceType,
    Supplier,
)
from apps.memberships.models import BusinessMembership, MembershipRole

REFERENCE = "2026-12-15"
SALE = D("1000.00")
COST = D("400.00")
CREDITS = {
    TransactionType.SALES,
    TransactionType.LOAN_DISBURSEMENT,
    TransactionType.OWNER_CONTRIBUTION,
}


class AggregationConsistencyTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user(
            email="agg.owner@msme360.example",
            password="Test-pass-123!",
            first_name="Test",
            role=UserRole.MSME_OWNER,
        )
        cls.business = cls._business("AGG-001", cls.owner)
        # 13 months from December 2025 to December 2026, 10 sales and 10 costs in each = 260 rows
        rows = []
        for index in range(13):
            year, month = (2025, 12) if index == 0 else (2026, index)
            for day in range(1, 11):
                rows.append(cls._row(date(year, month, day), SALE, TransactionType.SALES))
                rows.append(cls._row(date(year, month, day), COST, TransactionType.EXPENSE))
        FinancialTransaction.objects.bulk_create(rows)

    @classmethod
    def _business(cls, code, owner):
        business = Business.objects.create(
            business_name=f"Business {code}", business_code=code, created_by=owner
        )
        BusinessMembership.objects.create(business=business, user=owner, role=MembershipRole.OWNER)
        return business

    @classmethod
    def _row(cls, day, amount, kind, business=None, **extra):
        return FinancialTransaction(
            business=business or cls.business,
            transaction_date=day,
            transaction_type=kind,
            category=kind,
            amount=amount,
            direction=(
                TransactionDirection.CREDIT if kind in CREDITS else TransactionDirection.DEBIT
            ),
            reconciliation_status=extra.pop(
                "reconciliation_status", ReconciliationStatus.RECONCILED
            ),
            **extra,
        )

    def setUp(self):
        self.client.force_authenticate(user=self.owner)

    def _get(self, path, business=None, **params):
        target = business or self.business
        response = self.client.get(
            f"/api/v1/businesses/{target.id}/{path}/", {"reference_date": REFERENCE, **params}
        )
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def _data(self, path, business=None, **params):
        return self._get(path, business, **params)["data"]

    def test_dashboard_totals_include_all_260_transactions(self):
        summary = self._data("cashflow/summary", period="all")
        self.assertEqual(summary["transaction_count"], 260)
        self.assertEqual(D(summary["total_revenue"]), SALE * 130)
        self.assertEqual(D(summary["total_expenses"]), COST * 130)
        self.assertEqual(D(summary["net_operating_profit"]), (SALE - COST) * 130)

        trends = self._data("cashflow/trends", period="all", granularity="monthly")
        self.assertEqual(len(trends["series"]), 13)
        self.assertEqual(sum(D(r["revenue"]) for r in trends["series"]), SALE * 130)

        expenses = self._data("cashflow/categories", period="all")["expenses"]
        self.assertEqual(sum(D(r["amount"]) for r in expenses), COST * 130)

    def test_list_stays_paginated_and_does_not_change_the_totals(self):
        for size, expected in ((5, 5), (100, 100), (1000, 100)):
            page = self._get("transactions", page_size=size)
            self.assertEqual(len(page["data"]), expected)
            self.assertEqual(page["meta"]["pagination"]["count"], 260)
            summary = self._data("cashflow/summary", period="all", page_size=size, page=2)
            self.assertEqual(D(summary["total_revenue"]), SALE * 130)

    def test_all_modules_agree_for_the_same_period(self):
        passport = self._data("credit-passport")["financial_summary"]
        dates = {"date_from": passport["date_from"], "date_to": passport["date_to"]}
        self.assertEqual(dates, {"date_from": "2025-12-01", "date_to": "2026-11-30"})
        self.assertEqual(passport["transaction_count"], 240)
        self.assertEqual(D(passport["revenue"]), SALE * 120)

        summary = self._data("cashflow/summary", **dates)
        analytics = self._data("analytics/overview", **dates)
        months = collect_inputs(self.business, date.fromisoformat(REFERENCE)).months
        for other in (summary, analytics):
            self.assertEqual(other["transaction_count"], passport["transaction_count"])
            self.assertEqual(other["total_revenue"], passport["revenue"])
            self.assertEqual(other["total_expenses"], passport["expenses"])
            self.assertEqual(other["total_inflows"], passport["cash_inflow"])
            self.assertEqual(other["total_outflows"], passport["cash_outflow"])
            self.assertEqual(other["net_cash_movement"], passport["net_cash_movement"])
        self.assertEqual(sum(m.revenue for m in months), D(passport["revenue"]))
        self.assertEqual(sum(m.expenses for m in months), D(passport["expenses"]))

        # the only gap between "all records" and the passport is December 2026
        everything = self._data("cashflow/summary", period="all")
        december = self._data("cashflow/summary", period="current_month")
        self.assertEqual(
            D(everything["total_revenue"]) - D(passport["revenue"]), D(december["total_revenue"])
        )

    def test_date_ranges(self):
        as_of = date.fromisoformat(REFERENCE)
        for period, days in (("30d", 30), ("90d", 90), ("180d", 180)):
            start = as_of - timedelta(days=days - 1)
            expected = FinancialTransaction.objects.filter(
                business=self.business, transaction_date__range=(start, as_of)
            ).count()
            summary = self._data("cashflow/summary", period=period)
            trends = self._data("cashflow/trends", period=period, granularity="monthly")
            categories = self._data("cashflow/categories", period=period)
            self.assertEqual(summary["date_from"], start.isoformat())
            self.assertEqual(summary["transaction_count"], expected)
            self.assertEqual(trends["granularity"], "monthly")
            self.assertEqual(
                sum(D(r["revenue"]) for r in trends["series"]), D(summary["total_revenue"])
            )
            self.assertEqual(
                sum(D(r["amount"]) for r in categories["expenses"]),
                D(summary["total_expenses"]),
            )
        # 180 days has more than 100 rows, so a page of rows would not be enough
        self.assertGreater(expected, 100)

    def test_excluded_and_non_operating_rows(self):
        day = date(2026, 10, 20)
        FinancialTransaction.objects.bulk_create(
            [
                self._row(
                    day,
                    D("99999.00"),
                    TransactionType.SALES,
                    reconciliation_status=ReconciliationStatus.EXCLUDED,
                ),
                self._row(day, D("5000.00"), TransactionType.LOAN_DISBURSEMENT),
                self._row(day, D("700.00"), TransactionType.OWNER_DRAW),
                self._row(day, D("300.00"), TransactionType.LOAN_REPAYMENT),
            ]
        )
        summary = self._data("cashflow/summary", period="all")
        self.assertEqual(summary["transaction_count"], 263)
        self.assertEqual(D(summary["total_revenue"]), SALE * 130)
        self.assertEqual(D(summary["total_inflows"]), SALE * 130 + 5000)
        self.assertEqual(D(summary["total_expenses"]), COST * 130 + 300)
        self.assertEqual(D(summary["total_outflows"]), COST * 130 + 1000)

        categories = self._data("cashflow/categories", period="all")
        self.assertNotIn("OWNER_DRAW", {r["category"] for r in categories["expenses"]})
        self.assertIn("OWNER_DRAW", {r["category"] for r in categories["outflows"]})

        passport = self._data("credit-passport")["financial_summary"]
        self.assertEqual(D(passport["revenue"]), SALE * 120)
        self.assertEqual(D(passport["expenses"]), COST * 120 + 300)

    def test_other_businesses_are_not_mixed_in(self):
        other = self._business("AGG-002", self.owner)
        FinancialTransaction.objects.bulk_create(
            self._row(date(2026, 10, 1), D("7.00"), TransactionType.SALES, other)
            for _ in range(120)
        )
        self.assertEqual(
            D(self._data("cashflow/summary", other)["total_revenue"]), D("840.00")
        )
        self.assertEqual(D(self._data("cashflow/summary")["total_revenue"]), SALE * 130)
        self.assertEqual(
            D(self._data("credit-passport")["financial_summary"]["revenue"]), SALE * 120
        )

        outsider = User.objects.create_user(
            email="agg.outsider@msme360.example",
            password="Test-pass-123!",
            first_name="Out",
            role=UserRole.MSME_OWNER,
        )
        self.client.force_authenticate(user=outsider)
        for path in ("cashflow/summary", "cashflow/trends", "cashflow/categories"):
            response = self.client.get(f"/api/v1/businesses/{self.business.id}/{path}/")
            self.assertEqual(response.status_code, 404)

    def test_invoice_totals_use_more_than_100_invoices(self):
        def invoice(number, status, due, paid="0", kind=InvoiceType.CUSTOMER_INVOICE):
            return Invoice(
                business=self.business,
                invoice_number=number,
                invoice_type=kind,
                issue_date=date(2026, 9, 1),
                due_date=due,
                total_amount=D("100"),
                amount_paid=D(paid),
                outstanding_amount=D("100") - D(paid),
                payment_status=status,
            )

        past, future = date(2026, 10, 1), date(2027, 1, 10)
        Invoice.objects.bulk_create(
            [invoice(f"A-{n}", InvoicePaymentStatus.UNPAID, future) for n in range(90)]
            + [invoice(f"B-{n}", InvoicePaymentStatus.UNPAID, past) for n in range(20)]
            + [invoice(f"C-{n}", InvoicePaymentStatus.OVERDUE, past) for n in range(10)]
            + [invoice(f"D-{n}", InvoicePaymentStatus.PAID, past, "100") for n in range(5)]
            + [invoice(f"E-{n}", InvoicePaymentStatus.CANCELLED, past) for n in range(5)]
        )
        data = self._data("receivables/summary")
        self.assertEqual(data["invoice_count"], 125)
        self.assertEqual(D(data["total_outstanding"]), D("12000.00"))
        self.assertEqual(
            {r["status"]: (r["count"], r["amount"]) for r in data["billed_by_status"]},
            {
                "PAID": (5, "500.00"),
                "PARTIALLY_PAID": (0, "0.00"),
                "OVERDUE": (30, "3000.00"),
                "UNPAID_CURRENT": (90, "9000.00"),
            },
        )
        passport = self._data("credit-passport")["financial_summary"]["receivables"]
        self.assertEqual(passport["outstanding"], data["total_outstanding"])

    def test_linked_party_totals_are_not_cut_to_the_top_10(self):
        rows = []
        for number in range(12):
            customer = Customer.objects.create(business=self.business, name=f"Customer {number}")
            supplier = Supplier.objects.create(business=self.business, name=f"Supplier {number}")
            day = date(2026, 10, 1)
            rows.append(self._row(day, D("100"), TransactionType.SALES, customer=customer))
            rows.append(self._row(day, D("50"), TransactionType.PURCHASE, supplier=supplier))
        FinancialTransaction.objects.bulk_create(rows)

        customers = self._data("analytics/customers")
        self.assertEqual(len(customers["top_customers_by_receipts"]), 10)
        self.assertEqual(D(customers["total_linked_customer_receipts"]), D("1200.00"))
        self.assertEqual(customers["top_customers_by_receipts"][0]["share_percent"], 8.3)
        suppliers = self._data("analytics/suppliers")
        self.assertEqual(len(suppliers["top_suppliers_by_payments"]), 10)
        self.assertEqual(D(suppliers["total_linked_supplier_payments"]), D("600.00"))
