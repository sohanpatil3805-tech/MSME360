"""Phase 12 automated tests: synthetic MSME demo dataset, consistency & isolation."""

from datetime import date
from decimal import Decimal
from io import StringIO
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.db.models import Sum
from django.test import TestCase
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.businesses.models import Business
from apps.core.demo_data import SCENARIO_KEYS
from apps.core.demo_data.generator import DEFAULT_DEMO_OWNER_EMAIL
from apps.financial_data.models import (
    FinancialTransaction,
    InventoryItem,
    InventoryMovement,
    LoanLiability,
    TransactionDirection,
)
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePayment,
    InvoicePaymentStatus,
    InvoiceType,
    Supplier,
)
from apps.memberships.models import BusinessMembership, MembershipRole


class SeedDemoDataCommandTests(TestCase):
    REF_DATE = date(2026, 12, 22)

    def _run_seed(self, *args: str) -> str:
        out = StringIO()
        call_command("seed_demo_data", *args, stdout=out)
        return out.getvalue()

    def test_generates_all_five_scenarios_with_target_volumes(self):
        output = self._run_seed(
            "--all",
            "--seed",
            "42",
            "--reference-date",
            self.REF_DATE.isoformat(),
        )
        self.assertIn("DEMO-MFG-001", output)
        self.assertIn("DEMO-RTL-001", output)
        self.assertIn("DEMO-SRV-001", output)
        self.assertIn("DEMO-STR-001", output)
        self.assertIn("DEMO-GRW-001", output)

        businesses = Business.objects.filter(business_code__startswith="DEMO-")
        self.assertEqual(businesses.count(), 5)

        for biz in businesses:
            self.assertIsNone(biz.gstin)
            self.assertGreaterEqual(Customer.objects.filter(business=biz).count(), 10)
            self.assertGreaterEqual(Supplier.objects.filter(business=biz).count(), 8)
            self.assertGreaterEqual(FinancialTransaction.objects.filter(business=biz).count(), 100)
            self.assertGreaterEqual(
                Invoice.objects.filter(
                    business=biz, invoice_type=InvoiceType.CUSTOMER_INVOICE
                ).count(),
                30,
            )
            self.assertGreaterEqual(
                Invoice.objects.filter(
                    business=biz, invoice_type=InvoiceType.SUPPLIER_INVOICE
                ).count(),
                15,
            )
            self.assertGreaterEqual(InventoryItem.objects.filter(business=biz).count(), 15)
            self.assertGreaterEqual(LoanLiability.objects.filter(business=biz).count(), 2)
            # Owner membership exists
            self.assertTrue(
                BusinessMembership.objects.filter(
                    business=biz,
                    user__email=DEFAULT_DEMO_OWNER_EMAIL,
                    role=MembershipRole.OWNER,
                ).exists()
            )

    def test_financial_invoice_inventory_and_loan_consistency(self):
        self._run_seed("--all", "--seed", "42", "--reference-date", self.REF_DATE.isoformat())

        for inv in Invoice.objects.all():
            self.assertGreaterEqual(inv.due_date, inv.issue_date)
            self.assertGreater(inv.total_amount, Decimal("0.00"))
            self.assertEqual(
                inv.outstanding_amount,
                inv.total_amount - inv.amount_paid,
                msg=f"Outstanding mismatch on {inv.invoice_number}",
            )
            if inv.tax_amount is not None:
                self.assertLessEqual(inv.tax_amount, inv.total_amount)

            payments = InvoicePayment.objects.filter(invoice=inv)
            paid_sum = payments.aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
            self.assertEqual(
                paid_sum, inv.amount_paid, msg=f"Payment sum mismatch on {inv.invoice_number}"
            )

            if inv.payment_status == InvoicePaymentStatus.PAID:
                self.assertEqual(inv.outstanding_amount, Decimal("0.00"))
            if inv.payment_status == InvoicePaymentStatus.PARTIALLY_PAID:
                self.assertGreater(inv.amount_paid, Decimal("0.00"))
                self.assertGreater(inv.outstanding_amount, Decimal("0.00"))

            for payment in payments:
                self.assertEqual(payment.business_id, inv.business_id)
                self.assertIsNotNone(payment.linked_transaction)
                tx = payment.linked_transaction
                self.assertEqual(tx.business_id, inv.business_id)
                self.assertEqual(tx.amount, payment.amount)
                expected_dir = (
                    TransactionDirection.CREDIT
                    if inv.invoice_type == InvoiceType.CUSTOMER_INVOICE
                    else TransactionDirection.DEBIT
                )
                self.assertEqual(tx.direction, expected_dir)

        for item in InventoryItem.objects.all():
            self.assertGreaterEqual(item.current_stock_quantity, Decimal("0.0000"))
            movements = list(
                InventoryMovement.objects.filter(item=item).order_by("occurred_at", "created_at")
            )
            self.assertGreater(len(movements), 0)
            running = Decimal("0.0000")
            for mv in movements:
                self.assertEqual(mv.business_id, item.business_id)
                running += mv.quantity_delta
                self.assertGreaterEqual(mv.quantity_after, Decimal("0.0000"))
                self.assertEqual(mv.quantity_after, running)
            self.assertEqual(item.current_stock_quantity, running)

        for loan in LoanLiability.objects.all():
            self.assertGreaterEqual(loan.principal_amount, Decimal("0.00"))
            self.assertGreaterEqual(loan.outstanding_amount, Decimal("0.00"))
            self.assertLessEqual(loan.outstanding_amount, loan.principal_amount)
            self.assertGreaterEqual(loan.maturity_date, loan.start_date)

    def test_deterministic_reproducibility_and_duplicate_prevention(self):
        self._run_seed(
            "--scenario",
            "manufacturing",
            "--seed",
            "99",
            "--reference-date",
            self.REF_DATE.isoformat(),
        )
        biz = Business.objects.get(business_code="DEMO-MFG-001")
        tx_count_1 = FinancialTransaction.objects.filter(business=biz).count()
        tx_sum_1 = FinancialTransaction.objects.filter(business=biz).aggregate(s=Sum("amount"))["s"]
        inv_sum_1 = Invoice.objects.filter(business=biz).aggregate(s=Sum("total_amount"))["s"]

        # Re-run without --reset should skip and create zero duplicates
        out_skip = self._run_seed(
            "--scenario",
            "manufacturing",
            "--seed",
            "99",
            "--reference-date",
            self.REF_DATE.isoformat(),
        )
        self.assertIn("SKIPPED", out_skip)
        self.assertEqual(FinancialTransaction.objects.filter(business=biz).count(), tx_count_1)

        # Reset & re-run with same seed should reproduce identical totals
        self._run_seed(
            "--scenario",
            "manufacturing",
            "--seed",
            "99",
            "--reference-date",
            self.REF_DATE.isoformat(),
            "--reset",
        )
        biz_2 = Business.objects.get(business_code="DEMO-MFG-001")
        tx_count_2 = FinancialTransaction.objects.filter(business=biz_2).count()
        tx_sum_2 = FinancialTransaction.objects.filter(business=biz_2).aggregate(s=Sum("amount"))[
            "s"
        ]
        inv_sum_2 = Invoice.objects.filter(business=biz_2).aggregate(s=Sum("total_amount"))["s"]

        self.assertEqual(tx_count_1, tx_count_2)
        self.assertEqual(tx_sum_1, tx_sum_2)
        self.assertEqual(inv_sum_1, inv_sum_2)

    def test_reset_preserves_real_user_businesses_and_blocks_production(self):
        real_owner = User.objects.create_user(
            email="real.owner@example.com",
            password="StrongPassword!2026",
            first_name="Real",
            last_name="Owner",
        )
        real_biz = Business.objects.create(
            business_name="Real User Enterprise",
            business_code="MSME-REAL001",
            created_by=real_owner,
        )
        BusinessMembership.objects.create(
            business=real_biz,
            user=real_owner,
            role=MembershipRole.OWNER,
        )

        self._run_seed("--scenario", "retail", "--reference-date", self.REF_DATE.isoformat())
        self._run_seed(
            "--scenario",
            "retail",
            "--reference-date",
            self.REF_DATE.isoformat(),
            "--reset",
        )

        self.assertTrue(Business.objects.filter(id=real_biz.id).exists())
        self.assertTrue(Business.objects.filter(business_code="DEMO-RTL-001").exists())

        with (
            patch.dict("os.environ", {"ENVIRONMENT": "production"}),
            self.assertRaises(CommandError),
        ):
            call_command("seed_demo_data", "--scenario", "retail", "--reset")


class DemoDataAPIIsolationAndDashboardTests(APITestCase):
    def setUp(self):
        call_command(
            "seed_demo_data",
            "--all",
            "--seed",
            "42",
            "--reference-date",
            "2026-12-22",
            stdout=StringIO(),
        )
        self.demo_owner = User.objects.get(email=DEFAULT_DEMO_OWNER_EMAIL)
        self.outsider = User.objects.create_user(
            email="outsider@example.com",
            password="StrongPassword!2026",
            first_name="Outside",
            last_name="User",
        )
        self.mfg_biz = Business.objects.get(business_code="DEMO-MFG-001")
        self.rtl_biz = Business.objects.get(business_code="DEMO-RTL-001")

    def test_dashboard_endpoints_serve_seeded_data_for_demo_owner(self):
        self.client.force_authenticate(user=self.demo_owner)

        biz_resp = self.client.get("/api/v1/businesses/")
        self.assertEqual(biz_resp.status_code, 200)
        codes = {b["business_code"] for b in biz_resp.json()["data"]}
        self.assertTrue({f"DEMO-{tag}-001" for tag in ("MFG", "RTL", "SRV", "STR", "GRW")}.issubset(codes))

        for endpoint in (
            "transactions",
            "invoices",
            "customers",
            "suppliers",
            "inventory",
            "loans",
        ):
            resp = self.client.get(
                f"/api/v1/businesses/{self.mfg_biz.id}/{endpoint}/?page_size=100"
            )
            self.assertEqual(resp.status_code, 200, msg=f"Failed endpoint {endpoint}")
            self.assertTrue(len(resp.json()["data"]) > 0, msg=f"Empty data on {endpoint}")

        notif_resp = self.client.get("/api/v1/notifications/")
        self.assertEqual(notif_resp.status_code, 200)
        self.assertGreater(len(notif_resp.json()["data"]), 0)

    def test_cross_business_isolation_blocks_outsider_access(self):
        self.client.force_authenticate(user=self.outsider)

        for endpoint in ("transactions", "invoices", "customers", "inventory", "loans"):
            resp = self.client.get(f"/api/v1/businesses/{self.mfg_biz.id}/{endpoint}/")
            self.assertIn(resp.status_code, (403, 404))

        # Records in manufacturing never leak into retail
        mfg_tx_ids = set(
            FinancialTransaction.objects.filter(business=self.mfg_biz).values_list("id", flat=True)
        )
        rtl_tx_ids = set(
            FinancialTransaction.objects.filter(business=self.rtl_biz).values_list("id", flat=True)
        )
        self.assertTrue(mfg_tx_ids.isdisjoint(rtl_tx_ids))
        self.assertEqual(len(SCENARIO_KEYS), 5)
