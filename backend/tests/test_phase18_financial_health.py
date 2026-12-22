"""Phase 18 tests: scoring engine, risk rules, recommendations, API and access."""

from dataclasses import replace
from datetime import date, timedelta
from decimal import Decimal
from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.test import SimpleTestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import User, UserRole
from apps.businesses.models import Business
from apps.core.demo_data.generator import DEFAULT_DEMO_OWNER_EMAIL
from apps.financial_data.health_services import assessment_window, get_financial_health
from apps.financial_data.models import (
    FinancialTransaction,
    LoanLiability,
    LoanStatus,
    ReconciliationStatus,
    RepaymentFrequency,
    TransactionDirection,
    TransactionType,
)
from apps.financial_data.quality_services import _state_file
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePayment,
    InvoicePaymentStatus,
    InvoiceType,
)
from apps.memberships.models import (
    AccessScope,
    BusinessAccessGrant,
    BusinessMembership,
    MembershipRole,
)
from domain.engines.health import (
    HealthInputs,
    InvoiceSide,
    LoanRecord,
    MonthRecord,
    QualityInput,
    assess,
    monthly_debt_service,
    scale,
)
from domain.engines.health_config import DEFAULT_CONFIG, HealthConfig
from domain.engines.health_insights import (
    build_recommendations,
    build_risks,
    build_summary,
    missing_information,
    negative_factors,
    positive_factors,
)

D = Decimal
AS_OF = date(2026, 12, 15)


def make_months(count, revenue="100000", expenses="70000", repayments="5000", purchases="20000"):
    rows = []
    for i in range(count):
        month = 12 - count + i
        rows.append(
            MonthRecord(
                period=f"2026-{month:02d}",
                inflow=D(revenue),
                outflow=D(expenses),
                revenue=D(revenue),
                expenses=D(expenses),
                loan_repayments=D(repayments),
                purchases=D(purchases),
            )
        )
    return tuple(rows)


def make_inputs(**changes):
    base = HealthInputs(
        currency="INR",
        period_start=date(2025, 12, 1),
        period_end=date(2026, 11, 30),
        as_of=AS_OF,
        months=make_months(11),
        receivables=InvoiceSide(10, D("50000"), D("0")),
        payables=InvoiceSide(5, D("20000"), D("0")),
        payables_due_soon=D("15000"),
        collection_delay_days=D("-2"),
        collection_payments=8,
        loans=(LoanRecord("ACTIVE", D("60000"), D("5000"), "MONTHLY"),),
        quality=QualityInput(D("96"), 100, 1, 0, 2),
    )
    return replace(base, **changes)


def component(result, key):
    return next(c for c in result.components if c.rule.key == key)


def risk_codes(inputs):
    return {r.code: r for r in build_risks(inputs, assess(inputs))}


class ScoringEngineTests(SimpleTestCase):
    def test_scale_works_both_ways_and_is_clamped(self):
        self.assertEqual(scale(D("1.0"), D("0.8"), D("1.2")), D("50.0"))
        self.assertEqual(scale(D("5"), D("0.8"), D("1.2")), D("100"))
        self.assertEqual(scale(D("-5"), D("0.8"), D("1.2")), D("0"))
        self.assertEqual(scale(D("15"), D("60"), D("0")), D("75.0"))

    def test_default_weights_match_the_framework(self):
        weights = {c.key: c.weight for c in DEFAULT_CONFIG.components}
        self.assertEqual(
            weights,
            {
                "cash_flow": D("0.25"),
                "revenue_stability": D("0.20"),
                "profitability": D("0.20"),
                "debt_burden": D("0.15"),
                "receivables_payables": D("0.10"),
                "data_reliability": D("0.10"),
            },
        )

    def test_config_rejects_weights_that_do_not_add_up(self):
        broken = (replace(DEFAULT_CONFIG.components[0], weight=D("0.5")),)
        with self.assertRaises(ValueError):
            HealthConfig("x", broken + DEFAULT_CONFIG.components[1:], DEFAULT_CONFIG.bands)

    def test_overall_is_the_weighted_sum_of_components(self):
        result = assess(make_inputs(collection_delay_days=D("20"), months=make_months(8)))
        expected = sum(c.score * c.rule.weight for c in result.components)
        self.assertAlmostEqual(result.overall_score, expected, delta=D("0.1"))
        self.assertEqual(
            result.overall_score,
            sum(c.contribution for c in result.components).quantize(D("0.1")),
        )

    def test_component_score_by_hand(self):
        inputs = make_inputs(
            receivables=InvoiceSide(4, D("1000"), D("300")),
            collection_delay_days=D("9"),
            payables=InvoiceSide(3, D("70000"), D("0")),
        )
        # overdue 30% -> 50, delay 9 -> 80, supplier overdue 0 -> 100, load 1.0 month -> 75
        # 50*0.35 + 80*0.25 + 100*0.25 + 75*0.15 = 73.75
        self.assertEqual(component(assess(inputs), "receivables_payables").score, D("73.8"))

    def test_healthy_business_scores_high(self):
        result = assess(make_inputs())
        self.assertGreaterEqual(result.overall_score, D("85"))
        self.assertEqual(result.band_key, "STRONG")
        self.assertEqual(result.confidence, "HIGH")
        self.assertEqual(risk_codes(make_inputs()), {})

    def test_few_records_cannot_earn_a_good_category(self):
        no_invoices = InvoiceSide()
        for months in (3, 5, 6, 11):
            inputs = make_inputs(
                months=make_months(months, repayments="0"),
                receivables=no_invoices,
                payables=no_invoices,
                payables_due_soon=D("0"),
                collection_delay_days=None,
                loans=(),
            )
            result = assess(inputs)
            with self.subTest(months=months):
                self.assertGreaterEqual(result.overall_score, D("85"))
                self.assertEqual(result.band_key, "PROVISIONAL")
                self.assertNotEqual(result.confidence, "HIGH")
                self.assertLess(result.lowest_score, D("70"))
                self.assertIn("not enough evidence", build_summary(result))

    def test_hiding_bad_records_does_not_give_a_better_category(self):
        shared = {"months": make_months(11, repayments="0"), "payables_due_soon": D("0")}
        honest = assess(
            make_inputs(
                receivables=InvoiceSide(5, D("300000"), D("300000")),
                payables=InvoiceSide(5, D("200000"), D("200000")),
                collection_delay_days=D("60"),
                loans=(LoanRecord("DEFAULTED", D("2000000"), D("60000"), "MONTHLY"),),
                **shared,
            )
        )
        hidden = assess(
            make_inputs(
                receivables=InvoiceSide(),
                payables=InvoiceSide(),
                collection_delay_days=None,
                loans=(),
                **shared,
            )
        )
        self.assertEqual(honest.band_key, "NEEDS_ATTENTION")
        self.assertEqual(hidden.band_key, "PROVISIONAL")
        self.assertLessEqual(hidden.lowest_score, honest.overall_score)

    def test_no_loans_recorded_drops_one_category_and_the_confidence(self):
        result = assess(make_inputs(months=make_months(12, repayments="0"), loans=()))
        self.assertIsNone(component(result, "debt_burden").score)
        self.assertGreaterEqual(result.overall_score, D("85"))
        self.assertEqual(result.band_key, "HEALTHY")
        self.assertEqual(result.confidence, "MODERATE")

    def test_score_range_closes_when_nothing_is_missing(self):
        result = assess(make_inputs())
        self.assertEqual(result.completeness, D("100.0"))
        self.assertEqual(result.lowest_score, result.overall_score)
        self.assertEqual(result.highest_score, result.overall_score)

    def test_missing_records_do_not_push_a_weak_score_lower(self):
        inputs = make_inputs(months=make_months(6, expenses="150000", repayments="0"), loans=())
        result = assess(inputs)
        self.assertLess(result.overall_score, D("70"))
        self.assertIn(result.band_key, {"NEEDS_ATTENTION", "AT_RISK"})

    def test_same_inputs_give_the_same_result(self):
        self.assertEqual(assess(make_inputs()), assess(make_inputs()))
        changed = make_inputs(payables_due_soon=D("15001"))
        self.assertNotEqual(assess(make_inputs()).fingerprint, assess(changed).fingerprint)

    def test_loan_repayments_do_not_lower_the_margin(self):
        result = assess(make_inputs())
        self.assertEqual(result.metrics["operating_margin"].value, D("35.00"))

    def test_zero_revenue_with_expenses_is_a_real_weakness(self):
        inputs = make_inputs(months=make_months(6, revenue="0"))
        result = assess(inputs)
        self.assertEqual(result.metrics["operating_margin"].score, D("0"))
        self.assertIsNone(result.metrics["operating_margin"].value)
        self.assertIsNone(result.metrics["debt_to_revenue"].score)
        self.assertIn("NO_REVENUE_RECORDED", risk_codes(inputs))

    def test_no_expenses_is_not_treated_as_perfect(self):
        inputs = make_inputs(
            months=make_months(6, expenses="0", repayments="0", purchases="0"), loans=()
        )
        result = assess(inputs)
        self.assertIsNone(result.metrics["operating_cash_coverage"].score)
        self.assertIsNone(result.metrics["operating_margin"].score)

    def test_negative_cash_flow(self):
        inputs = make_inputs(months=make_months(6, expenses="150000"))
        result = assess(inputs)
        self.assertEqual(result.metrics["operating_cash_coverage"].score, D("0"))
        risks = risk_codes(inputs)
        self.assertEqual(risks["NEGATIVE_CASH_FLOW_TREND"].severity, "CRITICAL")
        self.assertEqual(risks["OPERATING_LOSS"].severity, "CRITICAL")
        self.assertIn("no operating surplus", risks["HIGH_LOAN_OBLIGATIONS"].explanation)

    def test_missing_history_withholds_the_score(self):
        inputs = make_inputs(months=make_months(2))
        result = assess(inputs)
        self.assertIsNone(result.overall_score)
        self.assertEqual(result.band_key, "INSUFFICIENT_DATA")
        self.assertIsNone(component(result, "revenue_stability").score)
        self.assertIn("No overall score", build_summary(result))
        self.assertEqual(risk_codes(inputs)["INSUFFICIENT_HISTORY"].severity, "WARNING")

    def test_no_data_at_all(self):
        inputs = HealthInputs("INR", date(2025, 12, 1), date(2026, 11, 30), AS_OF)
        result = assess(inputs)
        self.assertIsNone(result.overall_score)
        self.assertEqual(result.completeness, D("0"))
        self.assertTrue(all(c.score is None for c in result.components))
        self.assertEqual(positive_factors(result), [])
        self.assertEqual(negative_factors(result), [])

    def test_good_records_alone_do_not_make_a_score(self):
        inputs = make_inputs(
            months=(),
            loans=(),
            receivables=InvoiceSide(),
            payables=InvoiceSide(),
            collection_delay_days=None,
        )
        self.assertIsNone(assess(inputs).overall_score)

    def test_missing_loans_share_out_the_weight(self):
        inputs = make_inputs(loans=(), months=make_months(11, repayments="0"))
        result = assess(inputs)
        debt = component(result, "debt_burden")
        self.assertEqual(debt.status, "NOT_ASSESSED")
        self.assertIsNone(debt.contribution)
        used = [c.effective_weight for c in result.components if c.effective_weight is not None]
        self.assertAlmostEqual(sum(used), D("1"), places=10)
        self.assertGreater(result.overall_score, D("80"))
        self.assertNotIn("HIGH_LOAN_OBLIGATIONS", risk_codes(inputs))
        self.assertIn("debt_service_cover", {m["metric"] for m in missing_information(result)})

    def test_missing_invoices_are_not_scored_as_bad(self):
        inputs = make_inputs(
            receivables=InvoiceSide(),
            payables=InvoiceSide(),
            payables_due_soon=D("0"),
            collection_delay_days=None,
        )
        result = assess(inputs)
        self.assertEqual(component(result, "receivables_payables").status, "NOT_ASSESSED")
        self.assertGreater(result.overall_score, D("80"))
        self.assertIn("INCOMPLETE_RECORDS", risk_codes(inputs))

    def test_partial_component_uses_only_known_metrics(self):
        result = assess(make_inputs(collection_delay_days=None))
        invoices = component(result, "receivables_payables")
        self.assertEqual(invoices.status, "PARTIAL")
        self.assertEqual(invoices.evidence_share, D("0.75"))
        self.assertGreater(invoices.score, D("90"))

    def test_reliability_drops_with_poor_records_only(self):
        good = assess(make_inputs())
        poor = assess(make_inputs(quality=QualityInput(D("45"), 100, 60, 5, 90)))
        self.assertLess(
            component(poor, "data_reliability").score, component(good, "data_reliability").score
        )
        self.assertEqual(component(poor, "cash_flow"), component(good, "cash_flow"))
        self.assertEqual(
            risk_codes(make_inputs(quality=QualityInput(D("45"), 100)))[
                "UNRELIABLE_RECORDS"
            ].severity,
            "CRITICAL",
        )

    def test_repayment_frequency_is_converted_to_monthly(self):
        cases = {"MONTHLY": D("9000"), "QUARTERLY": D("3000"), "WEEKLY": D("39000")}
        for frequency, expected in cases.items():
            inputs = make_inputs(loans=(LoanRecord("ACTIVE", None, D("9000"), frequency),))
            self.assertAlmostEqual(monthly_debt_service(inputs)[0], expected, places=6)

    def test_loan_without_usable_instalment_falls_back_to_recorded_repayments(self):
        inputs = make_inputs(loans=(LoanRecord("ACTIVE", None, D("9000"), "UNKNOWN"),))
        self.assertEqual(monthly_debt_service(inputs), (D("5000"), "recorded repayments"))

    def test_closed_loans_are_ignored(self):
        inputs = make_inputs(loans=(LoanRecord("CLOSED", D("999999"), D("99999"), "MONTHLY"),))
        self.assertIsNone(assess(inputs).metrics["debt_to_revenue"].score)

    def test_missing_calendar_months_are_reported_not_zeroed(self):
        months = make_months(11)
        inputs = make_inputs(months=months[:4] + months[6:])
        self.assertEqual(assess(inputs).metrics["revenue_volatility"].value, D("0.00"))
        gap = risk_codes(inputs)["GAPS_IN_RECORDS"]
        self.assertEqual(gap.evidence[0].value, 2)

    def test_extreme_numbers_stay_inside_the_scale(self):
        inputs = make_inputs(
            months=make_months(6, revenue="0.01", expenses="9999999999999999.99"),
            collection_delay_days=D("99999"),
        )
        result = assess(inputs)
        for metric in result.metrics.values():
            if metric.score is not None:
                self.assertGreaterEqual(metric.score, 0)
                self.assertLessEqual(metric.score, 100)
        self.assertGreaterEqual(result.overall_score, 0)


class RiskAndAdviceTests(SimpleTestCase):
    def test_each_limit_rule(self):
        falling = tuple(
            replace(m, revenue=D(r), inflow=D(r))
            for m, r in zip(make_months(6), ["100000"] * 3 + ["70000"] * 3, strict=True)
        )
        cases = [
            ("DECLINING_REVENUE", {"months": falling}, "CRITICAL"),
            ("RISING_EXPENSE_PRESSURE", {"months": falling}, "CRITICAL"),
            ("DELAYED_CUSTOMER_PAYMENTS", {"collection_delay_days": D("20")}, "WARNING"),
            ("HIGH_PAYABLE_BURDEN", {"payables": InvoiceSide(5, D("120000"), D("0"))}, "WARNING"),
            ("LIQUIDITY_SHORTAGE", {"payables_due_soon": D("60000")}, "WARNING"),
            (
                "HIGH_LOAN_OBLIGATIONS",
                {"loans": (LoanRecord("ACTIVE", D("1"), D("32000"), "MONTHLY"),)},
                "WARNING",
            ),
            (
                "OVERDUE_LOANS",
                {"loans": (LoanRecord("DEFAULTED", D("1"), D("5000"), "MONTHLY"),)},
                "CRITICAL",
            ),
        ]
        for code, changes, severity in cases:
            with self.subTest(code=code):
                risks = risk_codes(make_inputs(**changes))
                self.assertIn(code, risks)
                risk = risks[code]
                self.assertEqual(risk.severity, severity)
                self.assertTrue(risk.evidence)
                self.assertTrue(risk.action)
                self.assertEqual(risk.period_from, "2025-12-01")

    def test_recommendations_follow_the_weak_metrics(self):
        inputs = make_inputs(
            receivables=InvoiceSide(10, D("50000"), D("45000")), collection_delay_days=D("50")
        )
        result = assess(inputs)
        advice = build_recommendations(inputs, result, build_risks(inputs, result))
        self.assertEqual([a.code for a in advice], ["COLLECT_OVERDUE_INVOICES"])
        self.assertEqual(advice[0].priority, "HIGH")
        self.assertIn("90.0%", advice[0].explanation)
        self.assertEqual(advice[0].points_available, D("6.00"))

    def test_weak_metric_in_an_unscored_component(self):
        inputs = make_inputs(
            loans=(LoanRecord("UNKNOWN", D("5000000")),),
            months=make_months(11, repayments="0"),
        )
        result = assess(inputs)
        self.assertIsNone(component(result, "debt_burden").score)
        advice = build_recommendations(inputs, result, build_risks(inputs, result))
        self.assertEqual([a.code for a in advice], ["REVIEW_LOAN_REPAYMENTS"])
        self.assertIsNone(advice[0].points_available)

    def test_healthy_business_gets_no_advice(self):
        inputs = make_inputs()
        self.assertEqual(build_recommendations(inputs, assess(inputs), []), [])

    def test_no_promises_in_the_text(self):
        inputs = make_inputs(months=make_months(6, expenses="150000"))
        result = assess(inputs)
        risks = build_risks(inputs, result)
        advice = build_recommendations(inputs, result, risks)
        text = " ".join(
            [r.explanation + r.action for r in risks] + [a.explanation + a.action for a in advice]
        ).lower()
        for word in ("guarantee", "approved", "will default"):
            self.assertNotIn(word, text)

    def test_factors_are_ranked_by_points(self):
        inputs = make_inputs(months=make_months(6, expenses="150000"))
        lost = [m.max_points - m.points for m in negative_factors(assess(inputs))]
        self.assertEqual(lost, sorted(lost, reverse=True))


class FinancialHealthApiTests(APITestCase):
    def setUp(self):
        self.owner = self._user("fh.owner@msme360.example")
        self.business = self._business(self.owner, "FH-001")
        self.client.force_authenticate(user=self.owner)

    def _user(self, email, role=UserRole.MSME_OWNER):
        return User.objects.create_user(
            email=email,
            password="StrongPassword!2026",
            first_name="Test",
            last_name="User",
            role=role,
        )

    def _business(self, owner, code):
        business = Business.objects.create(
            business_name=f"Business {code}", business_code=code, created_by=owner
        )
        BusinessMembership.objects.create(business=business, user=owner, role=MembershipRole.OWNER)
        return business

    def _tx(self, day, amount, kind=TransactionType.SALES, business=None, **extra):
        credit = kind in (TransactionType.SALES, TransactionType.LOAN_DISBURSEMENT)
        return FinancialTransaction.objects.create(
            business=business or self.business,
            transaction_date=day,
            description=f"{kind} {day}",
            transaction_type=kind,
            category=kind,
            amount=D(amount),
            direction=TransactionDirection.CREDIT if credit else TransactionDirection.DEBIT,
            reconciliation_status=extra.pop("status", ReconciliationStatus.RECONCILED),
            **extra,
        )

    def _healthy_history(self):
        for month in range(1, 12):
            self._tx(date(2026, month, 5), "100000")
            self._tx(date(2026, month, 10), "60000", TransactionType.EXPENSE)
            self._tx(date(2026, month, 15), "5000", TransactionType.LOAN_REPAYMENT)

    def _url(self, business=None):
        return f"/api/v1/businesses/{(business or self.business).id}/analytics/financial-health/"

    def _get(self, reference_date="2026-12-15"):
        response = self.client.get(self._url(), {"reference_date": reference_date})
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()["data"]

    def test_window_uses_whole_months(self):
        self.assertEqual(
            assessment_window(date(2026, 12, 15), 12), (date(2025, 12, 1), date(2026, 11, 30))
        )
        self.assertEqual(
            assessment_window(date(2026, 12, 31), 12), (date(2026, 1, 1), date(2026, 12, 31))
        )
        self.assertEqual(
            assessment_window(date(2028, 2, 29), 12), (date(2027, 3, 1), date(2028, 2, 29))
        )

    def test_response_structure(self):
        self._healthy_history()
        data = self._get()
        for key in (
            "overall_score",
            "score_scale",
            "score_range",
            "category",
            "components",
            "positive_factors",
            "negative_factors",
            "risk_indicators",
            "recommendations",
            "data_completeness",
            "assessment_period",
            "limitations",
            "calculated_at",
            "input_fingerprint",
            "summary",
        ):
            self.assertIn(key, data)
        self.assertEqual(data["status"], "READY")
        self.assertEqual(len(data["components"]), 6)
        total = sum(c["contribution"] or 0 for c in data["components"])
        self.assertAlmostEqual(total, data["overall_score"], delta=0.051)
        margin = data["components"][2]["metrics"][0]
        self.assertEqual(margin["value"], 40.0)
        self.assertEqual(margin["evidence"][0]["value"], "1100000.00")
        self.assertTrue(margin["formula"])

    def test_repeat_calls_match_and_nothing_is_saved(self):
        self._healthy_history()
        first, second = self._get(), self._get()
        first.pop("calculated_at")
        second.pop("calculated_at")
        self.assertEqual(first, second)
        self.assertFalse(_state_file(self.business.id).exists())

    def test_new_records_change_the_result(self):
        self._healthy_history()
        before = self._get()
        self._tx(date(2026, 11, 20), "500000", TransactionType.EXPENSE)
        after = self._get()
        self.assertLess(after["overall_score"], before["overall_score"])
        self.assertNotEqual(after["input_fingerprint"], before["input_fingerprint"])

    def test_current_month_borrowing_and_excluded_rows_do_not_count(self):
        self._healthy_history()
        before = self._get()
        self._tx(date(2026, 12, 3), "10", TransactionType.SALES)
        self._tx(date(2026, 11, 3), "900000", status=ReconciliationStatus.EXCLUDED)
        self._tx(date(2026, 11, 4), "900000", TransactionType.LOAN_DISBURSEMENT)
        after = self._get()

        def values(data, index):
            return [m["value"] for m in data["components"][index]["metrics"]]

        self.assertEqual(values(before, 0), values(after, 0))
        self.assertEqual(values(before, 2), values(after, 2))

    def test_empty_business(self):
        data = self._get()
        self.assertEqual(data["status"], "INSUFFICIENT_DATA")
        self.assertIsNone(data["overall_score"])
        self.assertEqual(data["category"]["code"], "INSUFFICIENT_DATA")
        self.assertTrue(data["withheld_reasons"])
        self.assertEqual(data["data_completeness"]["percent"], 0)

    def test_collection_delay_is_weighted_by_amount(self):
        self._healthy_history()
        customer = Customer.objects.create(business=self.business, name="Asha Traders")
        for number, amount, late in (("A", "3000", 10), ("B", "1000", 30)):
            invoice = Invoice.objects.create(
                business=self.business,
                invoice_number=number,
                invoice_type=InvoiceType.CUSTOMER_INVOICE,
                customer=customer,
                issue_date=date(2026, 9, 1),
                due_date=date(2026, 10, 1),
                total_amount=D(amount),
                amount_paid=D(amount),
                outstanding_amount=D("0"),
                payment_status=InvoicePaymentStatus.PAID,
            )
            InvoicePayment.objects.create(
                business=self.business,
                invoice=invoice,
                payment_date=date(2026, 10, 1) + timedelta(days=late),
                amount=D(amount),
            )
        data = self._get()
        metrics = {m["key"]: m for m in data["components"][4]["metrics"]}
        self.assertEqual(metrics["collection_delay"]["value"], 15.0)
        self.assertNotIn("Asha Traders", str(data))

    def test_customer_name_is_not_in_the_risk_text(self):
        self._healthy_history()
        customer = Customer.objects.create(business=self.business, name="Asha Traders")
        Invoice.objects.create(
            business=self.business,
            invoice_number="C-1",
            invoice_type=InvoiceType.CUSTOMER_INVOICE,
            customer=customer,
            issue_date=date(2026, 9, 1),
            due_date=date(2026, 10, 1),
            total_amount=D("400000"),
            outstanding_amount=D("400000"),
        )
        data = self._get()
        codes = {r["code"] for r in data["risk_indicators"]}
        self.assertIn("CUSTOMER_CONCENTRATION_RISK", codes)
        self.assertIn("HIGH_OVERDUE_RECEIVABLES", codes)
        self.assertNotIn("Asha Traders", str(data))

    def test_loan_with_missing_fields(self):
        self._healthy_history()
        LoanLiability.objects.create(
            business=self.business, lender_name="Bank", loan_status=LoanStatus.ACTIVE
        )
        debt = self._get()["components"][3]
        metrics = {m["key"]: m for m in debt["metrics"]}
        self.assertIsNone(metrics["debt_to_revenue"]["score"])
        # falls back to the 5000 a month actually repaid
        self.assertEqual(metrics["debt_service_cover"]["value"], 8.0)

    def test_quarterly_instalment(self):
        self._healthy_history()
        LoanLiability.objects.create(
            business=self.business,
            lender_name="Bank",
            outstanding_amount=D("120000"),
            emi_amount=D("60000"),
            repayment_frequency=RepaymentFrequency.QUARTERLY,
        )
        metrics = {m["key"]: m for m in self._get()["components"][3]["metrics"]}
        self.assertEqual(metrics["debt_service_cover"]["value"], 2.0)
        self.assertEqual(metrics["debt_to_revenue"]["value"], 10.0)

    def test_invalid_reference_dates(self):
        for value in ("not-a-date", "2026-13-40", "1200-01-01", "9999-12-31"):
            response = self.client.get(self._url(), {"reference_date": value})
            self.assertEqual(response.status_code, 400, value)
            self.assertEqual(response.json()["error"]["code"], "VALIDATION_ERROR")

    def test_login_is_required(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(self._url()).status_code, 401)

    def test_other_owner_cannot_read_it(self):
        stranger = self._user("fh.stranger@msme360.example")
        other = self._business(stranger, "FH-002")
        self.assertEqual(self.client.get(self._url(other)).status_code, 404)
        self.client.force_authenticate(user=stranger)
        self.assertEqual(self.client.get(self._url()).status_code, 404)

    def test_other_business_records_do_not_leak_in(self):
        self._healthy_history()
        before = self._get()
        other = self._business(self.owner, "FH-003")
        self._tx(date(2026, 11, 6), "900000", TransactionType.EXPENSE, business=other)
        self.assertEqual(self._get()["input_fingerprint"], before["input_fingerprint"])

    def test_lender_needs_all_three_scopes(self):
        lender = self._user("fh.lender@msme360.example", UserRole.LENDER)
        self.client.force_authenticate(user=lender)
        self.assertEqual(self.client.get(self._url()).status_code, 404)

        grant = BusinessAccessGrant.objects.create(
            business=self.business,
            recipient=lender,
            granted_by=self.owner,
            permission_scope=[AccessScope.FINANCIAL_TRANSACTIONS],
            expires_at=timezone.now() + timedelta(days=5),
        )
        for scopes, expected in (
            ([AccessScope.FINANCIAL_TRANSACTIONS], 403),
            ([AccessScope.FINANCIAL_TRANSACTIONS, AccessScope.INVOICES], 403),
            ([AccessScope.INVOICES, AccessScope.LOANS], 403),
            (
                [AccessScope.FINANCIAL_TRANSACTIONS, AccessScope.INVOICES, AccessScope.LOANS],
                200,
            ),
        ):
            grant.permission_scope = scopes
            grant.save()
            self.assertEqual(self.client.get(self._url()).status_code, expected, scopes)

    def test_post_is_not_allowed(self):
        self.assertEqual(self.client.post(self._url(), {}).status_code, 405)

    def test_default_date_is_today(self):
        with mock.patch("apps.financial_data.health_services.date") as fake:
            fake.today.return_value = date(2026, 12, 15)
            fake.side_effect = date
            data = get_financial_health(self.business)
        self.assertEqual(data["assessment_period"]["balances_as_of"], "2026-12-15")


class DemoScenarioTests(APITestCase):
    def test_stressed_scores_below_the_other_scenarios(self):
        call_command(
            "seed_demo_data",
            "--all",
            "--seed",
            "42",
            "--reference-date",
            "2026-12-22",
            stdout=StringIO(),
        )
        self.client.force_authenticate(user=User.objects.get(email=DEFAULT_DEMO_OWNER_EMAIL))
        scores = {}
        for business in Business.objects.filter(business_code__startswith="DEMO-"):
            data = get_financial_health(business, date(2026, 12, 22))
            self.assertEqual(data["status"], "READY")
            scores[business.business_code] = data["overall_score"]
        stressed = scores.pop("DEMO-STR-001")
        self.assertTrue(all(stressed < value for value in scores.values()), scores)
