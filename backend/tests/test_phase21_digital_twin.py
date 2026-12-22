"""Tests for the business digital twin and the growth advisor (Phase 21)."""

from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal as D
from io import StringIO

from django.core import serializers
from django.core.management import call_command
from django.db import connection
from django.test import SimpleTestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from apps.accounts.models import User, UserRole
from apps.businesses.models import Business
from apps.financial_data.analytics_services import forecast_cashflow
from apps.financial_data.growth_services import get_growth_advice
from apps.financial_data.health_services import get_financial_health
from apps.financial_data.models import (
    FinancialTransaction,
    InventoryItem,
    InventoryMovement,
    InventoryMovementType,
    LoanLiability,
    LoanStatus,
    ReconciliationStatus,
    RepaymentFrequency,
    TransactionDirection,
    TransactionType,
)
from apps.financial_data.passport_services import get_credit_passport
from apps.financial_data.stress_services import build_picture, get_business_stress
from apps.financial_data.twin_services import get_twin_baseline, growth_inputs, simulate
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePayment,
    InvoicePaymentStatus,
    InvoiceType,
)
from apps.memberships.models import BusinessMembership, MembershipRole
from domain.engines import digital_twin as twin
from domain.engines import growth_advisor as growth
from domain.engines.digital_twin import NewLoan, Scenario, TwinMonth

REFERENCE = "2026-12-15"
AS_OF = date(2026, 12, 15)
CREDITS = {TransactionType.SALES, TransactionType.LOAN_DISBURSEMENT}


def month(period="2027-01", revenue="1000", materials="200", other="300", debt="100", **extra):
    costs = {**dict.fromkeys(twin.COST_LINES, D("0")), "materials": D(materials), "other": D(other)}
    return TwinMonth(
        period=period,
        revenue=D(revenue),
        receipts=D(revenue),
        costs=costs,
        loan_repayments=D(debt),
        **extra,
    )


def run(scenario, months=3, share="1", **changes):
    rows = [month(f"2027-0{n + 1}", **changes) for n in range(months)]
    plan = twin.plan_loan(scenario.loan) if scenario.loan else None
    baseline = twin.Baseline(twin.Projection(tuple(rows)), "MODERATE", D(share), D("500"), None)
    return baseline, twin.apply_scenario(rows, scenario, D(share), plan), plan


class LoanTests(SimpleTestCase):
    def test_emi_matches_published_figures(self):
        # checked against the standard EMI formula worked out separately
        for amount, rate, months, emi in (
            ("500000", "12", 24, "23536.74"),
            ("100000", "10", 12, "8791.59"),
            ("1000000", "9", 60, "20758.36"),
        ):
            plan = twin.plan_loan(NewLoan(D(amount), D(rate), months))
            self.assertEqual(plan.emi, D(emi))

    def test_schedule_pays_the_loan_back_exactly(self):
        for rate, months in (("12", 24), ("0", 7), ("60", 120), ("0.01", 1)):
            plan = twin.plan_loan(NewLoan(D("100000"), D(rate), months))
            self.assertEqual(len(plan.instalments), months)
            self.assertEqual(sum(i.principal for i in plan.instalments), D("100000"))
            self.assertEqual(sum(i.payment for i in plan.instalments), plan.total_repayment)
            self.assertEqual(plan.total_repayment - plan.loan.amount, plan.total_interest)
            self.assertEqual(plan.instalments[-1].balance, D("0"))

    def test_zero_interest(self):
        plan = twin.plan_loan(NewLoan(D("1000"), D("0"), 3))
        self.assertEqual((plan.emi, plan.total_interest), (D("333.33"), D("0")))
        self.assertEqual(plan.total_repayment, D("1000"))
        self.assertEqual(plan.instalments[-1].payment, D("333.34"))

    def test_loan_in_the_projection(self):
        baseline, result, plan = run(Scenario(loan=NewLoan(D("1000"), D("0"), 2)), months=4)
        self.assertEqual([m.loan_received for m in result.months], [D("1000"), 0, 0, 0])
        # the instalments stop when the loan is repaid
        self.assertEqual([m.new_repayment for m in result.months], [0, D("500"), D("500"), 0])
        self.assertEqual(result.total("net"), baseline.projection.total("net"))
        self.assertEqual(result.total("revenue"), baseline.projection.total("revenue"))
        self.assertEqual(result.total("profit"), baseline.projection.total("profit"))
        self.assertEqual(result.total("net_without_loan_money"), D("600"))
        # borrowed cash is not shown as an improvement
        rows = {r.key: r.effect for r in twin.compare(baseline, result)}
        self.assertEqual((rows["cash_inflow"], rows["net_cash_flow"]), ("NEUTRAL", "NEUTRAL"))
        self.assertEqual(rows["net_cash_flow_without_loan"], "WORSE")


class ScenarioTests(SimpleTestCase):
    def test_revenue_change_moves_only_material_costs(self):
        for change, revenue, materials in ((20, "1200", "240"), (-30, "700", "140")):
            _, result, _ = run(Scenario(revenue_percent=D(change)))
            first = result.months[0]
            self.assertEqual((first.revenue, first.receipts), (D(revenue), D(revenue)))
            self.assertEqual(first.costs["materials"], D(materials))
            self.assertEqual((first.costs["other"], first.debt), (D("300"), D("100")))

    def test_cost_line_replaces_the_general_change(self):
        _, result, _ = run(Scenario(expense_percent=D(10), line_percents={"materials": D(50)}))
        first = result.months[0]
        self.assertEqual((first.costs["materials"], first.costs["other"]), (D("300"), D("330")))
        # an explicit zero keeps the line where it is
        _, result, _ = run(Scenario(expense_percent=D(10), line_percents={"materials": D(0)}))
        self.assertEqual(result.months[0].costs["materials"], D("200"))
        self.assertEqual(result.months[0].debt, D("100"))

    def test_payment_delay_moves_money_without_losing_it(self):
        cases = (
            (15, ["500", "1000", "1000"], "500"),
            (30, ["0", "1000", "1000"], "1000"),
            (45, ["0", "500", "1000"], "1500"),
            (180, ["0", "0", "0"], "3000"),
        )
        for days, expected, deferred in cases:
            _, result, _ = run(Scenario(delay_days=days))
            self.assertEqual([m.receipts for m in result.months], [D(v) for v in expected])
            self.assertEqual(result.deferred, D(deferred))
            self.assertEqual(result.total("receipts") + result.deferred, D("3000"))
            self.assertEqual((result.total("revenue"), result.total("profit")), (3000, 1500))
        # only the part paid against invoices can be late
        _, result, _ = run(Scenario(delay_days=30), share="0.4")
        self.assertEqual([m.receipts for m in result.months], [600, 1000, 1000])
        _, result, _ = run(Scenario(delay_days=30), share="0")
        self.assertEqual(result.deferred, D("0"))

    def test_combined_changes_are_applied_once(self):
        scenario = Scenario(D("-10"), D("8"), {}, 15, NewLoan(D("500000"), D("12"), 24))
        baseline, result, plan = run(scenario)
        second = result.months[1]
        self.assertEqual(second.revenue, D("900"))
        # 200 x 0.9 x 1.08 and 300 x 1.08
        self.assertEqual((second.costs["materials"], second.costs["other"]), (D("194.4"), D("324")))
        self.assertEqual(second.debt, D("100") + plan.emi)
        parts = twin.contributions(baseline, scenario, plan)
        self.assertEqual([p.key for p in parts], ["revenue", "expenses", "payment_delay", "loan"])
        self.assertEqual(
            sum(p.net_cash for p in parts),
            result.total("net") - baseline.projection.total("net"),
        )
        self.assertEqual(
            sum(p.profit for p in parts),
            result.total("profit") - baseline.projection.total("profit"),
        )

    def test_comparison(self):
        baseline, result, _ = run(Scenario(revenue_percent=D("10"), delay_days=30))
        rows = {r.key: r for r in twin.compare(baseline, result)}
        revenue = rows["revenue"]
        self.assertEqual((revenue.difference, revenue.percent), (D("300"), D("10.0")))
        self.assertEqual((revenue.direction, revenue.effect), ("UP", "BETTER"))
        self.assertEqual((rows["expenses"].direction, rows["expenses"].effect), ("UP", "WORSE"))
        self.assertEqual(rows["receivables"].scenario, D("500") + D("1100"))
        # no supplier bills are recorded, so there is no figure at all
        self.assertIsNone(rows["payables"].difference)
        self.assertIsNone(rows["payables"].direction)

        # no percentage of a loss
        baseline, result, _ = run(Scenario(revenue_percent=D("10")), revenue="100")
        row = next(r for r in twin.compare(baseline, result) if r.key == "operating_profit")
        self.assertIsNone(row.percent)
        self.assertEqual(row.effect, "WORSE" if row.difference < 0 else "BETTER")

    def test_warnings_only_name_what_gets_worse(self):
        baseline, result, plan = run(Scenario())
        self.assertEqual(twin.find_warnings(baseline, result, plan), ())
        baseline, result, plan = run(Scenario(revenue_percent=D("-70")))
        codes = {w.code for w in twin.find_warnings(baseline, result, plan)}
        self.assertEqual(codes, {"OPERATING_LOSS", "MORE_NEGATIVE_MONTHS", "LARGER_CASH_GAP"})
        # a loan must not hide that the business loses money
        loan = Scenario(revenue_percent=D("-70"), loan=NewLoan(D("9000"), D("12"), 24))
        baseline, result, plan = run(loan)
        codes = {w.code for w in twin.find_warnings(baseline, result, plan)}
        self.assertIn("LOAN_COVERS_GAP", codes)
        self.assertIn("DEBT_PRESSURE", codes)

    def test_cost_split_adds_up_to_the_forecast(self):
        history = [dict.fromkeys(("materials", "salaries", "other", "non_operating"), D("1"))]
        costs, debt, rest = twin.split_costs(D("1000.01"), D("100"), history)
        self.assertEqual(sum(costs.values()) + debt + rest, D("1000.01"))
        self.assertEqual(costs["utilities"], D("0"))
        # repayments larger than the forecast are cut to it
        costs, debt, rest = twin.split_costs(D("50"), D("100"), history)
        self.assertEqual((sum(costs.values()), debt, rest), (0, D("50"), 0))


class TwinApiTests(APITestCase):
    def setUp(self):
        self.owner = self._user("dt.owner@msme360.example")
        self.business = self._business("DT-001", self.owner)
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

    def _history(self, months=6, sales="10000", last=11):
        """The same sale and costs every month, the last month is November 2026."""
        for number in range(last - months + 1, last + 1):
            day = date(2026, number, 5)
            self._tx(day, sales)
            self._tx(day, "2000", TransactionType.PURCHASE, "RAW_MATERIAL")
            self._tx(day, "3000", TransactionType.PAYROLL, "SALARIES")
            self._tx(day, "500", TransactionType.EXPENSE, "UTILITIES")
            self._tx(day, "300", TransactionType.EXPENSE, "FREIGHT_AND_LOGISTICS")
            self._tx(day, "1200", TransactionType.EXPENSE, "RENT")

    def _paid_invoices(self, months=6, last=11, amount="10000"):
        customer = Customer.objects.create(business=self.business, name="Asha Stores")
        for number in range(last - months + 1, last + 1):
            day = date(2026, number, 5)
            invoice = Invoice.objects.create(
                business=self.business,
                invoice_number=f"C-{number}",
                invoice_type=InvoiceType.CUSTOMER_INVOICE,
                customer=customer,
                issue_date=day - timedelta(days=30),
                due_date=day,
                total_amount=D(amount),
                amount_paid=D(amount),
                outstanding_amount=D("0"),
                payment_status=InvoicePaymentStatus.PAID,
            )
            InvoicePayment.objects.create(
                business=self.business, invoice=invoice, payment_date=day, amount=D(amount)
            )
        return customer

    def _loan(self, status=LoanStatus.ACTIVE):
        LoanLiability.objects.create(
            business=self.business,
            lender_name="Town Bank",
            outstanding_amount=D("5000"),
            emi_amount=D("400"),
            repayment_frequency=RepaymentFrequency.MONTHLY,
            loan_status=status,
        )

    def _url(self, path, business=None):
        target = business or self.business
        return f"/api/v1/businesses/{target.id}/{path}/?reference_date={REFERENCE}"

    def _get(self, path, expected=200, business=None, **params):
        response = self.client.get(self._url(path, business) + "".join(
            f"&{k}={v}" for k, v in params.items()
        ))
        self.assertEqual(response.status_code, expected, response.content)
        return response.json().get("data")

    def _simulate(self, expected=200, business=None, **body):
        response = self.client.post(
            self._url("digital-twin/simulate", business), body, format="json"
        )
        self.assertEqual(response.status_code, expected, response.content)
        return response.json().get("data") if expected == 200 else response.json()

    def _rows(self, **body):
        return {row["key"]: row for row in self._simulate(**body)["comparison"]}

    def test_empty_business(self):
        data = self._get("digital-twin/baseline")
        self.assertEqual((data["status"], data["has_records"]), ("INSUFFICIENT_DATA", False))
        self.assertIsNone(data["projection"])
        self.assertIsNone(data["recent_monthly_average"]["revenue"])
        self.assertIsNone(data["balances"]["receivables"])
        self.assertFalse(any(o["available"] for o in data["horizon_options"]))
        self.assertTrue(data["reason"])

        result = self._simulate(
            revenue_change_percent=10,
            new_loan={"amount": 500000, "annual_interest_rate": 12, "tenure_months": 24},
        )
        self.assertEqual((result["comparison"], result["projection"]), ([], None))
        self.assertIsNone(result["score_impact"]["financial_health"]["scenario"]["score"])
        self.assertIsNone(result["score_impact"]["business_stress"]["scenario"]["score"])
        # the instalment needs no records
        self.assertEqual(result["loan"]["emi"], "23536.74")
        self.assertIsNone(result["loan"]["debt_pressure"])

        advice = self._get("growth-advisor")
        self.assertEqual((advice["opportunities"], advice["warnings"]), ([], []))

    def test_baseline_is_the_existing_forecast(self):
        self._history()
        self._loan()
        data = self._get("digital-twin/baseline", horizon=3)
        forecast = forecast_cashflow(self.business, horizon="90d", reference_date=AS_OF)["forecast"]
        months = data["projection"]["months"]
        self.assertEqual(
            [(m["period"], m["cash_inflow"], m["cash_outflow"]) for m in months],
            [(f["period"], f["projected_inflow"], f["projected_outflow"]) for f in forecast],
        )
        # the instalment is part of the forecast and not added on top of it
        self.assertEqual(months[0]["cash_outflow"], "7000.00")
        self.assertEqual(months[0]["loan_repayments"], "400.00")
        self.assertEqual(months[0]["expenses"], "6600.00")
        lines = {c["key"]: c["monthly_average"] for c in data["cost_lines"]}
        self.assertEqual(
            lines,
            {
                "materials": "2000.00",
                "salaries": "3000.00",
                "utilities": "500.00",
                "logistics": "300.00",
                "other": "1200.00",
            },
        )
        self.assertFalse(data["payment_delay_available"])
        options = {o["months"]: o["available"] for o in data["horizon_options"]}
        self.assertEqual(options, {3: True, 6: True, 12: False})
        year = self._get("digital-twin/baseline", horizon=12)
        self.assertEqual(year["status"], "INSUFFICIENT_DATA")

    def test_twelve_months_needs_a_year_and_has_lower_confidence(self):
        self._history(months=11)
        self._tx(date(2025, 12, 5), "10000")
        self._tx(date(2025, 12, 5), "7000", TransactionType.EXPENSE, "RENT")
        half = self._get("digital-twin/baseline", horizon=6)
        year = self._get("digital-twin/baseline", horizon=12)
        self.assertEqual(len(year["projection"]["months"]), 12)
        self.assertEqual((half["confidence"], year["confidence"]), ("HIGHER", "MODERATE"))

    def test_old_or_later_records_give_no_baseline(self):
        self._history(months=5, last=6)
        self.assertIn("too old", self._get("digital-twin/baseline")["reason"])
        response = self.client.get(
            f"/api/v1/businesses/{self.business.id}/digital-twin/baseline/"
            "?reference_date=2026-05-10"
        )
        self.assertIn("later records", response.json()["data"]["reason"])

    def test_revenue_and_expense_changes(self):
        self._history()
        up = self._rows(revenue_change_percent=20, horizon_months=3)
        self.assertEqual(up["revenue"]["baseline"], "30000.00")
        self.assertEqual(up["revenue"]["scenario"], "36000.00")
        # only the materials follow sales: 3 x 2000 x 20%
        self.assertEqual(up["expenses"]["difference"], "1200.00")
        self.assertEqual(up["operating_profit"]["difference"], "4800.00")
        self.assertEqual(up["revenue"]["difference_percent"], 20.0)
        down = self._rows(revenue_change_percent=-20, horizon_months=3)
        self.assertEqual(down["operating_profit"]["difference"], "-4800.00")

        costs = self._rows(expense_change_percent=10, horizon_months=3)
        self.assertEqual(costs["expenses"]["difference"], "2100.00")
        one = self._rows(
            expense_change_percent=10, material_cost_change_percent=50, horizon_months=3
        )
        self.assertEqual(one["expenses"]["difference"], "4500.00")
        salary = self._rows(salary_change_percent=10, horizon_months=3)
        self.assertEqual(salary["expenses"]["difference"], "900.00")

    def test_changes_without_data_are_reported(self):
        for number in range(6, 12):
            self._tx(date(2026, number, 5), "1000")
            self._tx(date(2026, number, 5), "500", TransactionType.EXPENSE, "RENT")
        data = self._simulate(logistics_change_percent=50, payment_delay_days=30)
        self.assertEqual(len(data["not_applied"]), 2)
        self.assertTrue(all(r["difference"] in ("0.00", None) for r in data["comparison"]))

    def test_payment_delay(self):
        self._history()
        self._paid_invoices()
        data = self._simulate(payment_delay_days=30, horizon_months=3)
        rows = {r["key"]: r for r in data["comparison"]}
        self.assertEqual(rows["revenue"]["difference"], "0.00")
        self.assertEqual(rows["operating_profit"]["difference"], "0.00")
        self.assertEqual(rows["cash_inflow"]["difference"], "-10000.00")
        self.assertEqual(rows["receivables"]["difference"], "10000.00")
        self.assertEqual(data["projection"]["scenario"]["received_after_period"], "10000.00")
        changed = {i["key"] for i in data["score_impact"]["business_stress"]["changed_indicators"]}
        self.assertIn("PAYMENT_DELAYS", changed)
        self.assertNotIn("REVENUE_DECLINE", changed)

    def test_no_change_gives_the_real_scores(self):
        self._history()
        self._paid_invoices()
        data = self._simulate()
        self.assertTrue(data["scenario"]["is_baseline"])
        self.assertTrue(all(r["difference"] in ("0.00", None) for r in data["comparison"]))
        self.assertEqual((data["contributions"], data["warnings"], data["advice"]), ([], [], []))
        impact = data["score_impact"]
        health = get_financial_health(self.business, AS_OF)["overall_score"]
        stress = get_business_stress(self.business, AS_OF)["overall_score"]
        self.assertEqual(impact["financial_health"]["baseline"]["score"], health)
        self.assertEqual(impact["financial_health"]["scenario"]["score"], health)
        self.assertEqual(impact["business_stress"]["baseline"]["score"], stress)
        self.assertEqual(impact["business_stress"]["scenario"]["score"], stress)

    def test_scores_move_the_right_way(self):
        self._history()
        self._paid_invoices()
        self._loan()

        def scores(**body):
            impact = self._simulate(**body)["score_impact"]
            return [impact[k]["difference"] for k in ("financial_health", "business_stress")]

        loan = {"amount": 60000, "annual_interest_rate": 12, "tenure_months": 12}
        for body in (
            {"revenue_change_percent": -40},
            {"expense_change_percent": 60},
            {"payment_delay_days": 60},
            {"new_loan": loan},
        ):
            health, stress = scores(**body)
            self.assertLess(health, 0, body)
            self.assertGreaterEqual(stress, 0, body)
        self.assertGreater(scores(revenue_change_percent=-40)[1], 0)
        # a better month never lowers health
        self.assertGreaterEqual(scores(revenue_change_percent=20)[0], 0)
        self.assertGreaterEqual(scores(expense_change_percent=-20)[0], 0)

        impact = self._simulate(revenue_change_percent=-40)["score_impact"]
        drivers = {d["key"]: d["effect"] for d in impact["financial_health"]["drivers"]}
        self.assertEqual(drivers["operating_margin"], "WORSE")
        new = {
            i["key"] for i in impact["business_stress"]["changed_indicators"] if i["new_warning"]
        }
        self.assertIn("REVENUE_DECLINE", new)

    def test_loan_money_does_not_improve_the_scores(self):
        self._history(sales="6000")
        self._paid_invoices(amount="6000")
        self._loan()
        loan = {"amount": 900000, "annual_interest_rate": 12, "tenure_months": 24}
        impact = self._simulate(new_loan=loan)["score_impact"]
        self.assertLessEqual(impact["financial_health"]["difference"], 0)
        self.assertGreaterEqual(impact["business_stress"]["difference"], 0)

    def test_first_loan_gives_no_score_difference(self):
        self._history()
        loan = {"amount": 1000, "annual_interest_rate": 0, "tenure_months": 120}
        impact = self._simulate(new_loan=loan)["score_impact"]["financial_health"]
        self.assertEqual((impact["status"], impact["difference"]), ("NOT_COMPARABLE", None))
        self.assertIn("cannot be compared", impact["note"])

    def test_repayments_without_a_loan_record_still_count(self):
        self._history()
        for number in range(6, 12):
            self._tx(date(2026, number, 8), "2500", TransactionType.LOAN_REPAYMENT, "LOAN")
        inputs = build_picture(self.business, AS_OF).health
        months = [month(m.period, debt=str(m.loan_repayments)) for m in inputs.months]
        plan = twin.plan_loan(NewLoan(D("1200"), D("0"), 12))
        changed = twin.simulate_health(inputs, months, Scenario(loan=plan.loan), D("0"), plan)
        self.assertEqual(twin.existing_debt(inputs), D("2500"))
        self.assertEqual(twin.existing_debt(changed), D("2600"))

    def test_overdue_loan_is_not_diluted_by_a_new_one(self):
        self._history()
        self._loan(LoanStatus.OVERDUE)
        loan = {"amount": 1000, "annual_interest_rate": 0, "tenure_months": 120}
        impact = self._simulate(new_loan=loan)["score_impact"]["financial_health"]
        self.assertLessEqual(impact["difference"], 0)

    def test_invalid_and_extreme_inputs(self):
        self._history()
        good = {"amount": 1000, "annual_interest_rate": 12, "tenure_months": 12}
        for body in (
            {"revenue_change_percent": -101},
            {"revenue_change_percent": 201},
            {"revenue_change_percent": "abc"},
            {"revenue_change_percent": "NaN"},
            {"expense_change_percent": "Infinity"},
            {"payment_delay_days": -1},
            {"payment_delay_days": 181},
            {"payment_delay_days": 1.5},
            {"horizon_months": 5},
            {"revenue_percent": 10},
            {"new_loan": {**good, "amount": 0}},
            {"new_loan": {**good, "amount": "10000000000"}},
            {"new_loan": {**good, "annual_interest_rate": -1}},
            {"new_loan": {**good, "annual_interest_rate": 61}},
            {"new_loan": {**good, "tenure_months": 0}},
            {"new_loan": {**good, "tenure_months": 121}},
            {"new_loan": {**good, "frequency": "WEEKLY"}},
            {"new_loan": {"amount": 1000}},
        ):
            self.assertEqual(
                self._simulate(400, **body)["error"]["code"], "VALIDATION_ERROR", body
            )
        self._get("digital-twin/baseline", 400, horizon=5)
        response = self.client.post(self._url("digital-twin/simulate"), [1], format="json")
        self.assertEqual(response.status_code, 400)

        # the limits themselves work
        data = self._simulate(
            revenue_change_percent=-100,
            expense_change_percent=200,
            payment_delay_days=180,
            new_loan={"amount": "1000000000", "annual_interest_rate": 60, "tenure_months": 120},
        )
        rows = {r["key"]: r for r in data["comparison"]}
        self.assertEqual(rows["revenue"]["scenario"], "0.00")
        self.assertIsNotNone(data["score_impact"]["financial_health"]["scenario"]["score"])
        self._simulate(revenue_change_percent=200, expense_change_percent=-100)

    def test_access(self):
        self._history()
        self.client.force_authenticate(user=self._user("dt.outsider@msme360.example"))
        self._get("digital-twin/baseline", 404)
        self._get("digital-twin/baseline", 404, horizon=5)
        self._get("growth-advisor", 404)
        self._simulate(404)
        self._simulate(404, nonsense=1)
        self.client.force_authenticate(user=None)
        self._get("digital-twin/baseline", 401)
        self._get("growth-advisor", 401)
        self._simulate(401)

    def test_other_business_is_not_mixed_in(self):
        self._history()
        other = self._business("DT-002", self.owner)
        self.assertFalse(self._get("digital-twin/baseline", business=other)["has_records"])
        self.assertEqual(self._simulate(business=other)["comparison"], [])

    def test_nothing_is_written(self):
        self._history()
        self._paid_invoices()
        self._loan()

        def dump():
            models = (FinancialTransaction, Invoice, InvoicePayment, LoanLiability, Business)
            return [serializers.serialize("json", m.objects.order_by("pk")) for m in models]

        before = dump()
        passport = get_credit_passport(self.business, AS_OF)
        with CaptureQueriesContext(connection) as queries:
            self._simulate(
                revenue_change_percent=-10,
                expense_change_percent=8,
                payment_delay_days=15,
                new_loan={"amount": 500000, "annual_interest_rate": 12, "tenure_months": 24},
            )
        self.assertFalse(
            [q for q in queries if q["sql"].startswith(("INSERT", "UPDATE", "DELETE"))]
        )
        self.assertEqual(dump(), before)
        self.assertEqual(get_credit_passport(self.business, AS_OF), passport)

    def test_query_count_does_not_grow_with_records(self):
        self._history()

        def count():
            with CaptureQueriesContext(connection) as queries:
                self._simulate(revenue_change_percent=5)
            return len(queries)

        before = count()
        for number in range(6, 12):
            for _ in range(10):
                self._tx(date(2026, number, 7), "10", TransactionType.EXPENSE, "RENT")
        self.assertEqual(count(), before)

    def _codes(self):
        data = self._get("growth-advisor")
        return {i["code"]: i for i in data["opportunities"] + data["warnings"]}

    def test_growth_advice_for_a_profitable_business(self):
        self._history()
        found = self._codes()
        self.assertIn("EVALUATE_BORROWING", found)
        self.assertIn("BUILD_RESERVE", found)
        # one sales category and no customers, so there is nothing to say about revenue
        self.assertFalse([i for i in found.values() if i["area"] == "REVENUE_GROWTH"])
        for item in found.values():
            self.assertTrue(item["evidence"] and item["reason"] and item["suggested_action"])

    def test_growth_advice_for_a_loss(self):
        self._history(sales="4000")
        found = self._codes()
        self.assertEqual(found["CLOSE_LOSS"]["priority"], "CRITICAL")
        self.assertEqual(found["CLOSE_LOSS"]["kind"], "WARNING")
        self.assertIn("STABILISE_CASH_FLOW", found)
        self.assertIn("REVIEW_LARGEST_COST", found)
        self.assertIn("salaries", found["REVIEW_LARGEST_COST"]["title"])
        self.assertNotIn("EVALUATE_BORROWING", found)
        self.assertNotIn("BUILD_RESERVE", found)

    def test_growth_advice_on_categories_customers_and_stock(self):
        self._history()
        customer = Customer.objects.create(business=self.business, name="Asha Stores")
        self._tx(date(2026, 7, 9), "4000", customer=customer)
        self.assertIn("WIN_BACK_CUSTOMERS", self._codes())
        for number, amount in ((7, "3000"), (10, "9000")):
            self._tx(date(2026, number, 9), amount, category="EXPORT_SALES")
        for name, days in (("Old Cloth", 200), ("New Cloth", 5)):
            item = InventoryItem.objects.create(
                business=self.business,
                sku=name,
                name=name,
                current_stock_quantity=D("100"),
                unit_cost=D("90"),
            )
            InventoryMovement.objects.create(
                business=self.business,
                item=item,
                movement_type=InventoryMovementType.SALE,
                quantity_delta=D("-1"),
                quantity_after=D("100"),
                occurred_at=datetime(2026, 12, 15, tzinfo=UTC) - timedelta(days=days),
            )
        found = self._codes()
        self.assertIn("export sales", found["FOCUS_STRONG_CATEGORY"]["title"])
        self.assertEqual(found["FOCUS_STRONG_CATEGORY"]["metric"]["value"], 200.0)
        self.assertEqual(found["FREE_UP_SLOW_STOCK"]["metric"]["value"], "9000.00")

    def test_poor_records_lower_the_confidence(self):
        self._history(sales="4000")
        picture = build_picture(self.business, AS_OF)
        data = growth_inputs(self.business, picture, [])
        quality = replace(data.health.quality, score=D("40"))
        poor = growth.advise(replace(data, health=replace(data.health, quality=quality)))
        before = {i.code: i.confidence for i in growth.advise(data)}
        self.assertEqual(before["CLOSE_LOSS"], "HIGH")
        self.assertEqual({i.code: i.confidence for i in poor}["CLOSE_LOSS"], "MEDIUM")


class DemoBusinessTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command(
            "seed_demo_data", "--seed", "42", "--reference-date", "2026-12-22", stdout=StringIO()
        )

    def test_all_demo_businesses(self):
        day = date(2026, 12, 22)
        loan = NewLoan(D("500000"), D("12"), 24)
        worse = (
            Scenario(revenue_percent=D("-30")),
            Scenario(expense_percent=D("20")),
            Scenario(delay_days=30),
            Scenario(loan=loan),
            Scenario(D("-10"), D("8"), {}, 15, loan),
        )
        better = (Scenario(revenue_percent=D("20")), Scenario(expense_percent=D("-20")))
        businesses = Business.objects.filter(business_code__startswith="DEMO-")
        self.assertEqual(businesses.count(), 5)
        for business in businesses:
            health = get_financial_health(business, day)
            passport = get_credit_passport(business, day)
            base = get_twin_baseline(business, day, 12)
            self.assertEqual((base["status"], base["confidence"]), ("READY", "LOW"))
            for scenario in worse + better:
                data = simulate(business, scenario, 6, day)
                impact = data["score_impact"]
                moves = (
                    impact["financial_health"]["difference"],
                    -impact["business_stress"]["difference"],
                )
                for move in moves:
                    if scenario in worse:
                        self.assertLessEqual(move, 0, (business, scenario))
                    else:
                        self.assertGreaterEqual(move, 0, (business, scenario))
                rows = {r["key"]: r for r in data["comparison"]}
                self.assertEqual(
                    sum(D(c["net_cash_effect"]) for c in data["contributions"]),
                    D(rows["net_cash_flow"]["difference"]),
                )
            advice = get_growth_advice(business, day)
            self.assertEqual(advice, get_growth_advice(business, day))
            codes = [i["code"] for i in advice["opportunities"]]
            if business.business_code == "DEMO-GRW-001":
                self.assertIn("FOCUS_STRONG_CATEGORY", codes)
            else:
                # these four spend more than they earn
                self.assertTrue(advice["warnings"])
                self.assertNotIn("FOCUS_STRONG_CATEGORY", codes)
                self.assertNotIn("EVALUATE_BORROWING", codes)
            self.assertEqual(health, get_financial_health(business, day))
            self.assertEqual(passport, get_credit_passport(business, day))
