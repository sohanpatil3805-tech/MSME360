"""One business from registration to growth advice, and access checks for every endpoint."""

from datetime import date, datetime, timedelta
from decimal import Decimal as D
from unittest import mock
from uuid import uuid4

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase
from rest_framework.throttling import ScopedRateThrottle

from apps.accounts.models import User, UserRole
from apps.businesses.models import Business
from apps.financial_data import urls as financial_urls
from apps.invoices import urls as invoice_urls
from apps.memberships import urls as member_urls
from apps.memberships.models import BusinessMembership, MembershipRole

PASSWORD = f"Zq9-{uuid4().hex[:14]}"


def month_day(months_back: int, day: int) -> date:
    today = timezone.localdate()
    total = today.year * 12 + today.month - 1 - months_back
    return date(total // 12, total % 12 + 1, day)


class BusinessJourneyTests(APITestCase):
    def _call(self, method, path, body=None, expected=200):
        response = getattr(self.client, method)(f"{self.base}{path}", body, format="json")
        self.assertEqual(response.status_code, expected, (path, response.content[:600]))
        return response.json()["data"]

    def _register_and_create_business(self):
        account = {
            "email": "asha@example.com",
            "password": PASSWORD,
            "first_name": "Asha",
            "last_name": "Tester",
        }
        response = self.client.post("/api/v1/auth/register/", account, format="json")
        self.assertEqual(response.status_code, 201, response.content)
        response = self.client.post(
            "/api/v1/auth/login/",
            {"email": account["email"], "password": PASSWORD},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        token = response.json()["data"]["tokens"]["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        self.base = "/api/v1/businesses/"
        business = self._call(
            "post",
            "",
            {
                "business_name": "Journey Traders",
                "business_type": "SOLE_PROPRIETORSHIP",
                "industry": "RETAIL_TRADE",
                "city": "Pune",
                "state": "Maharashtra",
            },
            201,
        )
        self.base = f"/api/v1/businesses/{business['id']}/"

    def _add_history(self):
        """Six full months: sales 100000, rent 30000 and a loan instalment of 5000."""
        for back in range(6, 0, -1):
            rows = (
                ("SALES", "SHOP_SALES", "100000.00", "CREDIT", 5),
                ("EXPENSE", "RENT", "30000.00", "DEBIT", 6),
                ("LOAN_REPAYMENT", "LOAN_EMI", "5000.00", "DEBIT", 7),
            )
            for kind, category, amount, direction, day in rows:
                self._call(
                    "post",
                    "transactions/",
                    {
                        "transaction_date": month_day(back, day).isoformat(),
                        "description": category,
                        "transaction_type": kind,
                        "category": category,
                        "amount": amount,
                        "direction": direction,
                    },
                    201,
                )

    def _add_invoice(self, kind, number, party, amount, due_in_days):
        today = timezone.localdate()
        side = "customer" if kind == "CUSTOMER_INVOICE" else "supplier"
        return self._call(
            "post",
            "invoices/",
            {
                "invoice_number": number,
                "invoice_type": kind,
                side: party["id"],
                "issue_date": (today - timedelta(days=40)).isoformat(),
                "due_date": (today + timedelta(days=due_in_days)).isoformat(),
                "total_amount": amount,
                "tax_amount": "0.00",
                "payment_status": "UNPAID",
            },
            201,
        )

    def test_every_page_agrees_on_the_same_records(self):
        self._register_and_create_business()
        self._add_history()
        customer = self._call("post", "customers/", {"name": "Good Buyer"}, 201)
        supplier = self._call("post", "suppliers/", {"name": "Main Supplier"}, 201)
        sale = self._add_invoice("CUSTOMER_INVOICE", "S-1", customer, "50000.00", -10)
        self._add_invoice("SUPPLIER_INVOICE", "B-1", supplier, "20000.00", 10)

        before = self._call("get", "cashflow/summary/?period=all")
        self._call(
            "post",
            f"invoices/{sale['id']}/payments/",
            {"payment_date": timezone.localdate().isoformat(), "amount": "20000.00"},
            201,
        )
        self._call(
            "post",
            "inventory/",
            {
                "name": "Rice",
                "sku": "RICE-1",
                "unit_of_measurement": "KG",
                "current_stock_quantity": "100",
                "unit_cost": "40",
                "selling_price": "55",
            },
            201,
        )
        self._call(
            "post",
            "loans/",
            {
                "lender_name": "Test Bank",
                "loan_type": "TERM_LOAN",
                "principal_amount": "200000.00",
                "outstanding_amount": "120000.00",
                "interest_rate": "10",
                "emi_amount": "5000.00",
                "repayment_frequency": "MONTHLY",
                "start_date": month_day(8, 1).isoformat(),
                "maturity_date": month_day(-30, 1).isoformat(),
            },
            201,
        )

        # recording a payment closes part of the invoice and is not a second sale
        cash = self._call("get", "cashflow/summary/?period=all")
        self.assertEqual(cash["total_revenue"], before["total_revenue"])
        self.assertEqual(D(cash["total_revenue"]), D("600000"))
        # loan repayments are part of the expenses on this page
        self.assertEqual(D(cash["total_expenses"]), D("210000"))
        self.assertEqual(D(cash["total_outflows"]), D("210000"))
        self.assertEqual(D(cash["net_cash_movement"]), D("390000"))
        self.assertIsNone(cash["available_cash_balance"])

        # analytics and the monthly trend add up to the same totals
        overview = self._call("get", "analytics/overview/?period=all")
        for key in ("total_revenue", "total_expenses", "net_cash_movement"):
            self.assertEqual(D(overview[key]), D(cash[key]), key)
        series = self._call("get", "cashflow/trends/?period=all")["series"]
        self.assertEqual(len([row for row in series if D(row["inflow"]) > 0]), 6)
        self.assertEqual(sum(D(row["inflow"]) for row in series), D(cash["total_inflows"]))

        # receivables and payables are the unpaid parts of the invoices
        receivables = self._call("get", "receivables/summary/")
        payables = self._call("get", "payables/summary/")
        self.assertEqual(D(receivables["total_outstanding"]), D("30000"))
        self.assertEqual(D(receivables["overdue_amount"]), D("30000"))
        self.assertEqual(D(payables["total_outstanding"]), D("20000"))
        capital = self._call("get", "working-capital/summary/")
        self.assertEqual(D(capital["receivables"]), D("30000"))
        self.assertEqual(D(capital["payables"]), D("20000"))
        self.assertEqual(D(capital["inventory_value_at_cost"]), D("4000"))

        # all intelligence pages use the same scores and balances
        health = self._call("get", "analytics/financial-health/")
        passport = self._call("get", "credit-passport/")
        stress = self._call("get", "stress-radar/")
        rescue = self._call("get", "cashflow-rescue/")
        twin = self._call("get", "digital-twin/baseline/?horizon=3")
        advice = self._call("get", "growth-advisor/")
        self.assertEqual(health["status"], "READY")
        self.assertIsNotNone(health["overall_score"])
        self.assertIn(str(health["overall_score"]), str(passport))
        self.assertEqual(stress["financial_health"]["score"], health["overall_score"])
        scores = twin["current_scores"]
        self.assertEqual(scores["financial_health"]["score"], health["overall_score"])
        self.assertEqual(scores["business_stress"]["score"], stress["overall_score"])
        self.assertEqual(D(rescue["overdue_receivables"]["amount"]), D("30000"))
        self.assertIsNone(rescue["available_cash"]["amount"])
        self.assertEqual(D(twin["balances"]["receivables"]), D("30000"))
        self.assertEqual(D(twin["balances"]["payables"]), D("20000"))
        self.assertIsNone(twin["balances"]["bank_balance"])
        self.assertEqual(D(twin["recent_monthly_average"]["revenue"]), D("100000"))
        self.assertEqual(D(twin["recent_monthly_average"]["net_cash_flow"]), D("65000"))
        self.assertTrue(advice["has_records"])

        # a simulation answers the question and leaves every record alone
        forecast = self._call("get", "analytics/forecast/cashflow/?horizon=90d")
        self._call(
            "post",
            "digital-twin/simulate/",
            {
                "horizon_months": 3,
                "revenue_change_percent": "-20",
                "expense_change_percent": "10",
                "payment_delay_days": 0,
            },
        )
        self.assertEqual(self._call("get", "cashflow/summary/?period=all"), cash)
        after = self._call("get", "analytics/financial-health/")
        self.assertEqual(after["overall_score"], health["overall_score"])
        again = self._call("get", "analytics/forecast/cashflow/?horizon=90d")
        self.assertEqual(again["forecast"], forecast["forecast"])

        # a new sale moves every page that depends on it
        self._call(
            "post",
            "transactions/",
            {
                "transaction_date": month_day(1, 20).isoformat(),
                "description": "Extra sale",
                "transaction_type": "SALES",
                "category": "SHOP_SALES",
                "amount": "30000.00",
                "direction": "CREDIT",
            },
            201,
        )
        cash = self._call("get", "cashflow/summary/?period=all")
        twin = self._call("get", "digital-twin/baseline/?horizon=3")
        self.assertEqual(D(cash["total_revenue"]), D("630000"))
        self.assertEqual(D(twin["recent_monthly_average"]["revenue"]), D("110000"))


class AccessTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.people = {}
        cls.businesses = {}
        for name in ("mine", "theirs"):
            user = User.objects.create_user(
                email=f"{name}@example.com", password=PASSWORD, role=UserRole.MSME_OWNER
            )
            business = Business.objects.create(
                business_name=name, business_code=f"ACC-{name}".upper(), created_by=user
            )
            BusinessMembership.objects.create(
                business=business, user=user, role=MembershipRole.OWNER
            )
            cls.people[name] = user
            cls.businesses[name] = business

    def _paths(self, business):
        """Every business endpoint, filled with made-up object ids."""
        for namespace, module in (
            ("financial_data", financial_urls),
            ("invoices", invoice_urls),
            ("memberships", member_urls),
        ):
            namespace = getattr(module, "app_name", namespace)
            for pattern in module.urlpatterns:
                values = {
                    name: uuid4() if "uuid" in type(converter).__name__.lower() else "x"
                    for name, converter in pattern.pattern.converters.items()
                }
                values["business_id"] = business.id
                yield reverse(self._name(namespace, pattern.name), kwargs=values)

    @staticmethod
    def _name(namespace, name):
        return f"businesses:{namespace}:{name}"

    def test_no_endpoint_answers_a_stranger(self):
        stranger, visitor = APIClient(), APIClient()
        stranger.force_authenticate(self.people["theirs"])
        checked = 0
        for path in self._paths(self.businesses["mine"]):
            for method in ("get", "post", "patch", "put", "delete"):
                response = getattr(stranger, method)(path, {}, format="json")
                self.assertIn(response.status_code, (403, 404, 405), (method, path))
                response = getattr(visitor, method)(path, {}, format="json")
                self.assertIn(response.status_code, (401, 405), (method, path))
            self.assertIn(stranger.get(path).status_code, (403, 404, 405), path)
            checked += 1
        self.assertGreater(checked, 40)

    def test_records_of_another_business_cannot_be_linked_or_opened(self):
        self.client.force_authenticate(self.people["theirs"])
        theirs = f"/api/v1/businesses/{self.businesses['theirs'].id}/"
        customer = self.client.post(f"{theirs}customers/", {"name": "Private"}, format="json")
        customer_id = customer.json()["data"]["id"]

        self.client.force_authenticate(self.people["mine"])
        mine = f"/api/v1/businesses/{self.businesses['mine'].id}/"
        self.assertEqual(self.client.get(f"{mine}customers/{customer_id}/").status_code, 404)
        invoice = {
            "invoice_number": "X-1",
            "invoice_type": "CUSTOMER_INVOICE",
            "customer": customer_id,
            "issue_date": "2026-01-01",
            "due_date": "2026-02-01",
            "total_amount": "10.00",
        }
        response = self.client.post(f"{mine}invoices/", invoice, format="json")
        self.assertIn(response.status_code, (400, 404), response.content)
        listed = self.client.get("/api/v1/businesses/").json()["data"]
        self.assertNotIn(str(self.businesses["theirs"].id), str(listed))


class LoginLimitTests(APITestCase):
    def test_repeated_logins_are_slowed_down(self):
        login = {"email": "nobody@example.com", "password": "wrong"}
        with mock.patch.object(ScopedRateThrottle, "THROTTLE_RATES", {"auth": "3/min"}):
            codes = [
                self.client.post(
                    "/api/v1/auth/login/", login, format="json", REMOTE_ADDR="203.0.113.9"
                ).status_code
                for _ in range(4)
            ]
        self.assertNotIn(429, codes[:3])
        self.assertEqual(codes[3], 429)

    def test_token_refresh_is_not_limited(self):
        # the frontend refreshes the token on every page load
        with mock.patch.object(ScopedRateThrottle, "THROTTLE_RATES", {"auth": "3/min"}):
            for _ in range(6):
                response = self.client.post(
                    "/api/v1/auth/token/refresh/", {"refresh": "bad"}, format="json"
                )
                self.assertEqual(response.status_code, 401)


class TimestampTests(APITestCase):
    def test_times_are_not_shifted(self):
        user = User.objects.create_user(
            email="clock@example.com", password=PASSWORD, role=UserRole.MSME_OWNER
        )
        business = Business.objects.create(
            business_name="Clock", business_code="CLOCK-1", created_by=user
        )
        BusinessMembership.objects.create(business=business, user=user, role=MembershipRole.OWNER)
        self.client.force_authenticate(user)
        data = self.client.get(f"/api/v1/businesses/{business.id}/").json()["data"]
        self.assertEqual(datetime.fromisoformat(data["created_at"]), business.created_at)
