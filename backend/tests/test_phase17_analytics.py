"""Phase 17 backend tests: financial analytics, forecasting, accuracy & isolation."""

from io import StringIO

from django.core.management import call_command
from rest_framework.test import APITestCase

from apps.accounts.models import User
from apps.businesses.models import Business
from apps.core.demo_data.generator import DEFAULT_DEMO_OWNER_EMAIL
from apps.memberships.models import BusinessMembership, MembershipRole


class Phase17AnalyticsForecastingTests(APITestCase):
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
            email="an.outsider@msme360.example",
            password="StrongPassword!2026",
            first_name="Out",
            last_name="Sider",
        )
        self.mfg = Business.objects.get(business_code="DEMO-MFG-001")
        self.stressed = Business.objects.get(business_code="DEMO-STR-001")
        self.client.force_authenticate(user=self.owner)

    def test_overview_revenue_expenses_and_party_analytics(self):
        ov_resp = self.client.get(
            f"/api/v1/businesses/{self.mfg.id}/analytics/overview/?period=12m&reference_date=2026-12-22"
        )
        self.assertEqual(ov_resp.status_code, 200)
        ov = ov_resp.json()["data"]
        self.assertIsNone(ov["gross_profit"])
        self.assertGreater(ov["months_with_data"], 6)
        self.assertGreater(len(ov["monthly_series"]), 6)

        rev_resp = self.client.get(
            f"/api/v1/businesses/{self.mfg.id}/analytics/revenue/?period=12m&reference_date=2026-12-22"
        )
        self.assertEqual(rev_resp.status_code, 200)
        self.assertIsNotNone(rev_resp.json()["data"]["best_period"])

        exp_resp = self.client.get(
            f"/api/v1/businesses/{self.mfg.id}/analytics/expenses/?period=6m&reference_date=2026-12-22"
        )
        self.assertEqual(exp_resp.status_code, 200)
        self.assertGreater(len(exp_resp.json()["data"]["categories"]), 0)

        cust_resp = self.client.get(f"/api/v1/businesses/{self.mfg.id}/analytics/customers/")
        self.assertEqual(cust_resp.status_code, 200)
        self.assertGreater(len(cust_resp.json()["data"]["top_customers_by_receipts"]), 0)

        supp_resp = self.client.get(f"/api/v1/businesses/{self.mfg.id}/analytics/suppliers/")
        self.assertEqual(supp_resp.status_code, 200)
        self.assertGreater(len(supp_resp.json()["data"]["top_suppliers_by_payments"]), 0)

    def test_revenue_cashflow_forecasts_and_accuracy_backtest(self):
        rev_f = self.client.get(
            f"/api/v1/businesses/{self.mfg.id}/analytics/forecast/revenue/?horizon=90d&reference_date=2026-12-22"
        )
        self.assertEqual(rev_f.status_code, 200)
        rf = rev_f.json()["data"]
        self.assertEqual(rf["status"], "READY")
        self.assertEqual(len(rf["forecast"]), 3)
        self.assertIn(rf["confidence"], {"LOW", "MODERATE", "HIGHER"})

        cf_f = self.client.get(
            f"/api/v1/businesses/{self.stressed.id}/analytics/forecast/cashflow/?horizon=6m&reference_date=2026-12-22"
        )
        self.assertEqual(cf_f.status_code, 200)
        cf = cf_f.json()["data"]
        self.assertEqual(cf["status"], "READY")
        self.assertEqual(len(cf["forecast"]), 6)
        self.assertIn("net cash movement", cf["opening_cash_note"].lower())

        acc_resp = self.client.get(
            f"/api/v1/businesses/{self.mfg.id}/analytics/forecast/accuracy/?reference_date=2026-12-22"
        )
        self.assertEqual(acc_resp.status_code, 200)
        acc = acc_resp.json()["data"]
        self.assertEqual(acc["status"], "EVALUATED")
        self.assertIsNotNone(acc["mae"])
        self.assertGreater(acc["evaluated_months"], 0)

    def test_insufficient_data_and_cross_business_isolation(self):
        empty_biz = Business.objects.create(
            business_name="New Sparse Biz",
            business_code="DEMO-SP-001",
            created_by=self.owner,
        )
        BusinessMembership.objects.create(
            business=empty_biz, user=self.owner, role=MembershipRole.OWNER
        )

        rf = self.client.get(
            f"/api/v1/businesses/{empty_biz.id}/analytics/forecast/revenue/?horizon=90d"
        ).json()["data"]
        self.assertEqual(rf["status"], "INSUFFICIENT_DATA")
        self.assertEqual(rf["confidence"], "INSUFFICIENT_DATA")
        self.assertEqual(rf["forecast"], [])

        acc = self.client.get(
            f"/api/v1/businesses/{empty_biz.id}/analytics/forecast/accuracy/"
        ).json()["data"]
        self.assertEqual(acc["status"], "INSUFFICIENT_DATA")
        self.assertIsNone(acc["mae"])

        self.client.force_authenticate(user=self.outsider)
        for ep in (
            "analytics/overview/",
            "analytics/forecast/revenue/",
            "analytics/forecast/cashflow/",
            "analytics/forecast/accuracy/",
        ):
            self.assertIn(
                self.client.get(f"/api/v1/businesses/{self.mfg.id}/{ep}").status_code,
                (403, 404),
            )
