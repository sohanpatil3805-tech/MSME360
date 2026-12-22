"""Tests for the credit passport (Phase 19)."""

import json
import re
from datetime import date, timedelta
from decimal import Decimal as D
from pathlib import Path

from django.test import SimpleTestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User, UserRole
from apps.businesses.models import Business
from apps.financial_data.models import (
    FinancialTransaction,
    LoanLiability,
    LoanStatus,
    ReconciliationStatus,
    TransactionDirection,
    TransactionType,
)
from apps.financial_data.passport_services import INDICATOR_KINDS, _years_operating
from apps.financial_data.quality_services import _state_file
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePayment,
    InvoicePaymentStatus,
    InvoiceType,
    Supplier,
)
from apps.memberships.models import (
    AccessScope,
    BusinessAccessGrant,
    BusinessMembership,
    MembershipRole,
)
from domain.engines import health_insights

REFERENCE = "2026-12-15"
CREDIT_TYPES = {TransactionType.SALES, TransactionType.LOAN_DISBURSEMENT}


class IndicatorKindTests(SimpleTestCase):
    def test_every_phase18_risk_code_has_a_kind(self):
        source = Path(health_insights.__file__).read_text(encoding="utf-8")
        advice = {rule.code for rule in health_insights.ADVICE_RULES}
        codes = set(re.findall(r'"([A-Z]+(?:_[A-Z]+)+)"', source)) - advice
        self.assertGreaterEqual(len(codes), 14)
        self.assertEqual(codes - set(INDICATOR_KINDS), set())

    def test_years_operating(self):
        self.assertEqual(_years_operating(date(2021, 12, 15), date(2026, 12, 15)), 5)
        self.assertEqual(_years_operating(date(2021, 12, 16), date(2026, 12, 15)), 4)
        self.assertIsNone(_years_operating(None, date(2026, 12, 15)))
        self.assertIsNone(_years_operating(date(2027, 1, 1), date(2026, 12, 15)))


class CreditPassportApiTests(APITestCase):
    def setUp(self):
        self.owner = self._user("cp.owner@msme360.example")
        self.business = self._business(self.owner, "CP-001")
        self.client.force_authenticate(user=self.owner)

    def _user(self, email, role=UserRole.MSME_OWNER):
        return User.objects.create_user(
            email=email, password="Test-pass-123!", first_name="Test", role=role
        )

    def _business(self, owner, code, **extra):
        business = Business.objects.create(
            business_name=f"Business {code}", business_code=code, created_by=owner, **extra
        )
        BusinessMembership.objects.create(
            business=business, user=owner, role=MembershipRole.OWNER
        )
        return business

    def _tx(self, day, amount, kind=TransactionType.SALES, business=None, **extra):
        return FinancialTransaction.objects.create(
            business=business or self.business,
            transaction_date=day,
            description=extra.pop("description", "row"),
            transaction_type=kind,
            category=kind,
            amount=D(amount),
            direction=(
                TransactionDirection.CREDIT if kind in CREDIT_TYPES else TransactionDirection.DEBIT
            ),
            reconciliation_status=ReconciliationStatus.RECONCILED,
            **extra,
        )

    def _history(self, months=range(1, 12)):
        for month in months:
            self._tx(date(2026, month, 5), "100000")
            self._tx(date(2026, month, 10), "60000", TransactionType.EXPENSE)

    def _invoice(self, number, amount, paid="0", supplier=False, status=None):
        party = (
            {"supplier": Supplier.objects.create(business=self.business, name="Ravi Metals")}
            if supplier
            else {
                "customer": Customer.objects.create(
                    business=self.business, name="Asha Traders", contact_email="asha@example.test"
                )
            }
        )
        return Invoice.objects.create(
            business=self.business,
            invoice_number=number,
            invoice_type=(
                InvoiceType.SUPPLIER_INVOICE if supplier else InvoiceType.CUSTOMER_INVOICE
            ),
            issue_date=date(2026, 9, 1),
            due_date=date(2026, 10, 1),
            total_amount=D(amount),
            amount_paid=D(paid),
            outstanding_amount=D(amount) - D(paid),
            payment_status=status or InvoicePaymentStatus.UNPAID,
            **party,
        )

    def _url(self, business=None):
        return f"/api/v1/businesses/{(business or self.business).id}/credit-passport/"

    def _get(self, reference_date=REFERENCE, business=None):
        response = self.client.get(self._url(business), {"reference_date": reference_date})
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["data"]

    def _health(self, business=None):
        target = business or self.business
        url = f"/api/v1/businesses/{target.id}/analytics/financial-health/"
        return self.client.get(url, {"reference_date": REFERENCE}).json()["data"]

    def _evidence(self, data):
        return {item["key"]: item for item in data["evidence"]}

    def test_response_structure(self):
        self._history()
        data = self._get()
        self.assertEqual(
            set(data),
            {
                "currency",
                "profile_status",
                "business_profile",
                "financial_summary",
                "financial_health",
                "indicator_kinds",
                "evidence",
                "disclaimer",
                "generated_at",
            },
        )
        self.assertIn("not a credit rating", data["disclaimer"])
        self.assertIn("does not promise", data["disclaimer"])
        self.assertTrue(data["financial_health"]["limitations"])

    def test_assessment_is_the_phase18_output_unchanged(self):
        self._history()
        self._invoice("C-1", "400000")
        LoanLiability.objects.create(
            business=self.business,
            lender_name="Bank",
            outstanding_amount=D("900000"),
            loan_status=LoanStatus.DEFAULTED,
        )
        passport = self._get()["financial_health"]
        health = self._health()
        passport.pop("calculated_at")
        health.pop("calculated_at")
        self.assertEqual(passport, health)
        self.assertTrue(passport["risk_indicators"])
        self.assertTrue(passport["recommendations"])

    def test_every_risk_is_kept_and_grouped(self):
        self._history()
        self._invoice("C-1", "400000")
        data = self._get()
        codes = {risk["code"] for risk in data["financial_health"]["risk_indicators"]}
        self.assertEqual(set(data["indicator_kinds"]), codes)
        self.assertEqual(data["indicator_kinds"]["INCOMPLETE_RECORDS"], "MISSING_INFORMATION")
        self.assertEqual(
            data["indicator_kinds"]["HIGH_OVERDUE_RECEIVABLES"], "FINANCIAL_WEAKNESS"
        )

    def test_financial_summary_matches_the_analytics_endpoint(self):
        self._history()
        self._tx(date(2026, 11, 20), "50000", TransactionType.LOAN_DISBURSEMENT)
        summary = self._get()["financial_summary"]
        analytics = self.client.get(
            f"/api/v1/businesses/{self.business.id}/analytics/overview/",
            {"date_from": summary["date_from"], "date_to": summary["date_to"]},
        ).json()["data"]
        self.assertEqual(summary["revenue"], "1100000.00")
        self.assertEqual(summary["revenue"], analytics["total_revenue"])
        self.assertEqual(summary["expenses"], analytics["total_expenses"])
        # borrowed money moves cash but is not revenue
        self.assertEqual(summary["net_cash_movement"], "490000.00")
        self.assertEqual(len(summary["monthly_series"]), 11)
        self.assertNotIn("net_profit", json.dumps(summary))

    def test_business_profile(self):
        self.business.city = "Pune"
        self.business.address = "12 Secret Lane"
        self.business.gstin = "27ABCDE1234F1Z5"
        self.business.establishment_date = date(2020, 1, 1)
        self.business.save()
        data = self._get()
        profile = data["business_profile"]
        self.assertEqual(profile["city"], "Pune")
        self.assertIsNone(profile["state"])
        self.assertIsNone(profile["annual_turnover_range"])
        self.assertEqual(profile["years_operating"], 6)
        self.assertTrue(profile["gstin_recorded"])
        self.assertFalse(profile["is_fictional"])
        self.assertIn("State", profile["completeness"]["missing_fields"])
        self.assertEqual(profile["completeness"]["percent"], 58)
        self.assertNotIn("27ABCDE1234F1Z5", json.dumps(data))
        self.assertNotIn("Secret Lane", json.dumps(data))

    def test_invoice_and_loan_evidence(self):
        self._history()
        paid = self._invoice("C-1", "3000", "3000", status=InvoicePaymentStatus.PAID)
        InvoicePayment.objects.create(
            business=self.business, invoice=paid, payment_date=date(2026, 10, 11), amount=D("3000")
        )
        self._invoice("C-2", "8000")
        self._invoice("S-1", "5000", supplier=True)
        LoanLiability.objects.create(
            business=self.business, lender_name="Kosh Bank", outstanding_amount=D("70000")
        )
        LoanLiability.objects.create(business=self.business, lender_name="Kosh Bank")
        data = self._get()
        evidence = self._evidence(data)
        history = evidence["invoice_payment_history"]
        self.assertEqual(history["availability"], "AVAILABLE")
        self.assertIn("1 of 2 customer invoices", history["summary"])
        self.assertIn("10.0 days after", history["summary"])
        self.assertEqual(evidence["receivables"]["figures"][0]["value"], "8000.00")
        self.assertEqual(evidence["payables"]["figures"][0]["value"], "5000.00")
        self.assertEqual(evidence["loan_obligations"]["availability"], "PARTIAL")
        self.assertEqual(data["financial_summary"]["loans"]["outstanding"], "70000.00")
        self.assertEqual(data["financial_summary"]["loans"]["loans_without_balance"], 1)

    def test_every_evidence_item_is_complete(self):
        self._history()
        for item in self._get()["evidence"]:
            with self.subTest(key=item["key"]):
                for field in ("title", "source", "summary", "relevance"):
                    self.assertTrue(item[field])
                self.assertTrue(item["period"]["date_to"])
                self.assertIn(item["availability"], {"AVAILABLE", "PARTIAL", "UNAVAILABLE"})

    def test_empty_business_invents_nothing(self):
        data = self._get()
        self.assertEqual(data["profile_status"]["code"], "INSUFFICIENT_DATA")
        self.assertIsNone(data["financial_health"]["overall_score"])
        summary = data["financial_summary"]
        for key in ("revenue", "expenses", "net_cash_movement", "receivables", "payables", "loans"):
            self.assertIsNone(summary[key], key)
        self.assertEqual(summary["monthly_series"], [])
        for item in data["evidence"]:
            self.assertEqual(item["availability"], "UNAVAILABLE", item["key"])
            self.assertEqual(item["figures"], [], item["key"])

    def test_no_invoices_or_loans_is_missing_data_not_a_weakness(self):
        self._history()
        data = self._get()
        evidence = self._evidence(data)
        self.assertEqual(evidence["receivables"]["availability"], "UNAVAILABLE")
        self.assertEqual(evidence["loan_obligations"]["availability"], "UNAVAILABLE")
        self.assertIn("does not prove", evidence["loan_obligations"]["summary"])
        self.assertNotIn("FINANCIAL_WEAKNESS", data["indicator_kinds"].values())

    def test_invoices_without_transactions(self):
        self._invoice("C-1", "8000")
        data = self._get()
        self.assertEqual(data["profile_status"]["code"], "INSUFFICIENT_DATA")
        evidence = self._evidence(data)
        self.assertEqual(evidence["transaction_history"]["availability"], "UNAVAILABLE")
        self.assertEqual(evidence["receivables"]["availability"], "AVAILABLE")

    def test_provisional_assessment(self):
        self._history(range(8, 12))
        data = self._get()
        self.assertEqual(data["financial_health"]["category"]["code"], "PROVISIONAL")
        self.assertEqual(data["profile_status"]["code"], "PROVISIONAL")
        score_range = data["financial_health"]["score_range"]
        self.assertLess(score_range["lowest"], score_range["highest"])
        self.assertEqual(
            self._evidence(data)["transaction_history"]["availability"], "PARTIAL"
        )

    def test_names_and_row_details_are_left_out(self):
        self._history()
        self._tx(date(2026, 11, 21), "10", description="Paid Meena for repairs")
        self._invoice("SECRET-INV-1", "400000")
        self._invoice("SECRET-INV-2", "90000", supplier=True)
        LoanLiability.objects.create(
            business=self.business, lender_name="Kosh Bank", outstanding_amount=D("70000")
        )
        text = json.dumps(self._get())
        for private in (
            "Asha Traders",
            "asha@example.test",
            "Ravi Metals",
            "Kosh Bank",
            "SECRET-INV",
            "Meena",
            self.owner.email,
        ):
            self.assertNotIn(private, text)

    def test_nothing_is_saved(self):
        self._history()
        first, second = self._get(), self._get()
        for data in (first, second):
            data.pop("generated_at")
            data["financial_health"].pop("calculated_at")
        self.assertEqual(first, second)
        self.assertFalse(_state_file(self.business.id).exists())

    def test_invalid_date(self):
        for value in ("abc", "9999-12-31"):
            response = self.client.get(self._url(), {"reference_date": value})
            self.assertEqual(response.status_code, 400)

    def test_login_is_required(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(self._url()).status_code, 401)

    def test_other_businesses_are_hidden(self):
        self._history()
        before = self._get()
        stranger = self._user("cp.stranger@msme360.example")
        other = self._business(stranger, "CP-002")
        self._tx(date(2026, 11, 6), "999999", business=other)
        self.assertEqual(self.client.get(self._url(other)).status_code, 404)
        self.assertEqual(self._get()["financial_summary"], before["financial_summary"])
        self.client.force_authenticate(user=stranger)
        self.assertEqual(self.client.get(self._url()).status_code, 404)

    def test_lender_has_no_access_even_with_full_consent(self):
        lender = self._user("cp.lender@msme360.example", UserRole.LENDER)
        BusinessAccessGrant.objects.create(
            business=self.business,
            recipient=lender,
            granted_by=self.owner,
            permission_scope=[
                AccessScope.FINANCIAL_TRANSACTIONS,
                AccessScope.INVOICES,
                AccessScope.LOANS,
            ],
            expires_at=timezone.now() + timedelta(days=5),
        )
        self.client.force_authenticate(user=lender)
        self.assertEqual(self.client.get(self._url()).status_code, 404)

    def test_only_get_is_allowed(self):
        self.assertEqual(self.client.post(self._url(), {}).status_code, 405)
