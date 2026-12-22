"""Phase 16 backend tests: cash-flow, receivables, payables, working capital & isolation."""

from datetime import date
from decimal import Decimal
from io import StringIO

from django.core.management import call_command
from django.db.models import Sum
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.businesses.models import Business
from apps.core.demo_data.generator import DEFAULT_DEMO_OWNER_EMAIL
from apps.financial_data.models import (
    FinancialTransaction,
    ReconciliationStatus,
    TransactionDirection,
    TransactionType,
)
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePayment,
    InvoicePaymentStatus,
    InvoiceType,
)
from apps.memberships.models import BusinessMembership, MembershipRole


class Phase16CashflowIntelligenceTests(APITestCase):
    def setUp(self):
        call_command(
            "seed_demo_data",
            "--scenario",
            "manufacturing",
            "--scenario",
            "stressed",
            "--seed",
            "42",
            "--reference-date",
            "2026-12-22",
            stdout=StringIO(),
        )
        self.owner = User.objects.get(email=DEFAULT_DEMO_OWNER_EMAIL)
        self.outsider = User.objects.create_user(
            email="cf.outsider@msme360.example",
            password="StrongPassword!2026",
            first_name="Out",
            last_name="Sider",
        )
        self.mfg = Business.objects.get(business_code="DEMO-MFG-001")
        self.stressed = Business.objects.get(business_code="DEMO-STR-001")
        self.client.force_authenticate(user=self.owner)

    def test_aggregates_all_records_beyond_100_without_pagination_truncation(self):
        total_tx = FinancialTransaction.objects.filter(business=self.mfg).count()
        self.assertGreater(total_tx, 100)

        db_inflows = FinancialTransaction.objects.filter(
            business=self.mfg, direction=TransactionDirection.CREDIT
        ).exclude(reconciliation_status=ReconciliationStatus.EXCLUDED).aggregate(s=Sum("amount"))[
            "s"
        ] or Decimal("0.00")
        db_outflows = FinancialTransaction.objects.filter(
            business=self.mfg, direction=TransactionDirection.DEBIT
        ).exclude(reconciliation_status=ReconciliationStatus.EXCLUDED).aggregate(s=Sum("amount"))[
            "s"
        ] or Decimal("0.00")

        resp = self.client.get(
            f"/api/v1/businesses/{self.mfg.id}/cashflow/summary/?period=all&reference_date=2026-12-22"
        )
        self.assertEqual(resp.status_code, 200)
        data = resp.json()["data"]
        self.assertEqual(data["transaction_count"], total_tx)
        self.assertEqual(Decimal(data["total_inflows"]), db_inflows)
        self.assertEqual(Decimal(data["total_outflows"]), db_outflows)
        self.assertEqual(Decimal(data["net_cash_movement"]), db_inflows - db_outflows)
        self.assertIsNone(data["available_cash_balance"])

    def test_date_windows_trends_granularity_and_categories(self):
        for period, expected_gran in (
            ("7d", "daily"),
            ("30d", "daily"),
            ("90d", "weekly"),
            ("all", "monthly"),
        ):
            t_resp = self.client.get(
                f"/api/v1/businesses/{self.mfg.id}/cashflow/trends/"
                f"?period={period}&reference_date=2026-12-22"
            )
            self.assertEqual(t_resp.status_code, 200)
            self.assertEqual(t_resp.json()["data"]["granularity"], expected_gran)

        cat_resp = self.client.get(
            f"/api/v1/businesses/{self.mfg.id}/cashflow/categories/?period=all"
        )
        self.assertEqual(cat_resp.status_code, 200)
        self.assertGreater(len(cat_resp.json()["data"]["outflows"]), 0)
        self.assertGreater(len(cat_resp.json()["data"]["inflows"]), 0)

    def test_receivables_payables_working_capital_and_indicators(self):
        rec_resp = self.client.get(
            f"/api/v1/businesses/{self.stressed.id}/receivables/summary/?reference_date=2026-12-22"
        )
        self.assertEqual(rec_resp.status_code, 200)
        rec_data = rec_resp.json()["data"]
        self.assertEqual(len(rec_data["ageing"]), 5)
        self.assertGreater(Decimal(rec_data["overdue_amount"]), Decimal("0.00"))

        pay_resp = self.client.get(
            f"/api/v1/businesses/{self.stressed.id}/payables/ageing/?reference_date=2026-12-22"
        )
        self.assertEqual(pay_resp.status_code, 200)
        self.assertEqual(len(pay_resp.json()["data"]["ageing"]), 5)

        wc_resp = self.client.get(
            f"/api/v1/businesses/{self.mfg.id}/working-capital/summary/?reference_date=2026-12-22"
        )
        self.assertEqual(wc_resp.status_code, 200)
        wc_data = wc_resp.json()["data"]
        self.assertIsNotNone(wc_data["inventory_value_at_cost"])
        self.assertIsNone(wc_data["available_cash"])
        self.assertIsNone(wc_data["current_loan_portion"])
        self.assertIsNone(wc_data["net_working_capital"])
        self.assertEqual(len(wc_data["unavailable_metrics"]), 3)

        ind_resp = self.client.get(
            f"/api/v1/businesses/{self.stressed.id}/cashflow/indicators/"
            f"?period=90d&reference_date=2026-12-22"
        )
        self.assertEqual(ind_resp.status_code, 200)
        self.assertGreater(len(ind_resp.json()["data"]), 0)

    def test_no_double_counting_of_linked_invoice_payment(self):
        empty_biz = Business.objects.create(
            business_name="Single Payment Biz",
            business_code="DEMO-DBL-001",
            created_by=self.owner,
        )
        BusinessMembership.objects.create(
            business=empty_biz, user=self.owner, role=MembershipRole.OWNER
        )
        cust = Customer.objects.create(business=empty_biz, name="Solo Buyer")
        inv = Invoice.objects.create(
            business=empty_biz,
            invoice_number="SOLO-1",
            invoice_type=InvoiceType.CUSTOMER_INVOICE,
            customer=cust,
            issue_date=date(2026, 12, 1),
            due_date=date(2026, 12, 31),
            total_amount=Decimal("5000.00"),
            amount_paid=Decimal("5000.00"),
            outstanding_amount=Decimal("0.00"),
            payment_status=InvoicePaymentStatus.PAID,
        )
        tx = FinancialTransaction.objects.create(
            business=empty_biz,
            transaction_date=date(2026, 12, 5),
            description="Receipt for SOLO-1",
            transaction_type=TransactionType.SALES,
            category="SALES_REVENUE",
            amount=Decimal("5000.00"),
            direction=TransactionDirection.CREDIT,
        )
        InvoicePayment.objects.create(
            business=empty_biz,
            invoice=inv,
            payment_date=date(2026, 12, 5),
            amount=Decimal("5000.00"),
            linked_transaction=tx,
        )

        resp = self.client.get(f"/api/v1/businesses/{empty_biz.id}/cashflow/summary/?period=all")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(Decimal(resp.json()["data"]["total_inflows"]), Decimal("5000.00"))

    def test_cross_business_isolation_and_empty_business(self):
        empty_biz = Business.objects.create(
            business_name="Empty CF Biz",
            business_code="DEMO-EMP-001",
            created_by=self.owner,
        )
        BusinessMembership.objects.create(
            business=empty_biz, user=self.owner, role=MembershipRole.OWNER
        )
        resp = self.client.get(f"/api/v1/businesses/{empty_biz.id}/cashflow/summary/?period=30d")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["data"]["transaction_count"], 0)
        self.assertIsNone(resp.json()["data"]["period_changes"]["inflows_pct"])

        self.client.force_authenticate(user=self.outsider)
        for ep in (
            "cashflow/summary/",
            "cashflow/trends/",
            "receivables/summary/",
            "payables/summary/",
            "working-capital/summary/",
            "cashflow/indicators/",
        ):
            self.assertIn(
                self.client.get(f"/api/v1/businesses/{self.mfg.id}/{ep}").status_code,
                (403, 404),
            )
