"""Risk indicators, explanations and recommendations built from a scored assessment.

Every item points back to a metric that was actually calculated. If the metric has no
data, nothing is generated for it.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from domain.engines.health import (
    ZERO,
    Evidence,
    HealthInputs,
    HealthResult,
    MetricResult,
    open_loans,
    round_to,
)
from domain.engines.health_config import (
    CASH_FLOW,
    DEBT,
    DEFAULT_CONFIG,
    INVOICES,
    PROFIT,
    RELIABILITY,
    REVENUE,
    HealthConfig,
)

INFO, WARNING, CRITICAL = "INFO", "WARNING", "CRITICAL"
SEVERITY_ORDER = {CRITICAL: 0, WARNING: 1, INFO: 2}
PRIORITY_ORDER = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}


@dataclass(frozen=True)
class RiskIndicator:
    code: str
    title: str
    severity: str
    component: str
    explanation: str
    evidence: tuple[Evidence, ...]
    period_from: str | None
    period_to: str | None
    action: str


@dataclass(frozen=True)
class LimitRule:
    """Raises a risk when a metric crosses a limit. direction is 'above' or 'below'."""

    code: str
    title: str
    metric: str
    direction: str
    warning: Decimal
    critical: Decimal
    action: str


LIMIT_RULES = (
    LimitRule(
        "DECLINING_REVENUE",
        "Declining revenue",
        "revenue_growth",
        "below",
        Decimal("-10"),
        Decimal("-25"),
        "Find which customers or products slowed down and follow up with them first.",
    ),
    LimitRule(
        "RISING_EXPENSE_PRESSURE",
        "Expenses growing faster than revenue",
        "expense_pressure",
        "above",
        Decimal("5"),
        Decimal("15"),
        "Review the largest expense categories and pause costs that are not needed for sales.",
    ),
    LimitRule(
        "OPERATING_LOSS",
        "Operating at a loss",
        "operating_margin",
        "below",
        Decimal("0"),
        Decimal("-10"),
        "Check pricing and running costs so that revenue covers operating expenses.",
    ),
    LimitRule(
        "LIQUIDITY_SHORTAGE",
        "Possible short-term cash shortage",
        "short_term_cover",
        "below",
        Decimal("1.0"),
        Decimal("0.8"),
        "List the payments due in the next 30 days and match them with expected collections.",
    ),
    LimitRule(
        "DELAYED_CUSTOMER_PAYMENTS",
        "Customers paying late",
        "collection_delay",
        "above",
        Decimal("15"),
        Decimal("45"),
        "Send reminders before the due date and agree clear payment terms on new orders.",
    ),
    LimitRule(
        "HIGH_PAYABLE_BURDEN",
        "High supplier payables",
        "payables_load",
        "above",
        Decimal("1.5"),
        Decimal("2.5"),
        "Agree a payment plan with the largest suppliers before adding new credit purchases.",
    ),
    LimitRule(
        "HIGH_LOAN_OBLIGATIONS",
        "Loan repayments are high for the cash available",
        "debt_service_cover",
        "below",
        Decimal("1.25"),
        Decimal("1.0"),
        "Review repayment terms with the lender and avoid new borrowing until cover improves.",
    ),
    LimitRule(
        "UNRELIABLE_RECORDS",
        "Financial records need cleaning up",
        "record_quality",
        "below",
        Decimal("70"),
        Decimal("50"),
        "Open the Data Quality page and resolve the listed findings.",
    ),
)


def _month_index(period: str) -> int:
    return int(period[:4]) * 12 + int(period[5:7]) - 1


def missing_months(inputs: HealthInputs) -> int:
    """Calendar months with no transactions, counted from the first recorded month."""
    if not inputs.months:
        return 0
    first = _month_index(inputs.months[0].period)
    last = inputs.period_end.year * 12 + inputs.period_end.month - 1
    return max(0, last - first + 1 - len(inputs.months))


def build_risks(
    inputs: HealthInputs,
    result: HealthResult,
    existing: tuple[RiskIndicator, ...] = (),
    config: HealthConfig = DEFAULT_CONFIG,
) -> list[RiskIndicator]:
    """existing carries the Phase 16 cash-flow indicators so they are not rebuilt here."""
    start, end = inputs.period_start.isoformat(), inputs.period_end.isoformat()
    metrics = result.metrics
    risks: list[RiskIndicator] = []

    def add(code, title, severity, component, explanation, evidence, action):
        risks.append(
            RiskIndicator(
                code, title, severity, component, explanation, tuple(evidence), start, end, action
            )
        )

    for rule in LIMIT_RULES:
        metric = metrics[rule.metric]
        if metric.value is None:
            continue
        if rule.direction == "above":
            hit, severe = metric.value >= rule.warning, metric.value >= rule.critical
        else:
            hit, severe = metric.value < rule.warning, metric.value < rule.critical
        if hit:
            add(
                rule.code,
                rule.title,
                CRITICAL if severe else WARNING,
                metric.component,
                metric.detail,
                metric.evidence,
                rule.action,
            )

    margin = metrics["operating_margin"]
    if margin.score is not None and margin.value is None:
        add(
            "NO_REVENUE_RECORDED",
            "No revenue recorded",
            CRITICAL,
            REVENUE,
            margin.detail,
            margin.evidence,
            "If sales did happen, import or enter them. The assessment cannot see them yet.",
        )

    recent = inputs.months[-config.recent_months :]
    negative_trend = len(recent) == config.recent_months and all(
        m.inflow < m.outflow for m in recent
    )
    if negative_trend:
        add(
            "NEGATIVE_CASH_FLOW_TREND",
            "Cash flow negative for several months",
            CRITICAL,
            CASH_FLOW,
            f"More cash went out than came in for the last {len(recent)} recorded months.",
            [
                Evidence(f"Net cash {m.period}", round_to(m.inflow - m.outflow, "0.01"), "money")
                for m in recent
            ],
            "Delay spending that can wait and collect overdue invoices to stop the outflow.",
        )

    troubled = metrics["loans_in_trouble"]
    if troubled.value:
        defaulted = any(loan.status == "DEFAULTED" for loan in open_loans(inputs))
        add(
            "OVERDUE_LOANS",
            "Loans marked overdue",
            CRITICAL if defaulted else WARNING,
            DEBT,
            troubled.detail,
            troubled.evidence,
            "Contact the lender about the overdue instalments and update the loan status.",
        )

    count = len(inputs.months)
    if count < config.min_months_for_trend:
        add(
            "INSUFFICIENT_HISTORY",
            "Not enough financial history",
            WARNING if count < config.min_months else INFO,
            RELIABILITY,
            f"Only {count} complete months of transactions are available. "
            f"Trends need at least {config.min_months_for_trend}.",
            [Evidence("Recorded months", count, "count")],
            "Import older bank statements or sales records.",
        )

    gaps = missing_months(inputs)
    if gaps:
        add(
            "GAPS_IN_RECORDS",
            "Months missing from the records",
            WARNING,
            RELIABILITY,
            f"{gaps} months since the first record have no transactions. They are treated as "
            "missing records, not as zero revenue.",
            [
                Evidence("Missing months", gaps, "count"),
                Evidence("Last recorded month", inputs.months[-1].period, "text"),
            ],
            "Add the transactions for those months, or confirm the business was closed.",
        )

    coverage = metrics["record_coverage"]
    if coverage.value is not None and coverage.value < 100:
        add(
            "INCOMPLETE_RECORDS",
            "Some record types are missing",
            INFO,
            RELIABILITY,
            coverage.detail,
            coverage.evidence,
            "Add the missing record types so the related checks can run.",
        )

    for item in existing:
        # the trend above already covers a negative period
        if item.code == "NEGATIVE_NET_CASH_FLOW" and negative_trend:
            continue
        risks.append(item)

    return sorted(risks, key=lambda r: (SEVERITY_ORDER[r.severity], r.code))


def _by_impact(metrics: list[MetricResult], attribute: str) -> list[MetricResult]:
    def size(metric: MetricResult) -> Decimal:
        if metric.points is None or metric.max_points is None:
            return ZERO
        return metric.points if attribute == "earned" else metric.max_points - metric.points

    return sorted(metrics, key=lambda m: (-size(m), m.rule.key))


def positive_factors(
    result: HealthResult, config: HealthConfig = DEFAULT_CONFIG
) -> list[MetricResult]:
    good = [
        m
        for m in result.metrics.values()
        if m.score is not None and m.score >= config.positive_from
    ]
    return _by_impact(good, "earned")


def negative_factors(
    result: HealthResult, config: HealthConfig = DEFAULT_CONFIG
) -> list[MetricResult]:
    bad = [
        m
        for m in result.metrics.values()
        if m.score is not None and m.score < config.negative_below
    ]
    return _by_impact(bad, "lost")


def build_summary(result: HealthResult, config: HealthConfig = DEFAULT_CONFIG) -> str:
    if result.overall_score is None:
        return "No overall score is given. " + " ".join(result.withheld_reasons)
    parts = [f"The score is {result.overall_score} out of 100 ({result.band_label.lower()})."]
    if result.lowest_score != result.highest_score:
        parts.append(
            f"Some records are missing, so the full picture could be anywhere from "
            f"{result.lowest_score} to {result.highest_score}."
        )
    if result.band_key == "PROVISIONAL":
        parts.append("There is not enough evidence to call the business healthy or strong yet.")
    good = positive_factors(result, config)
    bad = negative_factors(result, config)
    if good:
        parts.append(f"The biggest support is {good[0].rule.title.lower()}: {good[0].detail}")
    if bad:
        parts.append(f"The biggest drag is {bad[0].rule.title.lower()}: {bad[0].detail}")
    skipped = [c.rule.title for c in result.components if c.score is None]
    if skipped:
        parts.append(
            f"Not assessed for lack of records: {', '.join(skipped)}. "
            "The weight was shared among the other components."
        )
    return " ".join(parts)


@dataclass(frozen=True)
class Recommendation:
    code: str
    title: str
    component: str
    priority: str
    explanation: str
    evidence: tuple[Evidence, ...]
    action: str
    points_available: Decimal | None


@dataclass(frozen=True)
class AdviceRule:
    code: str
    title: str
    component: str
    metrics: tuple[str, ...]
    risks: tuple[str, ...]
    action: str


ADVICE_RULES = (
    AdviceRule(
        "COLLECT_OVERDUE_INVOICES",
        "Collect overdue customer invoices",
        INVOICES,
        ("overdue_receivables", "collection_delay"),
        ("HIGH_OVERDUE_RECEIVABLES",),
        "Call customers with the oldest overdue invoices first and record each promised date.",
    ),
    AdviceRule(
        "REDUCE_EXPENSES",
        "Reduce recurring expenses",
        PROFIT,
        ("operating_margin", "expense_pressure", "profitable_months"),
        (),
        "Go through the largest expense categories and renegotiate or cut the ones not tied "
        "to sales.",
    ),
    AdviceRule(
        "STABILISE_CASH_FLOW",
        "Improve operating cash-flow stability",
        CASH_FLOW,
        (
            "operating_cash_coverage",
            "positive_cash_months",
            "cash_flow_volatility",
            "short_term_cover",
        ),
        ("NEGATIVE_CASH_FLOW_TREND",),
        "Keep a 30-day list of expected receipts and payments, and move flexible payments to "
        "after the main collection dates.",
    ),
    AdviceRule(
        "IMPROVE_REVENUE_CONSISTENCY",
        "Improve revenue consistency",
        REVENUE,
        ("revenue_volatility", "revenue_growth", "revenue_months"),
        (),
        "Look for repeat orders or monthly contracts that bring steady income in slow months.",
    ),
    AdviceRule(
        "REVIEW_LOAN_REPAYMENTS",
        "Review loan repayment obligations",
        DEBT,
        ("debt_service_cover", "debt_to_revenue", "loans_in_trouble"),
        (),
        "List every loan with its instalment and due date, clear overdue instalments first and "
        "ask the lender about revised terms if needed.",
    ),
    AdviceRule(
        "REDUCE_PAYABLES",
        "Reduce supplier dues",
        INVOICES,
        ("overdue_payables", "payables_load"),
        (),
        "Pay the oldest overdue supplier bills first and avoid new credit purchases until the "
        "balance comes down.",
    ),
    AdviceRule(
        "COMPLETE_RECORDS",
        "Maintain more complete financial records",
        RELIABILITY,
        ("record_quality", "history_length", "record_coverage"),
        ("GAPS_IN_RECORDS",),
        "Import missing months, add invoices and loans, and fix the findings on the Data "
        "Quality page.",
    ),
)


def _priority(score: Decimal, severities: set[str]) -> str:
    if score < 30 or CRITICAL in severities:
        return "HIGH"
    if score < 50 or WARNING in severities:
        return "MEDIUM"
    return "LOW"


def build_recommendations(
    inputs: HealthInputs,
    result: HealthResult,
    risks: list[RiskIndicator],
    config: HealthConfig = DEFAULT_CONFIG,
) -> list[Recommendation]:
    by_code = {r.code: r for r in risks}
    items = []
    for rule in ADVICE_RULES:
        weak = [
            m
            for m in (result.metrics[key] for key in rule.metrics)
            if m.score is not None and m.score < config.recommend_below
        ]
        related = [by_code[code] for code in rule.risks if code in by_code]
        if not weak and not related:
            continue
        weak.sort(key=lambda m: (m.score, m.rule.key))
        details = [m.detail for m in weak] or [r.explanation for r in related]
        evidence = [e for m in weak for e in m.evidence] or [e for r in related for e in r.evidence]
        if rule.code == "REDUCE_EXPENSES":
            evidence += [
                Evidence(f"Expense category: {name}", amount, "money")
                for name, amount in inputs.top_expenses
            ]
        severities = {r.severity for r in related}
        # a weak metric in a component that was not scored has no points attached
        lost = [m.max_points - m.points for m in weak if m.max_points is not None]
        points = sum(lost, ZERO) if lost else None
        items.append(
            Recommendation(
                rule.code,
                rule.title,
                rule.component,
                _priority(weak[0].score if weak else Decimal("100"), severities),
                " ".join(details),
                tuple(dict.fromkeys(evidence)),
                rule.action,
                points,
            )
        )
    return sorted(
        items,
        key=lambda r: (PRIORITY_ORDER[r.priority], -(r.points_available or ZERO), r.code),
    )


def missing_information(result: HealthResult) -> list[dict[str, str]]:
    return [
        {
            "component": m.component,
            "metric": m.rule.key,
            "title": m.rule.title,
            "reason": m.detail,
        }
        for m in result.metrics.values()
        if m.score is None
    ]
