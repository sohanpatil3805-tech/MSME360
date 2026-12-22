"""Phase 15 backend tests: data quality scoring, duplicates, reconciliation & isolation."""

from datetime import date
from decimal import Decimal

from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.businesses.models import Business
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


class Phase15DataQualityTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            email="dq.owner@msme360.example",
            password="StrongPassword!2026",
            first_name="Quality",
            last_name="Owner",
        )
        self.outsider = User.objects.create_user(
            email="dq.outsider@msme360.example",
            password="StrongPassword!2026",
            first_name="Out",
            last_name="Sider",
        )
        self.business = Business.objects.create(
            business_name="Quality Test Works",
            business_code="DEMO-DQ-001",
            created_by=self.owner,
        )
        BusinessMembership.objects.create(
            business=self.business,
            user=self.owner,
            role=MembershipRole.OWNER,
        )
        self.client.force_authenticate(user=self.owner)

    def test_empty_business_returns_unavailable_score(self):
        resp = self.client.get(f"/api/v1/businesses/{self.business.id}/quality/summary/")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()["data"]
        self.assertIsNone(data["overall_score"])
        self.assertEqual(data["total_records_analysed"], 0)
        self.assertIsNone(data["dimensions"]["completeness"])

    def test_recurring_transactions_not_flagged_but_probable_duplicate_and_missing_detected(self):
        # Legitimate recurring rent on different dates -> MUST NOT be flagged
        FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=date(2026, 10, 5),
            description="Monthly office rent payment",
            transaction_type=TransactionType.EXPENSE,
            category="RENT",
            amount=Decimal("25000.00"),
            direction=TransactionDirection.DEBIT,
            reconciliation_status=ReconciliationStatus.RECONCILED,
        )
        FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=date(2026, 11, 5),
            description="Monthly office rent payment",
            transaction_type=TransactionType.EXPENSE,
            category="RENT",
            amount=Decimal("25000.00"),
            direction=TransactionDirection.DEBIT,
            reconciliation_status=ReconciliationStatus.RECONCILED,
        )

        # Probable duplicate on SAME date, amount, direction, overlapping description
        FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=date(2026, 11, 15),
            description="Vendor Alpha Steel Supply",
            transaction_type=TransactionType.PURCHASE,
            category="RAW_MATERIAL",
            amount=Decimal("42000.00"),
            direction=TransactionDirection.DEBIT,
            reconciliation_status=ReconciliationStatus.RECONCILED,
        )
        FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=date(2026, 11, 15),
            description="Vendor Alpha Steel Supply copy",
            transaction_type=TransactionType.PURCHASE,
            category="RAW_MATERIAL",
            amount=Decimal("42000.00"),
            direction=TransactionDirection.DEBIT,
            reconciliation_status=ReconciliationStatus.UNRECONCILED,
        )

        # Incomplete transaction (blank description + uncategorized)
        FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=date(2026, 11, 18),
            description="",
            transaction_type=TransactionType.EXPENSE,
            category="UNCATEGORIZED",
            amount=Decimal("1200.00"),
            direction=TransactionDirection.DEBIT,
        )

        run_resp = self.client.post(f"/api/v1/businesses/{self.business.id}/quality/analyse/")
        self.assertEqual(run_resp.status_code, 200)
        summary = run_resp.json()["data"]
        self.assertIsNotNone(summary["overall_score"])
        self.assertEqual(summary["probable_duplicates"], 1)
        self.assertEqual(summary["exact_duplicates"], 0)
        self.assertGreaterEqual(summary["missing_or_incomplete"], 2)

        # Review & verify persistence across re-analysis
        findings_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/quality/findings/?category=DUPLICATE"
        )
        self.assertEqual(findings_resp.status_code, 200)
        dup_items = findings_resp.json()["data"]
        self.assertEqual(len(dup_items), 1)
        dup_id = dup_items[0]["id"]

        patch_resp = self.client.patch(
            f"/api/v1/businesses/{self.business.id}/quality/findings/{dup_id}/",
            {"status": "NOT_A_DUPLICATE", "resolution_note": "Confirmed two separate batches."},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.json()["data"]["status"], "NOT_A_DUPLICATE")

        # Re-run analysis -> review status MUST persist
        self.client.post(f"/api/v1/businesses/{self.business.id}/quality/analyse/")
        detail_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/quality/findings/{dup_id}/"
        )
        self.assertEqual(detail_resp.status_code, 200)
        self.assertEqual(detail_resp.json()["data"]["status"], "NOT_A_DUPLICATE")
        self.assertEqual(
            detail_resp.json()["data"]["resolution_note"],
            "Confirmed two separate batches.",
        )

    def test_invoice_payment_reconciliation_and_isolation(self):
        cust = Customer.objects.create(business=self.business, name="Test Buyer")
        # Paid invoice with non-zero outstanding balance (intentional inconsistency)
        bad_inv = Invoice.objects.create(
            business=self.business,
            invoice_number="REC-BAD-001",
            invoice_type=InvoiceType.CUSTOMER_INVOICE,
            customer=cust,
            issue_date=date(2026, 11, 1),
            due_date=date(2026, 11, 30),
            total_amount=Decimal("10000.00"),
            amount_paid=Decimal("5000.00"),
            outstanding_amount=Decimal("4000.00"),  # Should be 5000.00
            payment_status=InvoicePaymentStatus.PAID,
        )
        # Linked transaction with mismatched amount
        wrong_tx = FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=date(2026, 11, 10),
            description="Receipt for REC-BAD-001",
            transaction_type=TransactionType.SALES,
            category="SALES_REVENUE",
            amount=Decimal("4500.00"),
            direction=TransactionDirection.CREDIT,
        )
        InvoicePayment.objects.create(
            business=self.business,
            invoice=bad_inv,
            payment_date=date(2026, 11, 10),
            amount=Decimal("5000.00"),
            payment_reference="PAY-001",
            linked_transaction=wrong_tx,
        )

        recon_resp = self.client.post(f"/api/v1/businesses/{self.business.id}/reconciliation/run/")
        self.assertEqual(recon_resp.status_code, 200)
        recon_data = recon_resp.json()["data"]
        self.assertGreaterEqual(recon_data["mismatched_invoices"], 1)
        self.assertGreaterEqual(recon_data["mismatched_payments"], 1)

        findings = self.client.get(
            f"/api/v1/businesses/{self.business.id}/reconciliation/findings/"
        ).json()["data"]
        types = {f["finding_type"] for f in findings}
        self.assertIn("OUTSTANDING_MISMATCH", types)
        self.assertIn("FULLY_PAID_WITH_BALANCE", types)
        self.assertIn("PAYMENT_TX_MISMATCH", types)

        # Outsider blocked
        self.client.force_authenticate(user=self.outsider)
        self.assertIn(
            self.client.get(f"/api/v1/businesses/{self.business.id}/quality/summary/").status_code,
            (403, 404),
        )
        self.assertIn(
            self.client.get(
                f"/api/v1/businesses/{self.business.id}/reconciliation/findings/"
            ).status_code,
            (403, 404),
        )
