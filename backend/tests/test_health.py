"""Phase 1 smoke & foundation tests: health API, envelopes, RBAC, and Decimal math."""

from decimal import Decimal
from unittest.mock import patch

from django.db.utils import OperationalError
from django.test import TestCase
from rest_framework.test import APIRequestFactory, APITestCase

from apps.accounts.models import LanguageChoices, User, UserRole
from apps.core.permissions import IsLender, IsMsmeOwner, IsPlatformAdmin
from domain.money import format_decimal_string, quantize_money, safe_divide, to_decimal


class HealthCheckAPITests(APITestCase):
    def test_health_endpoint_returns_canonical_envelope(self):
        response = self.client.get("/api/v1/health/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("X-Request-ID", response.headers)

        body = response.json()
        self.assertTrue(body["success"])
        self.assertEqual(body["data"]["status"], "ok")
        self.assertEqual(body["data"]["api_version"], "v1")
        self.assertEqual(body["data"]["database"]["status"], "ok")
        self.assertEqual(body["data"]["supported_languages"], ["en", "mr", "hi"])
        self.assertEqual(body["meta"]["request_id"], response.headers["X-Request-ID"])

    def test_health_endpoint_echoes_valid_request_id(self):
        response = self.client.get("/api/v1/health/", HTTP_X_REQUEST_ID="client_trace-01")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["X-Request-ID"], "client_trace-01")
        self.assertEqual(response.json()["meta"]["request_id"], "client_trace-01")

    def test_health_endpoint_returns_503_when_database_unavailable(self):
        with patch("apps.core.views.connections") as mock_connections:
            mock_connections.__getitem__.return_value.vendor = "postgresql"
            mock_connections.__getitem__.return_value.cursor.side_effect = OperationalError("db down")
            response = self.client.get("/api/v1/health/")

        self.assertEqual(response.status_code, 503)
        body = response.json()
        self.assertEqual(body["data"]["status"], "degraded")
        self.assertEqual(body["data"]["database"]["status"], "unavailable")
        self.assertNotIn("db down", str(body))

    def test_unknown_route_returns_json_error_envelope(self):
        response = self.client.get("/api/v1/does-not-exist/")
        self.assertEqual(response.status_code, 404)
        body = response.json()
        self.assertFalse(body["success"])
        self.assertEqual(body["error"]["code"], "NOT_FOUND")
        self.assertIn("meta", body)


class UserAndPermissionTests(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.owner = User.objects.create_user(
            email="owner@example.com",
            full_name="Asha Kulkarni",
            role=UserRole.MSME_OWNER,
            preferred_language=LanguageChoices.MARATHI,
        )
        self.lender = User.objects.create_user(
            email="lender@example.com",
            full_name="Vikram Rao",
            role=UserRole.LENDER,
            preferred_language=LanguageChoices.ENGLISH,
        )
        self.admin = User.objects.create_user(
            email="admin@example.com",
            full_name="Priya Deshmukh",
            role=UserRole.ADMIN,
            preferred_language=LanguageChoices.HINDI,
        )

    def test_email_normalized_and_language_persisted(self):
        user = User.objects.create_user(
            email="  Owner.Two@Example.COM ",
            preferred_language=LanguageChoices.HINDI,
        )
        self.assertEqual(user.email, "owner.two@example.com")
        self.assertEqual(user.preferred_language, "hi")

    def test_role_permission_boundaries(self):
        owner_req = self.factory.get("/")
        owner_req.user = self.owner
        self.assertTrue(IsMsmeOwner().has_permission(owner_req, None))
        self.assertFalse(IsLender().has_permission(owner_req, None))
        self.assertFalse(IsPlatformAdmin().has_permission(owner_req, None))

        lender_req = self.factory.get("/")
        lender_req.user = self.lender
        self.assertFalse(IsMsmeOwner().has_permission(lender_req, None))
        self.assertTrue(IsLender().has_permission(lender_req, None))
        self.assertFalse(IsPlatformAdmin().has_permission(lender_req, None))

        admin_req = self.factory.get("/")
        admin_req.user = self.admin
        self.assertFalse(IsMsmeOwner().has_permission(admin_req, None))
        self.assertFalse(IsLender().has_permission(admin_req, None))
        self.assertTrue(IsPlatformAdmin().has_permission(admin_req, None))


class DecimalMoneyUtilityTests(TestCase):
    def test_rejects_float_inputs(self):
        with self.assertRaises(TypeError):
            to_decimal(10.25)

    def test_quantize_and_format_money(self):
        self.assertEqual(quantize_money("125430.505"), Decimal("125430.51"))
        self.assertEqual(format_decimal_string("125430.5"), "125430.50")

    def test_safe_divide_handles_zero(self):
        self.assertIsNone(safe_divide("100.00", "0"))
        self.assertEqual(safe_divide("100.00", "3"), Decimal("33.3333"))
