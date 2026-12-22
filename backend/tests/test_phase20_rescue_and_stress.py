"""Tests for the cashflow rescue engine and the business stress radar (Phase 20)."""

import uuid
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal as D
from io import StringIO

from django.core.management import call_command
from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from apps.accounts.models import User, UserRole
from apps.businesses.models import Business
from apps.financial_data.cashflow_services import get_payables_summary, get_receivables_summary
from apps.financial_data.health_services import get_financial_health
from apps.financial_data.models import (
    FinancialTransaction,
    InventoryItem,
    InventoryMovement,
    InventoryMovementType,
    LoanLiability,
    LoanStatus,
    ReconciliationStatus,
    TransactionDirection,
    TransactionType,
)
from apps.financial_data.passport_services import get_credit_passport
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePayment,
    InvoicePaymentStatus,
    InvoiceType,
    Supplier,
)
from apps.memberships.models import BusinessMembership, MembershipRole
from domain.engines import stress_config as config
from domain.engines.rescue import (
    OpenInvoice,
    RescueInputs,
    build_rescue,
    measure_obligations,
    prioritise,
    timing_due,
    timing_overdue,
)
from domain.engines.stress_radar import (
    Balance,
    Delay,
    Forecast,
    PeriodTotals,
    RadarInputs,
    assess_stress,
    severity_for,
)

REFERENCE = "2026-12-15"
AS_OF = date(2026, 12, 15)
CREDITS = {TransactionType.SALES, TransactionType.OWNER_CONTRIBUTION}


def totals(revenue, expenses):
    return PeriodTotals(D(revenue), D(expenses), D(revenue), D(expenses))


def healthy_inputs(**changes):
    data = RadarInputs(
        recent=totals("1000", "800"),
        previous=totals("1000", "800"),
        customer_invoices=5,
        supplier_invoices=5,
        receivables=Balance(D("500"), D("0")),
        payables=Balance(D("100"), D("0")),
        receivables_before=Balance(D("500"), D("0")),
        payables_before=Balance(D("100"), D("0")),
        collectable=D("500"),
        delay=Delay(D("0"), D("0"), None),
        delay_before=Delay(D("0"), D("0"), None),
        top_customer="Asha Stores",
        top_customer_share=D("20"),
        forecast=Forecast(D("900"), D("700"), "MODERATE"),
    )
    return replace(data, **changes)


class StressEngineTests(SimpleTestCase):
    def severity(self, key, **changes):
        return assess_stress(healthy_inputs(**changes)).by_key[key].severity

    def test_severity_limits_are_inclusive(self):
        limits = (D("5"), D("10"), D("20"), D("40"))
        for value, expected in (
            ("-3", "HEALTHY"),
            ("4.9", "HEALTHY"),
            ("5", "LOW"),
            ("10", "MODERATE"),
            ("20", "HIGH"),
            ("39.9", "HIGH"),
            ("40", "CRITICAL"),
        ):
            self.assertEqual(severity_for(D(value), limits), expected, value)

    def test_healthy_business(self):
        result = assess_stress(healthy_inputs())
        self.assertEqual((result.score, result.category), (D("0.0"), "HEALTHY"))
        self.assertEqual(result.count("HEALTHY"), 9)
        self.assertEqual(result.by_key["CASH_RESERVES"].status, "UNAVAILABLE")
        self.assertEqual(result.coverage, D("0.92"))

    def test_revenue_decline_and_expense_growth(self):
        cases = (("960", "HEALTHY"), ("950", "LOW"), ("800", "HIGH"), ("600", "CRITICAL"))
        for revenue, expected in cases:
            self.assertEqual(
                self.severity("REVENUE_DECLINE", recent=totals(revenue, "500")), expected
            )
        # costs up 25% with flat revenue is a warning, with revenue up 25% it is not
        self.assertEqual(self.severity("EXPENSE_GROWTH", recent=totals("1000", "1000")), "HIGH")
        self.assertEqual(self.severity("EXPENSE_GROWTH", recent=totals("1250", "1000")), "HEALTHY")

    def test_cash_flow_and_forecast(self):
        self.assertEqual(self.severity("NEGATIVE_CASH_FLOW", recent=totals("700", "1000")), "HIGH")
        for confidence, expected in (("MODERATE", "CRITICAL"), ("LOW", "HIGH")):
            forecast = Forecast(D("100"), D("1000"), confidence)
            self.assertEqual(self.severity("FORECAST_SHORTFALL", forecast=forecast), expected)

    def test_growing_balances_are_one_level_worse(self):
        now = Balance(D("500"), D("300"))
        self.assertEqual(
            self.severity(
                "OVERDUE_RECEIVABLES", receivables=now, receivables_before=Balance(D("9"), D("290"))
            ),
            "MODERATE",
        )
        self.assertEqual(
            self.severity(
                "OVERDUE_RECEIVABLES", receivables=now, receivables_before=Balance(D("9"), D("240"))
            ),
            "HIGH",
        )
        # without the older balance there is no step and no invented figure
        item = assess_stress(healthy_inputs(receivables=now, receivables_before=None)).by_key[
            "OVERDUE_RECEIVABLES"
        ]
        self.assertEqual((item.severity, item.comparison), ("MODERATE", None))

        owed = Balance(D("1100"), D("0"))
        self.assertEqual(
            self.severity("PAYABLE_PRESSURE", payables=owed, payables_before=owed), "HIGH"
        )

    def test_other_indicators(self):
        delay = Delay(D("45"), D("0"), D("90"))
        self.assertEqual(self.severity("PAYMENT_DELAYS", delay=delay), "HIGH")
        self.assertEqual(
            self.severity("CUSTOMER_CONCENTRATION", top_customer_share=D("60")), "HIGH"
        )
        self.assertEqual(
            self.severity("WORKING_CAPITAL", payables=Balance(D("500"), D("0"))), "MODERATE"
        )

    def test_overall_score_worked_out_by_hand(self):
        # cash flow HIGH (75 x 18), forecast HIGH (75 x 10), revenue HIGH (75 x 12),
        # all others healthy, 92 of 100 weight assessed: 75 x 40 / 92 = 32.6
        result = assess_stress(
            healthy_inputs(
                recent=totals("750", "1000"),
                previous=totals("1000", "1000"),
                forecast=Forecast(D("700"), D("1000"), "MODERATE"),
            )
        )
        self.assertEqual((result.score, result.category), (D("32.6"), "MODERATE"))
        self.assertAlmostEqual(
            sum(i.contribution for i in result.indicators if i.contribution is not None),
            result.score,
            delta=D("0.2"),
        )

    def test_critical_warnings_cannot_be_averaged_away(self):
        one = assess_stress(healthy_inputs(top_customer_share=D("95")))
        self.assertEqual((one.score, one.category), (D("6.5"), "MODERATE"))
        self.assertTrue(one.raised_by_floor)
        three = assess_stress(
            healthy_inputs(
                top_customer_share=D("95"),
                delay=Delay(D("90"), None, D("90")),
                payables=Balance(D("9000"), D("0")),
                payables_before=Balance(D("9000"), D("0")),
                collectable=D("9000"),
            )
        )
        self.assertEqual(three.count("CRITICAL"), 3)
        self.assertEqual(three.category, "HIGH")

    def test_missing_data_is_not_a_warning(self):
        empty = assess_stress(RadarInputs())
        self.assertIsNone(empty.score)
        self.assertEqual(empty.category, "INSUFFICIENT_DATA")
        self.assertTrue(all(i.severity is None for i in empty.indicators))
        # only invoices known: 8 + 8 weight, below half of the total
        some = assess_stress(
            RadarInputs(
                customer_invoices=3, supplier_invoices=3, delay=Delay(D("90"), None, D("90"))
            )
        )
        self.assertIsNone(some.score)
        self.assertEqual(some.by_key["PAYMENT_DELAYS"].severity, "CRITICAL")


class RescueEngineTests(SimpleTestCase):
    def invoice(self, number, amount, days, party="a", **extra):
        return OpenInvoice(
            id=f"inv-{number}",
            number=str(number),
            party_id=party,
            party_name=f"Party {party}",
            due_date=AS_OF - timedelta(days=days),
            days_overdue=days,
            outstanding=D(amount),
            **extra,
        )

    def rescue(self, radar=None, **changes):
        radar = radar or healthy_inputs()
        return build_rescue(RescueInputs(AS_OF, radar, **changes), assess_stress(radar))

    def test_healthy_business_gets_no_generic_advice(self):
        self.assertEqual(self.rescue().recommendations, ())

    def test_timing_scores(self):
        self.assertEqual(timing_overdue(1)[0], D("50.3"))
        self.assertEqual(timing_overdue(90)[0], D("75.0"))
        self.assertEqual(timing_overdue(400)[0], D("100"))
        self.assertEqual(timing_due(0)[0], D("50"))
        self.assertEqual(timing_due(30)[0], D("20"))

    def test_priority_worked_out_by_hand(self):
        radar = healthy_inputs(recent=totals("1000", "2400"))
        item = self.rescue(radar, receivables=(self.invoice(1, "400", 90),)).recommendations
        found = next(r for r in item if r.code == "COLLECT_FROM_CUSTOMER")
        # timing 75, amount 400 of 800 a month = 50, cash pressure critical = 100
        # (75 x 45 + 50 x 35 + 100 x 20) / 100 = 71.25
        self.assertEqual((found.priority_score, found.priority), (D("71.3"), "HIGH"))
        # poor data quality lowers the confidence from high to medium: 71.25 x 0.9
        lower = prioritise(replace(found, confidence="HIGH"), D("800"), D("100"), D("60"))
        self.assertEqual((lower.confidence, lower.priority_score), ("MEDIUM", D("64.1")))

    def test_missing_factors_are_left_out_of_the_average(self):
        found = self.rescue(RadarInputs(), receivables=(self.invoice(1, "400", 90),))
        item = found.recommendations[0]
        self.assertEqual([f.key for f in item.factors], ["timing"])
        self.assertEqual(item.priority_score, D("75.0"))

    def test_every_overdue_invoice_is_used_exactly_once(self):
        invoices = tuple(
            self.invoice(n, 100 + n, 10 + n, party=f"p{n % 9}", disputed=n == 5) for n in range(40)
        ) + (self.invoice("x", "999", 5, party="unassigned"), self.invoice("y", "50", -5))
        found = [
            r
            for r in self.rescue(receivables=invoices).recommendations
            if r.category == "COLLECTIONS"
        ]
        self.assertEqual(
            sum(r.amount for r in found if r.amount),
            sum(i.outstanding for i in invoices if i.days_overdue > 0),
        )
        self.assertEqual(sum(1 for r in found if r.code == "COLLECT_FROM_CUSTOMER"), 5)
        self.assertFalse(any("Unassigned" in r.title for r in found))
        disputed = next(r for r in found if r.code == "RESOLVE_DISPUTES")
        self.assertEqual(disputed.amount, D("105"))
        self.assertTrue(all(len(r.related) <= config.MAX_RELATED + 1 for r in found))

    def test_supplier_advice_depends_on_the_money_available(self):
        bills = (self.invoice(1, "100", 10), self.invoice(2, "50", -10))
        enough = self.rescue(payables=bills)
        self.assertEqual([r.code for r in enough.recommendations], ["PAY_SUPPLIER"])

        short = self.rescue(healthy_inputs(recent=totals("300", "300")), payables=bills)
        codes = {r.code for r in short.recommendations}
        self.assertLessEqual({"AGREE_SUPPLIER_SCHEDULE", "PLAN_UPCOMING_PAYMENTS"}, codes)
        self.assertEqual(short.obligations.share_of_inflow, D("150.0"))
        risk = next(r for r in short.risks if r.code == "UPCOMING_CASH_SHORTAGE")
        self.assertEqual((risk.status, risk.severity), ("DETECTED", "CRITICAL"))

    def test_obligations_keep_overdue_and_upcoming_apart(self):
        bills = (self.invoice(1, "100", 10), self.invoice(2, "50", -30), self.invoice(3, "70", -31))
        found = measure_obligations(RescueInputs(AS_OF, RadarInputs(), payables=bills))
        self.assertEqual((found.overdue_bills, found.bills_due_soon), (D("100"), D("50")))
        self.assertIsNone(found.severity)

    def test_every_recommendation_has_evidence(self):
        radar = healthy_inputs(recent=totals("300", "900"), delay=Delay(D("40"), None, D("40")))
        found = self.rescue(
            radar,
            receivables=(self.invoice(1, "400", 90),),
            payables=(self.invoice(2, "90", 5), self.invoice(3, "60", -4)),
        )
        self.assertGreaterEqual(len(found.recommendations), 5)
        for item in found.recommendations:
            for text in (item.title, item.description, item.reason, item.impact, item.action):
                self.assertTrue(text)
            self.assertTrue(item.evidence, item.id)
            self.assertIn(item.priority, config.PRIORITIES)


class RescueApiTests(APITestCase):
    def setUp(self):
        self.owner = self._user("rs.owner@msme360.example")
        self.business = self._business("RS-001", self.owner)
        self.client.force_authenticate(user=self.owner)

    def _user(self, email):
        return User.objects.create_user(
            email=email, password="Test-pass-123!", first_name="Test", role=UserRole.MSME_OWNER
        )

    def _business(self, code, owner):
        business = Business.objects.create(
            business_name=f"Business {code}", business_code=code, created_by=owner
        )
        BusinessMembership.objects.create(business=business, user=owner, role=MembershipRole.OWNER)
        return business

    def _tx(self, day, amount, kind=TransactionType.SALES, category="GENERAL", **extra):
        return FinancialTransaction.objects.create(
            business=self.business,
            transaction_date=day,
            transaction_type=kind,
            category=category,
            amount=D(amount),
            direction=(
                TransactionDirection.CREDIT if kind in CREDITS else TransactionDirection.DEBIT
            ),
            reconciliation_status=ReconciliationStatus.RECONCILED,
            **extra,
        )

    def _history(self, sales, costs, last=11):
        """One sale and one cost a month, the last value belongs to November 2026."""
        first = last - len(sales) + 1
        for offset, (sale, cost) in enumerate(zip(sales, costs, strict=True)):
            day = date(2026, first + offset, 5)
            self._tx(day, sale)
            self._tx(day, cost, TransactionType.EXPENSE, "RENT")

    def _invoice(self, number, amount, due, *, party=None, supplier=False, paid="0", **extra):
        total = D(amount)
        return Invoice.objects.create(
            business=self.business,
            invoice_number=number,
            invoice_type=(
                InvoiceType.SUPPLIER_INVOICE if supplier else InvoiceType.CUSTOMER_INVOICE
            ),
            customer=None if supplier else party,
            supplier=party if supplier else None,
            issue_date=extra.pop("issued", due - timedelta(days=30)),
            due_date=due,
            total_amount=total,
            amount_paid=D(paid),
            outstanding_amount=total - D(paid),
            payment_status=extra.pop("status", InvoicePaymentStatus.UNPAID),
        )

    def _get(self, path, expected=200, business=None, **params):
        target = business or self.business
        response = self.client.get(
            f"/api/v1/businesses/{target.id}/{path}/", {"reference_date": REFERENCE, **params}
        )
        self.assertEqual(response.status_code, expected, response.content)
        return response.json().get("data")

    def _indicator(self, key):
        return self._get(f"stress-radar/indicators/{key}")

    def test_empty_business(self):
        stress = self._get("stress-radar")
        self.assertEqual(stress["status"], "INSUFFICIENT_DATA")
        self.assertIsNone(stress["overall_score"])
        self.assertFalse(stress["has_records"])
        self.assertEqual(stress["counts"]["not_assessed"], 10)
        self.assertEqual(stress["priority_actions"], [])

        rescue = self._get("cashflow-rescue")
        self.assertEqual(rescue["recommendations"], [])
        self.assertEqual(rescue["counts"]["total"], 0)
        self.assertEqual(rescue["liquidity"]["status"], "INSUFFICIENT_DATA")
        self.assertIsNone(rescue["available_cash"]["amount"])
        self.assertTrue(all(r["severity"] is None for r in rescue["risks"]))

    def test_revenue_decline_and_expense_growth(self):
        self._history(["1000"] * 3 + ["700"] * 3, ["500"] * 3 + ["650"] * 3)
        revenue = self._indicator("REVENUE_DECLINE")
        self.assertEqual((revenue["value"], revenue["severity"]), (-30.0, "HIGH"))
        self.assertEqual(revenue["comparison"]["current"], "2100.00")
        self.assertEqual(revenue["comparison"]["previous"], "3000.00")
        self.assertEqual(len(revenue["detection_rule"]["thresholds"]), 4)
        expenses = self._indicator("EXPENSE_GROWTH")
        self.assertEqual((expenses["value"], expenses["severity"]), (30.0, "HIGH"))

        item = next(
            r
            for r in self._get("cashflow-rescue/recommendations", category="COSTS")
            if r["code"] == "REVIEW_EXPENSE"
        )
        self.assertEqual(item["amount"], "150.00")
        self.assertEqual(item["related"][0]["id"], "RENT")

    def test_salaries_and_owner_draws_are_not_suggested_as_cuts(self):
        self._history(["1000"] * 6, ["500"] * 6)
        self._tx(date(2026, 11, 6), "900", TransactionType.PAYROLL, "SALARIES")
        self._tx(date(2026, 11, 6), "900", TransactionType.OWNER_DRAW, "OWNER_DRAW")
        items = self._get("cashflow-rescue/recommendations")
        self.assertNotIn("REVIEW_EXPENSE", {r["code"] for r in items})

    def test_missing_month_gives_no_trend(self):
        self._history(["1000"] * 6, ["500"] * 6)
        FinancialTransaction.objects.filter(transaction_date__month=8).delete()
        self.assertEqual(self._indicator("REVENUE_DECLINE")["status"], "INSUFFICIENT_DATA")
        # the last 3 months are still complete
        self.assertEqual(self._indicator("NEGATIVE_CASH_FLOW")["severity"], "HEALTHY")

    def test_negative_forecast_and_upcoming_shortage(self):
        self._history(["300"] * 6, ["1000"] * 6)
        supplier = Supplier.objects.create(business=self.business, name="Steel Traders")
        self._invoice("S-1", "500", date(2026, 12, 25), party=supplier, supplier=True)
        LoanLiability.objects.create(
            business=self.business,
            lender_name="Town Bank",
            outstanding_amount=D("5000"),
            emi_amount=D("200"),
            next_payment_date=date(2027, 1, 5),
            loan_status=LoanStatus.ACTIVE,
        )
        rescue = self._get("cashflow-rescue")
        risks = {r["code"]: r for r in rescue["risks"]}
        self.assertEqual(risks["NEGATIVE_PROJECTED_CASH_FLOW"]["severity"], "CRITICAL")
        self.assertEqual(risks["UPCOMING_CASH_SHORTAGE"]["severity"], "CRITICAL")
        self.assertEqual(risks["LOW_CASH_BALANCE"]["status"], "UNAVAILABLE")
        upcoming = rescue["upcoming_payments"]
        self.assertEqual((upcoming["bills_due"], upcoming["overdue_bills"]), ("500.00", "0.00"))
        self.assertEqual(upcoming["loan_instalments_due"], "200.00")
        self.assertEqual(upcoming["percent_of_monthly_inflow"], 233.3)
        plan = next(r for r in rescue["recommendations"] if r["id"] == "upcoming-payments")
        self.assertEqual((plan["amount"], plan["due_date"]), ("700.00", "2026-12-25"))
        self.assertEqual(rescue["liquidity"]["status"], "CRITICAL")

    def test_old_ledger_has_no_forecast(self):
        self._history(["1000"] * 4, ["500"] * 4, last=6)
        item = self._indicator("FORECAST_SHORTFALL")
        self.assertEqual(item["status"], "INSUFFICIENT_DATA")
        self.assertIn("too old", item["explanation"])
        # and later records are not used for an earlier date
        early = self._get("stress-radar/indicators/FORECAST_SHORTFALL", reference_date="2026-04-10")
        self.assertIn("later records", early["explanation"])

    def test_late_customers_are_found_even_if_paid_invoices_were_early(self):
        self._history(["1000"] * 6, ["500"] * 6)
        early = Customer.objects.create(business=self.business, name="Early Payer")
        late = Customer.objects.create(business=self.business, name="Late Payer")
        paid = self._invoice(
            "C-1", "1000", date(2026, 11, 30), party=early, paid="1000",
            status=InvoicePaymentStatus.PAID,
        )
        InvoicePayment.objects.create(
            business=self.business, invoice=paid, payment_date=date(2026, 11, 10), amount=D("1000")
        )
        self._invoice("C-2", "3000", AS_OF - timedelta(days=40), party=late)
        item = self._indicator("PAYMENT_DELAYS")
        # 3000 at 40 days late and 1000 at 0 days
        self.assertEqual((item["value"], item["severity"]), (30.0, "HIGH"))
        rows = self._get("cashflow-rescue/recommendations", category="collections")
        first = next(r for r in rows if r["code"] == "COLLECT_FROM_CUSTOMER")
        self.assertEqual(first["amount"], "3000.00")
        self.assertEqual(first["related"][0]["label"], "Late Payer")
        self.assertEqual(first["related"][1]["label"], "C-2")

    def test_earlier_balance_uses_payment_records(self):
        self._history(["1000"] * 6, ["500"] * 6)
        customer = Customer.objects.create(business=self.business, name="Asha Stores")
        invoice = self._invoice(
            "C-1", "900", date(2026, 8, 1), party=customer, paid="600",
            status=InvoicePaymentStatus.PARTIALLY_PAID,
        )
        payment = InvoicePayment.objects.create(
            business=self.business, invoice=invoice, payment_date=date(2026, 11, 1), amount=D("600")
        )
        compared = self._indicator("OVERDUE_RECEIVABLES")["comparison"]
        self.assertEqual((compared["current"], compared["previous"]), ("300.00", "900.00"))
        # a paid amount without a payment record makes the past unknown
        payment.delete()
        self.assertIsNone(self._indicator("OVERDUE_RECEIVABLES")["comparison"])

    def test_overdue_totals_match_the_receivables_page_with_many_parties(self):
        self._history(["1000"] * 6, ["500"] * 6)
        for n in range(14):
            customer = Customer.objects.create(business=self.business, name=f"Customer {n}")
            supplier = Supplier.objects.create(business=self.business, name=f"Supplier {n}")
            due = AS_OF - timedelta(days=3 * n)
            self._invoice(f"C-{n}", 100 + n, due, party=customer)
            self._invoice(f"S-{n}", 50 + n, due, party=supplier, supplier=True)
        self._invoice("C-X", "77", date(2026, 11, 1), status=InvoicePaymentStatus.CANCELLED)
        self._invoice("C-D", "88", date(2026, 11, 1), status=InvoicePaymentStatus.DISPUTED)
        rescue = self._get("cashflow-rescue")
        expected = get_receivables_summary(self.business, AS_OF)["overdue_amount"]
        self.assertEqual(rescue["overdue_receivables"]["amount"], expected)
        self.assertEqual(rescue["overdue_receivables"]["invoice_count"], 14)
        collected = [
            r
            for r in rescue["recommendations"]
            if r["category"] == "COLLECTIONS" and r["amount"] is not None
        ]
        self.assertEqual(sum(D(r["amount"]) for r in collected), D(expected))
        self.assertEqual(
            rescue["upcoming_payments"]["overdue_bills"],
            get_payables_summary(self.business, AS_OF)["overdue_amount"],
        )

    def test_overdue_loan_and_slow_stock(self):
        self._history(["1000"] * 6, ["900"] * 6)
        LoanLiability.objects.create(
            business=self.business, lender_name="Town Bank", loan_status=LoanStatus.OVERDUE
        )
        items = {}
        for name in ("Slow", "Fast"):
            items[name] = InventoryItem.objects.create(
                business=self.business,
                name=name,
                sku=name,
                current_stock_quantity=D("10"),
                unit_cost=D("30"),
            )
            self._move(items[name], InventoryMovementType.PURCHASE, 200)
        self._move(items["Slow"], InventoryMovementType.SALE, 120)
        # no sale at all in 90 days may mean that stock is not tracked
        rows = self._get("cashflow-rescue/recommendations", category="INVENTORY")
        self.assertEqual(rows, [])
        self._move(items["Fast"], InventoryMovementType.SALE, 5)
        rows = self._get("cashflow-rescue/recommendations", category="INVENTORY")
        self.assertEqual(rows[0]["amount"], "300.00")
        self.assertEqual([r["label"] for r in rows[0]["related"]], ["Slow"])

        payments = self._get("cashflow-rescue/recommendations", category="PAYMENTS")
        self.assertEqual([r["code"] for r in payments], ["TALK_TO_LENDER"])
        self.assertIsNone(payments[0]["amount"])

    def _move(self, item, kind, days_ago):
        moment = datetime(2026, 12, 15, 6, tzinfo=UTC) - timedelta(days=days_ago)
        InventoryMovement.objects.create(
            business=self.business,
            item=item,
            movement_type=kind,
            quantity_delta=D("1"),
            quantity_after=D("10"),
            occurred_at=moment,
        )

    def test_filters_details_and_bad_requests(self):
        self._history(["300"] * 6, ["1000"] * 6)
        customer = Customer.objects.create(business=self.business, name="Asha Stores")
        self._invoice("C-1", "2000", date(2026, 7, 1), party=customer)
        rows = self._get("cashflow-rescue/recommendations")
        scores = [r["priority_score"] for r in rows]
        self.assertEqual(scores, sorted(scores, reverse=True))
        for priority in config.PRIORITIES:
            found = self._get("cashflow-rescue/recommendations", priority=priority.lower())
            self.assertEqual(found, [r for r in rows if r["priority"] == priority])
        detail = self._get(f"cashflow-rescue/recommendations/collect-{customer.id}")
        self.assertEqual(detail, next(r for r in rows if r["id"] == detail["id"]))
        self._get(f"cashflow-rescue/recommendations/collect-{uuid.uuid4()}", 404)

        serious = self._get("stress-radar/indicators", severity="CRITICAL")
        self.assertTrue(serious)
        self.assertEqual({i["severity"] for i in serious}, {"CRITICAL"})
        self._get("stress-radar/indicators/NOPE", 404)
        self._get("cashflow-rescue/recommendations", 400, priority="urgent")
        self._get("cashflow-rescue/recommendations", 400, category="x")
        self._get("stress-radar/indicators", 400, severity="x")
        for path in ("cashflow-rescue", "stress-radar"):
            self._get(path, 400, reference_date="15-12-2026")
            self._get(path, 400, reference_date="2999-01-01")

    def test_access_and_business_isolation(self):
        self._history(["300"] * 6, ["1000"] * 6)
        customer = Customer.objects.create(business=self.business, name="Asha Stores")
        self._invoice("C-1", "2000", date(2026, 7, 1), party=customer)
        other = self._business("RS-002", self.owner)
        self.assertEqual(self._get("cashflow-rescue", business=other)["recommendations"], [])
        self._get(f"cashflow-rescue/recommendations/collect-{customer.id}", 404, business=other)
        self.assertIsNone(self._get("stress-radar", business=other)["overall_score"])

        paths = (
            "cashflow-rescue",
            "cashflow-rescue/recommendations",
            f"cashflow-rescue/recommendations/collect-{customer.id}",
            "stress-radar",
            "stress-radar/indicators",
            "stress-radar/indicators/REVENUE_DECLINE",
        )
        self.client.force_authenticate(user=self._user("rs.outsider@msme360.example"))
        for path in paths:
            self._get(path, 404)
        # access is checked before the filter, so an outsider learns nothing from it
        self._get("cashflow-rescue/recommendations", 404, priority="x")
        self.client.force_authenticate(user=None)
        for path in paths:
            self._get(path, 401)

    def test_query_count_does_not_grow_with_records(self):
        self._history(["1000"] * 6, ["900"] * 6)

        def count_queries():
            from django.db import connection
            from django.test.utils import CaptureQueriesContext

            with CaptureQueriesContext(connection) as queries:
                self._get("cashflow-rescue")
            return len(queries)

        customer = Customer.objects.create(business=self.business, name="First")
        self._invoice("A", "100", date(2026, 11, 1), party=customer)
        before = count_queries()
        for n in range(30):
            customer = Customer.objects.create(business=self.business, name=f"Customer {n}")
            self._invoice(f"C-{n}", "100", date(2026, 11, 1), party=customer)
        self.assertEqual(count_queries(), before)


class DemoBusinessTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command(
            "seed_demo_data", "--seed", "42", "--reference-date", "2026-12-22", stdout=StringIO()
        )

    def test_stressed_business_scores_worst_and_other_scores_do_not_move(self):
        from apps.financial_data.rescue_services import get_cashflow_rescue
        from apps.financial_data.stress_services import get_business_stress

        day = date(2026, 12, 22)
        scores = {}
        for business in Business.objects.filter(business_code__startswith="DEMO-"):
            health = get_financial_health(business, day)
            passport = get_credit_passport(business, day)
            stress = get_business_stress(business, day)
            rescue = get_cashflow_rescue(business, day)
            self.assertEqual(stress, get_business_stress(business, day))
            self.assertEqual(health, get_financial_health(business, day))
            self.assertEqual(passport, get_credit_passport(business, day))
            self.assertEqual(stress["financial_health"]["score"], health["overall_score"])
            self.assertEqual(
                rescue["overdue_receivables"]["amount"],
                get_receivables_summary(business, day)["overdue_amount"],
            )
            scores[business.business_code] = stress["overall_score"]
        self.assertEqual(len(scores), 5)
        self.assertEqual(max(scores, key=scores.get), "DEMO-STR-001")
