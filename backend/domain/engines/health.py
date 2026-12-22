"""Deterministic financial health scoring. Pure Python, no Django and no AI model.

The caller collects the numbers (see apps/financial_data/health_services.py) and this
module turns them into metric scores, component scores and one overall score.
"""

from __future__ import annotations

import hashlib
from dataclasses import asdict, dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from domain.engines.health_config import (
    DEFAULT_CONFIG,
    RELIABILITY,
    ComponentRule,
    HealthConfig,
    MetricRule,
)

ENGINE_VERSION = "financial-health-1.0.0"

ZERO = Decimal("0")
HUNDRED = Decimal("100")

ASSESSED = "ASSESSED"
PARTIAL = "PARTIAL"
NOT_ASSESSED = "NOT_ASSESSED"

# how many instalments of each frequency fall in an average month
INSTALMENTS_PER_MONTH = {
    "MONTHLY": Decimal("1"),
    "WEEKLY": Decimal("52") / Decimal("12"),
    "QUARTERLY": Decimal("1") / Decimal("3"),
}


@dataclass(frozen=True)
class MonthRecord:
    period: str
    inflow: Decimal
    outflow: Decimal
    revenue: Decimal
    expenses: Decimal
    loan_repayments: Decimal = ZERO
    purchases: Decimal = ZERO


@dataclass(frozen=True)
class InvoiceSide:
    invoice_count: int = 0
    outstanding: Decimal = ZERO
    overdue: Decimal = ZERO


@dataclass(frozen=True)
class LoanRecord:
    status: str
    outstanding: Decimal | None = None
    instalment: Decimal | None = None
    frequency: str = "UNKNOWN"


@dataclass(frozen=True)
class QualityInput:
    score: Decimal | None = None
    records: int = 0
    incomplete: int = 0
    duplicates: int = 0
    unreconciled: int = 0


@dataclass(frozen=True)
class HealthInputs:
    currency: str
    period_start: date
    period_end: date
    as_of: date
    months: tuple[MonthRecord, ...] = ()
    receivables: InvoiceSide = InvoiceSide()
    payables: InvoiceSide = InvoiceSide()
    payables_due_soon: Decimal = ZERO
    collection_delay_days: Decimal | None = None
    collection_payments: int = 0
    loans: tuple[LoanRecord, ...] = ()
    quality: QualityInput = QualityInput()
    top_expenses: tuple[tuple[str, Decimal], ...] = ()


@dataclass(frozen=True)
class Evidence:
    label: str
    value: Decimal | int | str
    unit: str


@dataclass(frozen=True)
class MetricResult:
    rule: MetricRule
    component: str
    status: str
    value: Decimal | None = None
    score: Decimal | None = None
    detail: str = ""
    evidence: tuple[Evidence, ...] = ()
    points: Decimal | None = None
    max_points: Decimal | None = None


@dataclass(frozen=True)
class ComponentResult:
    rule: ComponentRule
    status: str
    metrics: tuple[MetricResult, ...]
    score: Decimal | None = None
    evidence_share: Decimal = ZERO
    effective_weight: Decimal | None = None
    contribution: Decimal | None = None


@dataclass(frozen=True)
class HealthResult:
    engine_version: str
    config_version: str
    fingerprint: str
    overall_score: Decimal | None
    band_key: str
    band_label: str
    completeness: Decimal
    confidence: str
    components: tuple[ComponentResult, ...]
    withheld_reasons: tuple[str, ...] = ()
    # score if every missing check scored 0, and if every one scored 100
    lowest_score: Decimal | None = None
    highest_score: Decimal | None = None
    metrics: dict[str, MetricResult] = field(default_factory=dict)


def round_to(value: Decimal, places: str) -> Decimal:
    return value.quantize(Decimal(places), rounding=ROUND_HALF_UP)


def scale(value: Decimal, zero_at: Decimal, full_at: Decimal) -> Decimal:
    """Map a raw number to 0-100. Works in both directions."""
    raw = (value - zero_at) / (full_at - zero_at) * HUNDRED
    return round_to(max(ZERO, min(HUNDRED, raw)), "0.1")


def average(values: list[Decimal]) -> Decimal:
    return sum(values, ZERO) / len(values) if values else ZERO


def std_dev(values: list[Decimal]) -> Decimal:
    if len(values) < 2:
        return ZERO
    mean = average(values)
    return (sum(((v - mean) ** 2 for v in values), ZERO) / (len(values) - 1)).sqrt()


def open_loans(inputs: HealthInputs) -> list[LoanRecord]:
    return [loan for loan in inputs.loans if loan.status != "CLOSED"]


def monthly_debt_service(inputs: HealthInputs) -> tuple[Decimal | None, str]:
    """Monthly repayment, and where the number came from.

    If every open loan has a usable instalment we trust the schedule. Otherwise the
    larger of schedule and recorded repayments is used so gaps don't hide debt.
    """
    loans = open_loans(inputs)
    usable = [
        loan.instalment * INSTALMENTS_PER_MONTH[loan.frequency]
        for loan in loans
        if loan.instalment and loan.frequency in INSTALMENTS_PER_MONTH
    ]
    scheduled = sum(usable, ZERO)
    recorded = average([m.loan_repayments for m in inputs.months])

    if loans and len(usable) == len(loans):
        return scheduled, "loan schedule"
    if scheduled == ZERO and recorded == ZERO:
        return None, ""
    if scheduled >= recorded:
        return scheduled, "loan schedule (some loans have no usable instalment)"
    return recorded, "recorded repayments"


class _Calculator:
    """One method per metric. Each returns a value or the reason it is missing."""

    def __init__(self, inputs: HealthInputs, config: HealthConfig):
        self.inputs = inputs
        self.config = config
        self.months = inputs.months
        self.count = len(inputs.months)
        self.revenue = sum((m.revenue for m in self.months), ZERO)
        self.expenses = sum((m.expenses for m in self.months), ZERO)
        self.repayments = sum((m.loan_repayments for m in self.months), ZERO)
        self.running_costs = self.expenses - self.repayments
        self.enough_months = self.count >= config.min_months
        self.currency = inputs.currency

    def run(self, rule: MetricRule, component: str) -> MetricResult:
        outcome = getattr(self, rule.key)()
        if isinstance(outcome, str):
            return MetricResult(rule, component, NOT_ASSESSED, detail=outcome)
        value, detail, evidence = outcome
        if value is None:
            # only used when records prove there was spending but no income at all
            return MetricResult(rule, component, ASSESSED, None, ZERO, detail, tuple(evidence))
        return MetricResult(
            rule,
            component,
            ASSESSED,
            round_to(value, "0.01"),
            scale(value, rule.zero_at, rule.full_at),
            detail,
            tuple(evidence),
        )

    def _cash(self, label: str, value: Decimal) -> Evidence:
        return Evidence(label, round_to(value, "0.01"), "money")

    def _need_months(self, number: int) -> str:
        return f"Needs at least {number} complete months of transactions, found {self.count}."

    def _halves(self) -> tuple[list[MonthRecord], list[MonthRecord]]:
        half = self.count // 2
        return list(self.months[-half * 2 : -half]), list(self.months[-half:])

    # cash flow

    def operating_cash_coverage(self):
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        if self.expenses == ZERO:
            return "No operating outflows are recorded, so coverage cannot be judged."
        value = self.revenue / self.expenses
        return (
            value,
            f"Operating inflows covered {round_to(value * HUNDRED, '0.1')}% of operating outflows.",
            [
                self._cash("Operating inflows", self.revenue),
                self._cash("Operating outflows", self.expenses),
            ],
        )

    def positive_cash_months(self):
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        good = sum(1 for m in self.months if m.inflow >= m.outflow)
        net = sum((m.inflow - m.outflow for m in self.months), ZERO)
        return (
            Decimal(good) / self.count * HUNDRED,
            f"Net cash was positive in {good} of {self.count} months.",
            [
                Evidence("Positive months", good, "count"),
                Evidence("Recorded months", self.count, "count"),
                self._cash("Net cash movement", net),
            ],
        )

    def cash_flow_volatility(self):
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        mean_revenue = self.revenue / self.count
        if mean_revenue == ZERO:
            return "No revenue is recorded to compare the swings against."
        spread = std_dev([m.revenue - m.expenses for m in self.months])
        value = spread / mean_revenue * HUNDRED
        return (
            value,
            f"Monthly operating cash flow typically moves by {round_to(value, '0.1')}% "
            "of average revenue.",
            [
                self._cash("Typical monthly swing", spread),
                self._cash("Average monthly revenue", mean_revenue),
            ],
        )

    def short_term_cover(self):
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        debt, _ = monthly_debt_service(self.inputs)
        if self.inputs.payables.invoice_count == 0 and debt is None:
            return "No supplier invoices or loan repayments are recorded."
        recent = self.months[-self.config.recent_months :]
        inflow = average([m.revenue for m in recent])
        running = average([m.expenses - m.loan_repayments - m.purchases for m in recent])
        needed = self.inputs.payables_due_soon + (debt or ZERO) + running
        if needed == ZERO:
            return "No short-term obligations are recorded."
        value = inflow / needed
        return (
            value,
            f"Recent monthly inflow is {round_to(value, '0.01')} times what is due "
            "over the next 30 days.",
            [
                self._cash("Recent average monthly inflow", inflow),
                self._cash(
                    "Supplier bills overdue or due in 30 days", self.inputs.payables_due_soon
                ),
                self._cash("Monthly loan instalments", debt or ZERO),
                self._cash("Recent average running costs", running),
            ],
        )

    # revenue

    def revenue_volatility(self):
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        mean = self.revenue / self.count
        if mean == ZERO:
            return self._no_revenue()
        spread = std_dev([m.revenue for m in self.months])
        value = spread / mean * HUNDRED
        return (
            value,
            f"Monthly revenue typically varies by {round_to(value, '0.1')}% around its average.",
            [
                self._cash("Average monthly revenue", mean),
                self._cash("Typical monthly variation", spread),
            ],
        )

    def _no_revenue(self):
        if self.expenses == ZERO:
            return "No revenue or operating expenses are recorded."
        return (
            None,
            f"No revenue is recorded in {self.count} months that do have expenses.",
            [
                self._cash("Revenue", ZERO),
                self._cash("Operating outflows", self.expenses),
            ],
        )

    def revenue_growth(self):
        if self.count < self.config.min_months_for_trend:
            return self._need_months(self.config.min_months_for_trend)
        earlier, later = self._halves()
        before = average([m.revenue for m in earlier])
        after = average([m.revenue for m in later])
        if before == ZERO:
            return "No revenue in the earlier months, so growth cannot be calculated."
        value = (after - before) / before * HUNDRED
        word = "rose" if value >= ZERO else "fell"
        return (
            value,
            f"Average monthly revenue {word} by {round_to(abs(value), '0.1')}% "
            "between the two halves of the period.",
            [
                self._cash(f"Average {earlier[0].period} to {earlier[-1].period}", before),
                self._cash(f"Average {later[0].period} to {later[-1].period}", after),
            ],
        )

    def revenue_months(self):
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        good = sum(1 for m in self.months if m.revenue > ZERO)
        if good == 0:
            return self._no_revenue()
        return (
            Decimal(good) / self.count * HUNDRED,
            f"Revenue was recorded in {good} of {self.count} months.",
            [
                Evidence("Months with revenue", good, "count"),
                Evidence("Recorded months", self.count, "count"),
            ],
        )

    # profitability

    def operating_margin(self):
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        if self.revenue == ZERO:
            return self._no_revenue()
        if self.running_costs == ZERO:
            return "No operating expenses are recorded, so the margin would be misleading."
        value = (self.revenue - self.running_costs) / self.revenue * HUNDRED
        return (
            value,
            f"The business kept {round_to(value, '0.1')}% of revenue after operating expenses."
            if value >= ZERO
            else f"Operating expenses exceeded revenue by {round_to(-value, '0.1')}% of revenue.",
            [
                self._cash("Revenue", self.revenue),
                self._cash("Expenses excluding loan repayments", self.running_costs),
                self._cash("Loan repayments (scored under debt)", self.repayments),
            ],
        )

    def expense_pressure(self):
        if self.count < self.config.min_months_for_trend:
            return self._need_months(self.config.min_months_for_trend)
        earlier, later = self._halves()
        ratios = []
        for part in (earlier, later):
            revenue = sum((m.revenue for m in part), ZERO)
            costs = sum((m.expenses - m.loan_repayments for m in part), ZERO)
            if revenue == ZERO or costs == ZERO:
                return "Revenue and expenses are needed in both halves of the period."
            ratios.append(costs / revenue * HUNDRED)
        change = ratios[1] - ratios[0]
        word = "rose" if change >= ZERO else "fell"
        return (
            change,
            f"Expenses as a share of revenue {word} from {round_to(ratios[0], '0.1')}% "
            f"to {round_to(ratios[1], '0.1')}%.",
            [
                Evidence("Earlier expense ratio", round_to(ratios[0], "0.1"), "percent"),
                Evidence("Later expense ratio", round_to(ratios[1], "0.1"), "percent"),
            ],
        )

    def profitable_months(self):
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        if self.running_costs == ZERO:
            return "No operating expenses are recorded."
        good = sum(1 for m in self.months if m.revenue >= m.expenses - m.loan_repayments)
        return (
            Decimal(good) / self.count * HUNDRED,
            f"{good} of {self.count} months were profitable before loan repayments.",
            [
                Evidence("Profitable months", good, "count"),
                Evidence("Recorded months", self.count, "count"),
            ],
        )

    # debt

    def debt_service_cover(self):
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        debt, source = monthly_debt_service(self.inputs)
        if not debt:
            return "No usable loan instalment or recorded repayment was found."
        surplus = (self.revenue - self.running_costs) / self.count
        value = surplus / debt
        return (
            value,
            f"The monthly operating surplus is {round_to(value, '0.01')} times the "
            "monthly loan repayment."
            if surplus > ZERO
            else "There is no operating surplus left to pay the monthly loan repayment.",
            [
                self._cash("Average monthly operating surplus", surplus),
                self._cash("Monthly loan repayment", debt),
                Evidence("Repayment figure taken from", source, "text"),
            ],
        )

    def debt_to_revenue(self):
        loans = open_loans(self.inputs)
        balances = [loan.outstanding for loan in loans if loan.outstanding is not None]
        if not balances:
            return "No open loan has an outstanding balance recorded."
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        if self.revenue == ZERO:
            return "No revenue is recorded to compare the debt against."
        total = sum(balances, ZERO)
        yearly = self.revenue / self.count * 12
        value = total / yearly * HUNDRED
        evidence = [
            self._cash("Outstanding loan balance", total),
            self._cash("Revenue at a yearly rate", yearly),
        ]
        if len(balances) < len(loans):
            evidence.append(
                Evidence("Loans without a recorded balance", len(loans) - len(balances), "count")
            )
        return (
            value,
            f"Outstanding loans equal {round_to(value, '0.1')}% of yearly revenue.",
            evidence,
        )

    def loans_in_trouble(self):
        known = [loan for loan in open_loans(self.inputs) if loan.status != "UNKNOWN"]
        if not known:
            return "No open loan with a known status is recorded."
        bad = sum(1 for loan in known if loan.status in {"OVERDUE", "DEFAULTED"})
        return (
            Decimal(bad) / len(known) * HUNDRED,
            f"{bad} of {len(known)} open loans are marked overdue or defaulted.",
            [
                Evidence("Overdue or defaulted loans", bad, "count"),
                Evidence("Open loans", len(known), "count"),
            ],
        )

    # invoices

    def _overdue_share(self, side: InvoiceSide, who: str):
        if side.invoice_count == 0:
            return f"No {who} invoices are recorded."
        value = side.overdue / side.outstanding * HUNDRED if side.outstanding > ZERO else ZERO
        return (
            value,
            f"{round_to(value, '0.1')}% of the open {who} balance is past its due date."
            if side.outstanding > ZERO
            else f"No {who} balance is outstanding.",
            [
                self._cash(f"Open {who} balance", side.outstanding),
                self._cash(f"Overdue {who} balance", side.overdue),
            ],
        )

    def overdue_receivables(self):
        return self._overdue_share(self.inputs.receivables, "customer")

    def overdue_payables(self):
        return self._overdue_share(self.inputs.payables, "supplier")

    def collection_delay(self):
        days = self.inputs.collection_delay_days
        if days is None:
            return "No customer payments against invoices are recorded in the period."
        rounded = round_to(abs(days), "0.1")
        text = (
            f"Invoices that were paid came in {rounded} days after the due date on average."
            if days > ZERO
            else f"Invoices that were paid came in {rounded} days before the due date on average."
        )
        return (
            days,
            text,
            [
                Evidence("Average delay", round_to(days, "0.1"), "days"),
                Evidence("Payments checked", self.inputs.collection_payments, "count"),
            ],
        )

    def payables_load(self):
        side = self.inputs.payables
        if side.invoice_count == 0:
            return "No supplier invoices are recorded."
        if not self.enough_months:
            return self._need_months(self.config.min_months)
        if self.expenses == ZERO:
            return "No operating outflows are recorded to compare payables against."
        monthly = self.expenses / self.count
        value = side.outstanding / monthly
        return (
            value,
            f"Open supplier bills equal {round_to(value, '0.01')} months of operating outflow.",
            [
                self._cash("Open supplier balance", side.outstanding),
                self._cash("Average monthly operating outflow", monthly),
            ],
        )

    # reliability

    def record_quality(self):
        quality = self.inputs.quality
        if quality.score is None:
            return "No financial records are available to check."
        return (
            quality.score,
            f"The data quality module scores these records {round_to(quality.score, '0.1')} "
            "out of 100.",
            [
                Evidence("Records checked", quality.records, "count"),
                Evidence("Missing details", quality.incomplete, "count"),
                Evidence("Possible duplicates", quality.duplicates, "count"),
                Evidence("Unreconciled transactions", quality.unreconciled, "count"),
            ],
        )

    def history_length(self):
        if self.inputs.quality.records == 0 and self.count == 0:
            return "No financial records are available."
        return (
            Decimal(self.count),
            f"{self.count} complete months of transactions are available out of "
            f"{self.config.window_months}.",
            [Evidence("Recorded months", self.count, "count")],
        )

    def record_coverage(self):
        if self.inputs.quality.records == 0 and self.count == 0:
            return "No financial records are available."
        present = {
            "transactions": self.count > 0,
            "customer invoices": self.inputs.receivables.invoice_count > 0,
            "supplier invoices": self.inputs.payables.invoice_count > 0,
        }
        found = [name for name, there in present.items() if there]
        missing = [name for name, there in present.items() if not there]
        text = f"{len(found)} of {len(present)} core record types are available."
        if missing:
            text += f" Missing: {', '.join(missing)}."
        return (
            Decimal(len(found)) / len(present) * HUNDRED,
            text,
            [Evidence("Available", ", ".join(found) or "none", "text")],
        )


def _score_component(rule: ComponentRule, calc: _Calculator) -> ComponentResult:
    metrics = tuple(calc.run(m, rule.key) for m in rule.metrics)
    usable = [m for m in metrics if m.score is not None]
    share = sum((m.rule.weight for m in usable), ZERO)
    if share < calc.config.min_component_evidence:
        return ComponentResult(rule, NOT_ASSESSED, metrics, evidence_share=share)
    score = sum((m.score * m.rule.weight for m in usable), ZERO) / share
    status = ASSESSED if share == Decimal("1") else PARTIAL
    return ComponentResult(rule, status, metrics, round_to(score, "0.1"), share)


def _withheld_reasons(
    components: list[ComponentResult], months: int, config: HealthConfig
) -> list[str]:
    reasons = []
    if months < config.min_months:
        reasons.append(
            f"At least {config.min_months} complete months of transactions are needed, "
            f"found {months}."
        )
    # good record keeping on its own must never produce a health score
    financial = [c for c in components if c.rule.key != RELIABILITY]
    total = sum((c.rule.weight for c in financial), ZERO)
    scored = sum((c.rule.weight for c in financial if c.score is not None), ZERO)
    if scored / total < config.min_overall_evidence:
        reasons.append("Too few financial components could be assessed from the available records.")
    return reasons


def _with_points(component: ComponentResult, total_weight: Decimal) -> ComponentResult:
    if component.score is None:
        return component
    effective = component.rule.weight / total_weight
    metrics = []
    for metric in component.metrics:
        if metric.score is None:
            metrics.append(metric)
            continue
        max_points = effective * metric.rule.weight / component.evidence_share * HUNDRED
        metrics.append(
            MetricResult(
                metric.rule,
                metric.component,
                metric.status,
                metric.value,
                metric.score,
                metric.detail,
                metric.evidence,
                round_to(max_points * metric.score / HUNDRED, "0.01"),
                round_to(max_points, "0.01"),
            )
        )
    return ComponentResult(
        component.rule,
        component.status,
        tuple(metrics),
        component.score,
        component.evidence_share,
        effective,
        round_to(component.score * effective, "0.01"),
    )


def _score_range(
    components: list[ComponentResult], overall: Decimal
) -> tuple[Decimal, Decimal]:
    earned = ZERO
    missing = ZERO
    for component in components:
        for metric in component.metrics:
            weight = component.rule.weight * metric.rule.weight
            if metric.score is None:
                missing += weight * HUNDRED
            else:
                earned += weight * metric.score
    if missing == ZERO:
        return overall, overall
    # the overall score adds rounded parts, so keep it inside the range
    lowest = min(round_to(earned, "0.1"), overall)
    highest = max(round_to(earned + missing, "0.1"), overall)
    return lowest, highest


def _pick_band(score: Decimal, lowest: Decimal, config: HealthConfig) -> tuple[str, str]:
    band = next(b for b in config.bands if score >= b.minimum)
    if band.minimum < config.positive_from:
        return band.key, band.label
    # a good category must still hold if the missing records turn out to be bad
    safe_band = next(b for b in config.bands if lowest >= b.minimum)
    if safe_band.minimum < config.positive_from:
        return "PROVISIONAL", "Provisional"
    return safe_band.key, safe_band.label


def _confidence(
    completeness: Decimal, months: int, quality: Decimal | None, all_assessed: bool
) -> str:
    good_quality = quality is not None and quality >= 75
    if all_assessed and completeness >= 85 and months >= 9 and good_quality:
        return "HIGH"
    if completeness >= 60 and months >= 6:
        return "MODERATE"
    return "LOW"


def make_fingerprint(inputs: HealthInputs, config: HealthConfig) -> str:
    """Same inputs and same rules always give the same value."""
    raw = f"{ENGINE_VERSION}|{asdict(config)!r}|{asdict(inputs)!r}"
    return hashlib.sha256(raw.encode()).hexdigest()[:32]


def assess(inputs: HealthInputs, config: HealthConfig = DEFAULT_CONFIG) -> HealthResult:
    calc = _Calculator(inputs, config)
    components = [_score_component(rule, calc) for rule in config.components]
    completeness = round_to(
        sum((c.rule.weight * c.evidence_share for c in components), ZERO) * HUNDRED, "0.1"
    )
    reasons = _withheld_reasons(components, calc.count, config)

    overall = lowest = highest = None
    band_key, band_label = "INSUFFICIENT_DATA", "Not enough data"
    confidence = "INSUFFICIENT_DATA"
    if not reasons:
        total = sum((c.rule.weight for c in components if c.score is not None), ZERO)
        components = [_with_points(c, total) for c in components]
        # add up the rounded contributions so the page and the total always agree
        overall = round_to(sum((c.contribution or ZERO for c in components), ZERO), "0.1")
        lowest, highest = _score_range(components, overall)
        band_key, band_label = _pick_band(overall, lowest, config)
        all_assessed = all(c.score is not None for c in components)
        confidence = _confidence(
            completeness, calc.count, inputs.quality.score, all_assessed
        )

    return HealthResult(
        engine_version=ENGINE_VERSION,
        config_version=config.version,
        fingerprint=make_fingerprint(inputs, config),
        overall_score=overall,
        band_key=band_key,
        band_label=band_label,
        completeness=completeness,
        confidence=confidence,
        components=tuple(components),
        withheld_reasons=tuple(reasons),
        lowest_score=lowest,
        highest_score=highest,
        metrics={m.rule.key: m for c in components for m in c.metrics},
    )
