"""Comprehensive Phase 2 automated test suite: auth, RBAC, isolation, integrity, and Neon config."""

import os
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import LanguageChoices, User, UserRole
from apps.audit.models import AuditLog
from apps.businesses.models import Business
from apps.financial_data.models import (
    DataSourceType,
    FinancialTransaction,
    InventoryItem,
    LoanLiability,
    TransactionDirection,
    TransactionType,
)
from apps.invoices.models import Customer, Invoice, InvoicePaymentStatus, InvoiceType, Supplier
from apps.memberships.models import AccessScope, BusinessMembership, MembershipRole
from apps.notifications.models import Notification, NotificationPreference
from config.settings.base import build_postgres_database_config


class NeonDatabaseConfigTests(TestCase):
    def test_pooled_url_enables_ssl_and_disables_server_side_cursors(self):
        env = {
            "DATABASE_URL": "postgresql://u:p@ep-cool-123-pooler.ap-southeast-1.aws.neon.tech/neondb",
            "DIRECT_DATABASE_URL": "postgresql://u:p@ep-cool-123.ap-southeast-1.aws.neon.tech/neondb",
        }
        with patch.dict(os.environ, env, clear=False), patch("sys.argv", ["manage.py", "runserver"]):
            cfg = build_postgres_database_config("development")
        self.assertIn("-pooler.", cfg["HOST"])
        self.assertEqual(cfg["OPTIONS"]["sslmode"], "require")
        self.assertTrue(cfg["DISABLE_SERVER_SIDE_CURSORS"])
        self.assertEqual(cfg["CONN_MAX_AGE"], 0)

    def test_migrate_command_selects_direct_database_url(self):
        env = {
            "DATABASE_URL": "postgresql://u:p@ep-cool-123-pooler.ap-southeast-1.aws.neon.tech/neondb",
            "DIRECT_DATABASE_URL": "postgresql://u:p@ep-cool-123.ap-southeast-1.aws.neon.tech/neondb",
        }
        with patch.dict(os.environ, env, clear=False), patch("sys.argv", ["manage.py", "migrate"]):
            cfg = build_postgres_database_config("production")
        self.assertNotIn("-pooler.", cfg["HOST"])
        self.assertEqual(cfg["OPTIONS"]["sslmode"], "require")
        self.assertNotIn("DISABLE_SERVER_SIDE_CURSORS", cfg)


class AuthAndProfileAPITests(APITestCase):
    def test_refresh_for_a_deleted_user_returns_401(self):
        user = User.objects.create_user(email="gone@example.test", password="Test-pass-123!")
        refresh = str(RefreshToken.for_user(user))
        user.delete()
        response = self.client.post(
            "/api/v1/auth/token/refresh/", {"refresh": refresh}, format="json"
        )
        self.assertEqual(response.status_code, 401)
        self.assertFalse(response.json()["success"])

    def test_register_login_refresh_me_and_logout_lifecycle(self):
        reg_resp = self.client.post(
            "/api/v1/auth/register/",
            {
                "email": "Asha.Kulkarni@Example.COM",
                "password": "StrongPassword!2026",
                "first_name": "Asha",
                "last_name": "Kulkarni",
                "phone_number": "+919800000001",
                "preferred_language": "mr",
            },
            format="json",
        )
        self.assertEqual(reg_resp.status_code, 201)
        reg_data = reg_resp.json()["data"]
        self.assertEqual(reg_data["user"]["email"], "asha.kulkarni@example.com")
        self.assertEqual(reg_data["user"]["preferred_language"], "mr")
        self.assertIn("access", reg_data["tokens"])
        self.assertIn("refresh", reg_data["tokens"])
        self.assertTrue(NotificationPreference.objects.filter(user__email="asha.kulkarni@example.com").exists())

        # Duplicate email rejected
        dup_resp = self.client.post(
            "/api/v1/auth/register/",
            {
                "email": "asha.kulkarni@example.com",
                "password": "StrongPassword!2026",
                "first_name": "Asha",
            },
            format="json",
        )
        self.assertEqual(dup_resp.status_code, 409)

        # Admin self-registration blocked
        admin_reg = self.client.post(
            "/api/v1/auth/register/",
            {
                "email": "badadmin@example.com",
                "password": "StrongPassword!2026",
                "first_name": "Bad",
                "role": "ADMIN",
            },
            format="json",
        )
        self.assertEqual(admin_reg.status_code, 400)

        # Login with normalized email
        login_resp = self.client.post(
            "/api/v1/auth/login/",
            {"email": "asha.kulkarni@example.com", "password": "StrongPassword!2026"},
            format="json",
        )
        self.assertEqual(login_resp.status_code, 200)
        tokens = login_resp.json()["data"]["tokens"]

        # Access /me/
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        me_resp = self.client.get("/api/v1/auth/me/")
        self.assertEqual(me_resp.status_code, 200)
        self.assertEqual(me_resp.json()["data"]["full_name"], "Asha Kulkarni")

        # Update preferred_language and verify sync to NotificationPreference
        patch_me = self.client.patch(
            "/api/v1/auth/me/",
            {"preferred_language": "hi"},
            format="json",
        )
        self.assertEqual(patch_me.status_code, 200)
        self.assertEqual(patch_me.json()["data"]["preferred_language"], "hi")
        pref = NotificationPreference.objects.get(user__email="asha.kulkarni@example.com")
        self.assertEqual(pref.preferred_language, "hi")

        # Refresh token rotation
        refresh_resp = self.client.post(
            "/api/v1/auth/token/refresh/",
            {"refresh": tokens["refresh"]},
            format="json",
        )
        self.assertEqual(refresh_resp.status_code, 200)
        new_refresh = refresh_resp.json()["data"]["refresh"]
        new_access = refresh_resp.json()["data"]["access"]

        # Logout blacklists refresh token
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {new_access}")
        logout_resp = self.client.post(
            "/api/v1/auth/logout/",
            {"refresh": new_refresh},
            format="json",
        )
        self.assertEqual(logout_resp.status_code, 200)

        # Reusing blacklisted refresh token fails
        reused = self.client.post(
            "/api/v1/auth/token/refresh/",
            {"refresh": new_refresh},
            format="json",
        )
        self.assertEqual(reused.status_code, 401)

    def test_invalid_login_returns_401(self):
        User.objects.create_user(email="u@example.com", password="ValidPassword!2026", first_name="U")
        resp = self.client.post(
            "/api/v1/auth/login/",
            {"email": "u@example.com", "password": "WrongPassword"},
            format="json",
        )
        self.assertEqual(resp.status_code, 401)
        self.assertFalse(resp.json()["success"])


class BusinessIsolationAndPermissionsTests(APITestCase):
    def setUp(self):
        self.owner_a = User.objects.create_user(
            email="ownera@example.com",
            password="ValidPassword!2026",
            first_name="Owner",
            last_name="A",
            role=UserRole.MSME_OWNER,
        )
        self.owner_b = User.objects.create_user(
            email="ownerb@example.com",
            password="ValidPassword!2026",
            first_name="Owner",
            last_name="B",
            role=UserRole.MSME_OWNER,
        )
        self.staff_a = User.objects.create_user(
            email="staffa@example.com",
            password="ValidPassword!2026",
            first_name="Staff",
            last_name="A",
            role=UserRole.MSME_OWNER,
        )
        self.lender = User.objects.create_user(
            email="lender@example.com",
            password="ValidPassword!2026",
            first_name="Lender",
            last_name="One",
            role=UserRole.LENDER,
        )

        self.biz_a = Business.objects.create(business_name="Sahyadri Textiles", created_by=self.owner_a)
        BusinessMembership.objects.create(
            business=self.biz_a, user=self.owner_a, role=MembershipRole.OWNER
        )
        self.biz_b = Business.objects.create(business_name="Deccan Engineering", created_by=self.owner_b)
        BusinessMembership.objects.create(
            business=self.biz_b, user=self.owner_b, role=MembershipRole.OWNER
        )

        FinancialTransaction.objects.create(
            business=self.biz_b,
            transaction_date="2026-11-10",
            transaction_type=TransactionType.SALES,
            category="REVENUE",
            amount=Decimal("45000.00"),
            direction=TransactionDirection.CREDIT,
        )

    def _auth_as(self, user: User):
        self.client.force_authenticate(user=user)

    def test_create_business_with_optional_fields_and_masked_pan(self):
        self._auth_as(self.owner_a)
        # Minimal unregistered business (no GSTIN, no PAN, no establishment_date)
        minimal = self.client.post(
            "/api/v1/businesses/",
            {"business_name": "Kisan Dairy Micro"},
            format="json",
        )
        self.assertEqual(minimal.status_code, 201)
        self.assertIsNone(minimal.json()["data"]["gstin"])
        self.assertFalse(minimal.json()["data"]["has_pan"])

        # Business with valid GSTIN + PAN: PAN must be masked and never stored/returned plaintext
        with_pan = self.client.post(
            "/api/v1/businesses/",
            {
                "business_name": "Pune Precision Tools",
                "gstin": "27AABCU9603R1ZM",
                "pan": "ZZZPK1234M",
                "pincode": "411001",
            },
            format="json",
        )
        self.assertEqual(with_pan.status_code, 201)
        data = with_pan.json()["data"]
        self.assertTrue(data["has_pan"])
        self.assertEqual(data["pan_masked"], "******234M")
        self.assertNotIn("ZZZPK1234M", str(data))

    def test_unauthenticated_business_creation_rejected_and_ownership_ignores_spoofed_user(self):
        # Unauthenticated request must return 401
        unauth = self.client.post(
            "/api/v1/businesses/",
            {"business_name": "Anon Enterprise"},
            format="json",
        )
        self.assertEqual(unauth.status_code, 401)

        # Authenticated owner attempting to spoof created_by still owns the business
        self._auth_as(self.owner_a)
        created_resp = self.client.post(
            "/api/v1/businesses/",
            {
                "business_name": "Deccan Spice Co",
                "created_by": str(self.owner_b.id),
                "pincode": "411001",
                "country": "India",
            },
            format="json",
        )
        self.assertEqual(created_resp.status_code, 201)
        biz = Business.objects.get(id=created_resp.json()["data"]["id"])
        self.assertEqual(biz.created_by, self.owner_a)
        self.assertTrue(
            BusinessMembership.objects.filter(
                business=biz, user=self.owner_a, role=MembershipRole.OWNER
            ).exists()
        )
        self.assertFalse(
            BusinessMembership.objects.filter(business=biz, user=self.owner_b).exists()
        )

        # Invalid GSTIN and currency fail field-level validation (400 VALIDATION_ERROR)
        invalid_fields = self.client.post(
            "/api/v1/businesses/",
            {
                "business_name": "Invalid Biz",
                "gstin": "BAD-GSTIN",
                "preferred_currency": "12",
            },
            format="json",
        )
        self.assertEqual(invalid_fields.status_code, 400)
        field_details = invalid_fields.json()["error"]["details"]
        self.assertIn("gstin", field_details)
        self.assertIn("preferred_currency", field_details)

        # Invalid Indian pincode fails cross-field serializer validation (400 VALIDATION_ERROR)
        invalid_pincode = self.client.post(
            "/api/v1/businesses/",
            {
                "business_name": "Invalid Pincode Biz",
                "pincode": "41A",
                "country": "India",
            },
            format="json",
        )
        self.assertEqual(invalid_pincode.status_code, 400)
        self.assertIn("pincode", invalid_pincode.json()["error"]["details"])

    def test_cross_business_isolation_blocks_access_across_all_endpoints(self):
        self._auth_as(self.owner_a)
        biz_b_id = self.biz_b.id

        for path in [
            f"/api/v1/businesses/{biz_b_id}/",
            f"/api/v1/businesses/{biz_b_id}/members/",
            f"/api/v1/businesses/{biz_b_id}/transactions/",
            f"/api/v1/businesses/{biz_b_id}/data-sources/",
            f"/api/v1/businesses/{biz_b_id}/invoices/",
            f"/api/v1/businesses/{biz_b_id}/inventory/",
            f"/api/v1/businesses/{biz_b_id}/loans/",
        ]:
            resp = self.client.get(path)
            self.assertEqual(resp.status_code, 404, msg=f"Expected 404 on {path}, got {resp.status_code}")

        # Attempt to mutate business B fails
        patch_b = self.client.patch(
            f"/api/v1/businesses/{biz_b_id}/",
            {"business_name": "Hijacked"},
            format="json",
        )
        self.assertEqual(patch_b.status_code, 404)

    def test_membership_management_and_staff_restrictions(self):
        self._auth_as(self.owner_a)
        add_staff = self.client.post(
            f"/api/v1/businesses/{self.biz_a.id}/members/",
            {"email": "staffa@example.com", "role": "STAFF"},
            format="json",
        )
        self.assertEqual(add_staff.status_code, 201)
        self.assertTrue(Notification.objects.filter(user=self.staff_a, business=self.biz_a).exists())

        # Staff can read transactions but cannot add members or patch business profile
        self._auth_as(self.staff_a)
        self.assertEqual(self.client.get(f"/api/v1/businesses/{self.biz_a.id}/transactions/").status_code, 200)
        self.assertEqual(
            self.client.post(
                f"/api/v1/businesses/{self.biz_a.id}/members/",
                {"email": "ownerb@example.com", "role": "STAFF"},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/v1/businesses/{self.biz_a.id}/",
                {"business_name": "Unauthorized Edit"},
                format="json",
            ).status_code,
            403,
        )

    def test_lender_requires_explicit_consent_and_respects_revocation(self):
        self._auth_as(self.lender)
        # Lender cannot create MSME businesses or access business B without grant
        self.assertEqual(
            self.client.post("/api/v1/businesses/", {"business_name": "Fake"}, format="json").status_code,
            403,
        )
        self.assertEqual(self.client.get(f"/api/v1/businesses/{self.biz_b.id}/transactions/").status_code, 404)

        # Owner B grants scoped consent to Lender (only BUSINESS_PROFILE + FINANCIAL_TRANSACTIONS)
        self._auth_as(self.owner_b)
        grant_resp = self.client.post(
            f"/api/v1/businesses/{self.biz_b.id}/access-grants/",
            {
                "recipient_email": "lender@example.com",
                "permission_scope": [AccessScope.BUSINESS_PROFILE, AccessScope.FINANCIAL_TRANSACTIONS],
                "expires_at": (timezone.now() + timedelta(days=7)).isoformat(),
                "purpose": "Working capital assessment",
            },
            format="json",
        )
        self.assertEqual(grant_resp.status_code, 201)
        grant_id = grant_resp.json()["data"]["id"]

        # Lender can read allowed scopes, blocked from ungranted scope & writes
        self._auth_as(self.lender)
        self.assertEqual(self.client.get(f"/api/v1/businesses/{self.biz_b.id}/transactions/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/v1/businesses/{self.biz_b.id}/invoices/").status_code, 403)
        self.assertEqual(
            self.client.post(
                f"/api/v1/businesses/{self.biz_b.id}/transactions/",
                {
                    "transaction_date": "2026-11-12",
                    "transaction_type": "SALES",
                    "amount": "100.00",
                    "direction": "CREDIT",
                },
                format="json",
            ).status_code,
            404,
        )

        # Owner B revokes grant -> lender immediately blocked
        self._auth_as(self.owner_b)
        rev = self.client.post(f"/api/v1/businesses/{self.biz_b.id}/access-grants/{grant_id}/revoke/")
        self.assertEqual(rev.status_code, 200)

        self._auth_as(self.lender)
        self.assertEqual(self.client.get(f"/api/v1/businesses/{self.biz_b.id}/transactions/").status_code, 403)


class FinancialIntegrityAndInvoicesTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            email="finowner@example.com",
            password="ValidPassword!2026",
            first_name="Fin",
            last_name="Owner",
        )
        self.other_owner = User.objects.create_user(
            email="otherfin@example.com",
            password="ValidPassword!2026",
            first_name="Other",
            last_name="Owner",
        )
        self.biz = Business.objects.create(business_name="Maratha Agro Foods", created_by=self.owner)
        BusinessMembership.objects.create(business=self.biz, user=self.owner, role=MembershipRole.OWNER)

        self.other_biz = Business.objects.create(business_name="Foreign Biz", created_by=self.other_owner)
        BusinessMembership.objects.create(
            business=self.other_biz, user=self.other_owner, role=MembershipRole.OWNER
        )

        self.customer = Customer.objects.create(
            business=self.biz,
            name="Western Grocers",
            customer_identifier="CUST-01",
            contact_email="private@westerngrocers.example",
        )
        self.supplier = Supplier.objects.create(
            business=self.biz,
            name="Nashik Packaging",
            supplier_identifier="SUP-01",
        )
        self.client.force_authenticate(user=self.owner)

    def test_data_source_rejects_public_url_and_duplicate_checksum(self):
        bad_url = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/data-sources/",
            {
                "source_type": DataSourceType.BANK_STATEMENT,
                "original_filename": "stmt.pdf",
                "file_storage_ref": "https://public-bucket.example.com/stmt.pdf",
            },
            format="json",
        )
        self.assertEqual(bad_url.status_code, 400)

        good = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/data-sources/",
            {
                "source_type": DataSourceType.BANK_STATEMENT,
                "original_filename": "nov-stmt.csv",
                "file_storage_ref": "private-vault/biz1/nov-stmt.csv",
                "file_checksum_sha256": "abc123def456",
                "reporting_period_start": "2026-11-01",
                "reporting_period_end": "2026-11-30",
            },
            format="json",
        )
        self.assertEqual(good.status_code, 201)

        dup = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/data-sources/",
            {
                "source_type": DataSourceType.BANK_STATEMENT,
                "original_filename": "nov-stmt-copy.csv",
                "file_storage_ref": "private-vault/biz1/nov-stmt-copy.csv",
                "file_checksum_sha256": "abc123def456",
            },
            format="json",
        )
        self.assertEqual(dup.status_code, 409)

    def test_transaction_decimal_precision_and_duplicate_prevention(self):
        resp = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/transactions/",
            {
                "transaction_date": "2026-11-15",
                "description": "UPI receipt from Western Grocers",
                "transaction_type": "SALES",
                "category": "wholesale_sales",
                "amount": "125430.75",
                "direction": "CREDIT",
                "external_reference": "UTR99887766",
                "idempotency_key": "import-row-1",
                "customer": str(self.customer.id),
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.json()["data"]["amount"], "125430.75")
        self.assertEqual(resp.json()["data"]["category"], "WHOLESALE_SALES")

        # Duplicate idempotency_key rejected with 409
        dup = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/transactions/",
            {
                "transaction_date": "2026-11-15",
                "transaction_type": "SALES",
                "amount": "125430.75",
                "direction": "CREDIT",
                "idempotency_key": "import-row-1",
            },
            format="json",
        )
        self.assertEqual(dup.status_code, 409)

        # Negative or zero amount rejected
        zero_tx = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/transactions/",
            {
                "transaction_date": "2026-11-15",
                "transaction_type": "SALES",
                "amount": "0.00",
                "direction": "CREDIT",
            },
            format="json",
        )
        self.assertEqual(zero_tx.status_code, 400)

    def test_duplicate_invoice_prevention_and_partial_payments(self):
        inv_resp = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/invoices/",
            {
                "invoice_number": "INV-2026-001",
                "invoice_type": InvoiceType.CUSTOMER_INVOICE,
                "customer": str(self.customer.id),
                "issue_date": "2026-11-01",
                "due_date": "2026-11-30",
                "total_amount": "1000.00",
                "tax_amount": "152.54",
            },
            format="json",
        )
        self.assertEqual(inv_resp.status_code, 201)
        inv_id = inv_resp.json()["data"]["id"]
        self.assertEqual(inv_resp.json()["data"]["outstanding_amount"], "1000.00")

        # Duplicate invoice_number + invoice_type in same business -> 409
        dup_inv = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/invoices/",
            {
                "invoice_number": "INV-2026-001",
                "invoice_type": InvoiceType.CUSTOMER_INVOICE,
                "issue_date": "2026-11-02",
                "due_date": "2026-11-30",
                "total_amount": "500.00",
            },
            format="json",
        )
        self.assertEqual(dup_inv.status_code, 409)

        # Partial payment 1: 400.25 -> PARTIALLY_PAID, outstanding 599.75
        pay1 = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/invoices/{inv_id}/payments/",
            {
                "payment_date": "2026-11-10",
                "amount": "400.25",
                "payment_reference": "NEFT-01",
            },
            format="json",
        )
        self.assertEqual(pay1.status_code, 201)
        self.assertEqual(pay1.json()["data"]["invoice"]["amount_paid"], "400.25")
        self.assertEqual(pay1.json()["data"]["invoice"]["outstanding_amount"], "599.75")
        self.assertEqual(pay1.json()["data"]["invoice"]["payment_status"], InvoicePaymentStatus.PARTIALLY_PAID)

        # Overpayment (600.00 > 599.75) rejected
        overpay = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/invoices/{inv_id}/payments/",
            {
                "payment_date": "2026-11-11",
                "amount": "600.00",
            },
            format="json",
        )
        self.assertEqual(overpay.status_code, 400)

        # Final partial payment: 599.75 -> PAID, outstanding 0.00
        pay2 = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/invoices/{inv_id}/payments/",
            {
                "payment_date": "2026-11-12",
                "amount": "599.75",
                "payment_reference": "NEFT-02",
            },
            format="json",
        )
        self.assertEqual(pay2.status_code, 201)
        self.assertEqual(pay2.json()["data"]["invoice"]["amount_paid"], "1000.00")
        self.assertEqual(pay2.json()["data"]["invoice"]["outstanding_amount"], "0.00")
        self.assertEqual(pay2.json()["data"]["invoice"]["payment_status"], InvoicePaymentStatus.PAID)

        # Check persisted DB state
        inv = Invoice.objects.get(id=inv_id)
        self.assertEqual(inv.payments.count(), 2)

        # Customer summary list omits contact_email
        cust_list = self.client.get(f"/api/v1/businesses/{self.biz.id}/customers/")
        self.assertEqual(cust_list.status_code, 200)
        self.assertNotIn("contact_email", cust_list.json()["data"][0])

    def test_inventory_movements_and_incomplete_loan_records(self):
        item_resp = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/inventory/",
            {
                "name": "Corrugated Boxes",
                "sku": "BOX-500",
                "unit_of_measurement": "PCS",
                "current_stock_quantity": "100.0000",
                "unit_cost": "18.5000",
                "reorder_threshold": "25.0000",
            },
            format="json",
        )
        self.assertEqual(item_resp.status_code, 201)
        item_id = item_resp.json()["data"]["id"]

        # Sale of 30 -> stock becomes 70.0000
        sale = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/inventory/{item_id}/movements/",
            {
                "movement_type": "SALE",
                "quantity_delta": "30.0000",
                "occurred_at": timezone.now().isoformat(),
                "reference_note": "Order #102",
            },
            format="json",
        )
        self.assertEqual(sale.status_code, 201)
        self.assertEqual(sale.json()["data"]["quantity_after"], "70.0000")

        # Sale exceeding stock (80 > 70) -> 409 conflict
        oversell = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/inventory/{item_id}/movements/",
            {
                "movement_type": "SALE",
                "quantity_delta": "80.0000",
                "occurred_at": timezone.now().isoformat(),
            },
            format="json",
        )
        self.assertEqual(oversell.status_code, 409)
        self.assertEqual(InventoryItem.objects.get(id=item_id).current_stock_quantity, Decimal("70.0000"))

        # Incomplete loan record (unknown interest rate / principal / dates)
        loan_resp = self.client.post(
            f"/api/v1/businesses/{self.biz.id}/loans/",
            {
                "lender_name": "Local Cooperative Credit Society",
                "loan_type": "WORKING_CAPITAL",
                "outstanding_amount": "250000.00",
            },
            format="json",
        )
        self.assertEqual(loan_resp.status_code, 201)
        loan_data = loan_resp.json()["data"]
        self.assertIsNone(loan_data["principal_amount"])
        self.assertIsNone(loan_data["interest_rate"])
        self.assertEqual(loan_data["outstanding_amount"], "250000.00")
        self.assertTrue(LoanLiability.objects.filter(id=loan_data["id"]).exists())
        self.assertTrue(AuditLog.objects.filter(business_id=self.biz.id).exists())

    def test_notifications_and_openapi_schema(self):
        notif = Notification.objects.create(
            user=self.owner,
            business=self.biz,
            title="Test alert",
            message="Invoice due soon",
        )
        other_notif = Notification.objects.create(
            user=self.other_owner,
            title="Other user alert",
            message="Private",
        )

        list_resp = self.client.get("/api/v1/notifications/")
        self.assertEqual(list_resp.status_code, 200)
        self.assertEqual(len(list_resp.json()["data"]), 1)

        # Cannot mark another user's notification read
        self.assertEqual(self.client.patch(f"/api/v1/notifications/{other_notif.id}/read/").status_code, 404)

        read_resp = self.client.patch(f"/api/v1/notifications/{notif.id}/read/")
        self.assertEqual(read_resp.status_code, 200)
        self.assertTrue(read_resp.json()["data"]["is_read"])

        pref_resp = self.client.patch(
            "/api/v1/notifications/preferences/",
            {"email_enabled": False, "push_enabled": True, "preferred_language": "mr"},
            format="json",
        )
        self.assertEqual(pref_resp.status_code, 200)
        self.assertFalse(pref_resp.json()["data"]["email_enabled"])
        self.assertTrue(pref_resp.json()["data"]["push_enabled"])
        self.owner.refresh_from_db()
        self.assertEqual(self.owner.preferred_language, LanguageChoices.MARATHI)

        # OpenAPI schema endpoint returns valid schema
        schema_resp = self.client.get("/api/v1/schema/")
        self.assertEqual(schema_resp.status_code, 200)
