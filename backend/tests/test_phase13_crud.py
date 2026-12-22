"""Phase 13 backend tests: CRUD delete guards, inventory detail, search filters & isolation."""

from datetime import date
from decimal import Decimal
from io import StringIO

from django.core.management import call_command
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.businesses.models import Business
from apps.core.demo_data.generator import DEFAULT_DEMO_OWNER_EMAIL
from apps.financial_data.models import (
    FinancialTransaction,
    InventoryItem,
    InventoryMovement,
    LoanLiability,
    TransactionDirection,
    TransactionType,
)
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePayment,
    InvoiceType,
    Supplier,
)


class Phase13FinancialRecordsCRUDTests(APITestCase):
    def setUp(self):
        call_command(
            "seed_demo_data",
            "--scenario",
            "manufacturing",
            "--seed",
            "42",
            "--reference-date",
            "2026-12-22",
            stdout=StringIO(),
        )
        self.owner = User.objects.get(email=DEFAULT_DEMO_OWNER_EMAIL)
        self.outsider = User.objects.create_user(
            email="outsider13@example.com",
            password="StrongPassword!2026",
            first_name="Outside",
            last_name="Tester",
        )
        self.business = Business.objects.get(business_code="DEMO-MFG-001")
        self.client.force_authenticate(user=self.owner)

    def test_search_and_filter_endpoints_with_seeded_data(self):
        tx_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/transactions/?search=payroll"
        )
        self.assertEqual(tx_resp.status_code, 200)
        self.assertGreater(len(tx_resp.json()["data"]), 0)

        inv_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/invoices/?search=MAN-CI"
        )
        self.assertEqual(inv_resp.status_code, 200)
        self.assertGreater(len(inv_resp.json()["data"]), 0)

        cust_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/customers/?search=Bharat"
        )
        self.assertEqual(cust_resp.status_code, 200)
        self.assertEqual(len(cust_resp.json()["data"]), 1)

        supp_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/suppliers/?search=Alloy"
        )
        self.assertEqual(supp_resp.status_code, 200)
        self.assertEqual(len(supp_resp.json()["data"]), 1)

        item_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/inventory/?search=ROD-EN8"
        )
        self.assertEqual(item_resp.status_code, 200)
        self.assertEqual(len(item_resp.json()["data"]), 1)

        loan_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/loans/?search=Industrial"
        )
        self.assertEqual(loan_resp.status_code, 200)
        self.assertGreaterEqual(len(loan_resp.json()["data"]), 1)

    def test_transaction_delete_respects_invoice_payment_link(self):
        linked_payment = InvoicePayment.objects.filter(
            business=self.business, linked_transaction__isnull=False
        ).first()
        self.assertIsNotNone(linked_payment)

        blocked = self.client.delete(
            f"/api/v1/businesses/{self.business.id}/transactions/{linked_payment.linked_transaction_id}/"
        )
        self.assertEqual(blocked.status_code, 409)

        standalone = FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=date(2026, 12, 20),
            description="Temporary test expense",
            transaction_type=TransactionType.EXPENSE,
            category="TEST_CAT",
            amount=Decimal("500.00"),
            currency="INR",
            direction=TransactionDirection.DEBIT,
        )
        deleted = self.client.delete(
            f"/api/v1/businesses/{self.business.id}/transactions/{standalone.id}/"
        )
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(FinancialTransaction.objects.filter(id=standalone.id).exists())

    def test_invoice_customer_supplier_delete_guards(self):
        paid_inv = Invoice.objects.filter(
            business=self.business, payments__isnull=False
        ).first()
        self.assertIsNotNone(paid_inv)
        self.assertEqual(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/invoices/{paid_inv.id}/"
            ).status_code,
            409,
        )

        # Unpaid fresh invoice can be deleted
        cust = Customer.objects.filter(business=self.business).first()
        fresh_inv = Invoice.objects.create(
            business=self.business,
            invoice_number="DEL-TEST-001",
            invoice_type=InvoiceType.CUSTOMER_INVOICE,
            customer=cust,
            issue_date=date(2026, 12, 20),
            due_date=date(2027, 1, 20),
            total_amount=Decimal("1000.00"),
            amount_paid=Decimal("0.00"),
            outstanding_amount=Decimal("1000.00"),
        )
        self.assertEqual(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/invoices/{fresh_inv.id}/"
            ).status_code,
            200,
        )

        # Linked customer / supplier blocked (409); standalone allowed (200)
        self.assertEqual(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/customers/{cust.id}/"
            ).status_code,
            409,
        )
        tmp_cust = Customer.objects.create(business=self.business, name="Temp Cust")
        self.assertEqual(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/customers/{tmp_cust.id}/"
            ).status_code,
            200,
        )

        supp = Supplier.objects.filter(business=self.business, invoices__isnull=False).first()
        self.assertEqual(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/suppliers/{supp.id}/"
            ).status_code,
            409,
        )
        tmp_supp = Supplier.objects.create(business=self.business, name="Temp Supp")
        self.assertEqual(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/suppliers/{tmp_supp.id}/"
            ).status_code,
            200,
        )

    def test_inventory_detail_patch_and_delete_guard(self):
        seeded_item = InventoryItem.objects.filter(business=self.business).first()
        self.assertTrue(InventoryMovement.objects.filter(item=seeded_item).exists())

        # GET & PATCH work
        get_resp = self.client.get(
            f"/api/v1/businesses/{self.business.id}/inventory/{seeded_item.id}/"
        )
        self.assertEqual(get_resp.status_code, 200)
        patch_resp = self.client.patch(
            f"/api/v1/businesses/{self.business.id}/inventory/{seeded_item.id}/",
            {"selling_price": "999.0000"},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.json()["data"]["selling_price"], "999.0000")

        # Cannot delete item with movements
        self.assertEqual(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/inventory/{seeded_item.id}/"
            ).status_code,
            409,
        )

        # Standalone item can be deleted
        tmp_item = InventoryItem.objects.create(
            business=self.business,
            name="Temp SKU",
            sku="TMP-DEL-01",
            unit_of_measurement="PCS",
            current_stock_quantity=Decimal("0.0000"),
        )
        self.assertEqual(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/inventory/{tmp_item.id}/"
            ).status_code,
            200,
        )

    def test_loan_delete_and_outsider_isolation(self):
        loan = LoanLiability.objects.create(
            business=self.business,
            lender_name="Temp Lender",
            principal_amount=Decimal("10000.00"),
            outstanding_amount=Decimal("10000.00"),
        )

        # Outsider blocked from deleting or modifying
        self.client.force_authenticate(user=self.outsider)
        self.assertIn(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/loans/{loan.id}/"
            ).status_code,
            (403, 404),
        )

        # Owner succeeds
        self.client.force_authenticate(user=self.owner)
        self.assertEqual(
            self.client.delete(
                f"/api/v1/businesses/{self.business.id}/loans/{loan.id}/"
            ).status_code,
            200,
        )
        self.assertFalse(LoanLiability.objects.filter(id=loan.id).exists())
