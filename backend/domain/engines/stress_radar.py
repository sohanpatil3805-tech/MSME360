"""Early warning checks on business records. Pure Python, fixed rules, no AI model.

A higher score means more stress, the opposite of the financial health score.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal

from domain.engines import stress_config as config
from domain.engines.health import Evidence
from domain.engines.stress_config import (
    CRITICAL,
    HEALTHY,
    HIGH,
    MODERATE,
    SEVERITIES,
    SEVERITY_POINTS,
    IndicatorRule,
)

ENGINE_VERSION = "stress-radar-1.0.0"
ZERO = Decimal("0")
HUNDRED = Decimal("100")

ASSESSED = "ASSESSED"
INSUFFICIENT_DATA = "INSUFFICIENT_DATA"
UNAVAILABLE = "UNAVAILABLE"

LAST_3 = "Last 3 months"
BEFORE_3 = "3 months before"
DAYS_AGO = "90 days ago"

NO_RECENT = "Transactions are needed in each of the last 3 complete months."
NO_PREVIOUS = "Transactions are needed in each of the last 6 complete months to compare them."


@dataclass(frozen=True)
class PeriodTotals:
    revenue: Decimal
    expenses: Decimal
    inflow: Decimal
    outflow: Decimal


@dataclass(frozen=True)
class Balance:
    outstanding: Decimal
    overdue: Decimal


@dataclass(frozen=True)
class Delay:
    average: Decimal
    paid_average: Decimal | None
    open_average: Decimal | None


@dataclass(frozen=True)
class Forecast:
    inflow: Decimal
    outflow: Decimal
    confidence: str


@dataclass(frozen=True)
class RadarInputs:
    """None means the records are not enough to work the number out."""

    recent: PeriodTotals | None = None
    previous: PeriodTotals | None = None
    customer_invoices: int = 0
    supplier_invoices: int = 0
    receivables: Balance = Balance(ZERO, ZERO)
    payables: Balance = Balance(ZERO, ZERO)
    receivables_before: Balance | None = None
    payables_before: Balance | None = None
    # customer invoices not due yet or at most 90 days overdue
    collectable: Decimal = ZERO
    delay: Delay | None = None
    delay_before: Delay | None = None
    top_customer: str = ""
    top_customer_share: Decimal | None = None
    top_customer_amount: Decimal = ZERO
    forecast: Forecast | None = None
    forecast_reason: str = ""


@dataclass(frozen=True)
class Comparison:
    current_label: str
    current: Decimal
    previous_label: str
    previous: Decimal
    unit: str


@dataclass(frozen=True)
class IndicatorResult:
    rule: IndicatorRule
    status: str
    explanation: str
    severity: str | None = None
    value: Decimal | None = None
    comparison: Comparison | None = None
    evidence: tuple[Evidence, ...] = ()
    contribution: Decimal | None = None


@dataclass(frozen=True)
class RadarResult:
    indicators: tuple[IndicatorResult, ...]
    coverage: Decimal
    score: Decimal | None = None
    category: str = INSUFFICIENT_DATA
    raised_by_floor: bool = False
    by_key: dict[str, IndicatorResult] = field(default_factory=dict)

    def count(self, severity: str) -> int:
        return sum(1 for item in self.indicators if item.severity == severity)


def one_decimal(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


def percent(part: Decimal, whole: Decimal) -> Decimal | None:
    return one_decimal(part / whole * HUNDRED) if whole > ZERO else None


def severity_for(value: Decimal, thresholds: tuple[Decimal, ...]) -> str:
    passed = sum(1 for limit in thresholds if value >= limit)
    return SEVERITIES[passed]


def _worse(severity: str) -> str:
    return SEVERITIES[min(SEVERITIES.index(severity) + 1, len(SEVERITIES) - 1)]


def _missing(key: str, reason: str, status: str = INSUFFICIENT_DATA) -> IndicatorResult:
    return IndicatorResult(config.RULES[key], status, reason)


def _money(label: str, value: Decimal) -> Evidence:
    return Evidence(label, value, "money")


def _revenue(data: RadarInputs) -> IndicatorResult:
    key = config.REVENUE_DECLINE
    if data.recent is None or data.previous is None:
        return _missing(key, NO_PREVIOUS)
    change = percent(data.recent.revenue - data.previous.revenue, data.previous.revenue)
    if change is None:
        return _missing(key, "No revenue was recorded in the earlier 3 months to compare with.")
    word = "fell" if change < ZERO else "rose"
    text = f"Revenue {word} {abs(change)}% compared with the 3 months before."
    if change == ZERO:
        text = "Revenue stayed the same as in the 3 months before."
    return IndicatorResult(
        config.RULES[key],
        ASSESSED,
        text,
        severity_for(-change, config.RULES[key].thresholds),
        change,
        Comparison(LAST_3, data.recent.revenue, BEFORE_3, data.previous.revenue, "money"),
        (
            _money("Revenue, last 3 months", data.recent.revenue),
            _money("Revenue, 3 months before", data.previous.revenue),
        ),
    )


def _expenses(data: RadarInputs) -> IndicatorResult:
    key = config.EXPENSE_GROWTH
    if data.recent is None or data.previous is None:
        return _missing(key, NO_PREVIOUS)
    change = percent(data.recent.expenses - data.previous.expenses, data.previous.expenses)
    if change is None:
        return _missing(key, "No expenses were recorded in the earlier 3 months to compare with.")
    severity = severity_for(change, config.RULES[key].thresholds)
    word = "fell" if change < ZERO else "rose"
    text = f"Expenses {word} {abs(change)}% compared with the 3 months before."
    revenue_change = percent(data.recent.revenue - data.previous.revenue, data.previous.revenue)
    if severity != HEALTHY and revenue_change is not None and revenue_change >= change:
        severity = HEALTHY
        text += f" Revenue rose {revenue_change}%, so the costs grew with the business."
    return IndicatorResult(
        config.RULES[key],
        ASSESSED,
        text,
        severity,
        change,
        Comparison(LAST_3, data.recent.expenses, BEFORE_3, data.previous.expenses, "money"),
        (
            _money("Expenses, last 3 months", data.recent.expenses),
            _money("Expenses, 3 months before", data.previous.expenses),
        ),
    )


def _shortfall(inflow: Decimal, outflow: Decimal) -> Decimal | None:
    gap = percent(outflow - inflow, outflow)
    return None if gap is None else max(gap, ZERO)


def _cash_flow(data: RadarInputs) -> IndicatorResult:
    key = config.NEGATIVE_CASH_FLOW
    if data.recent is None:
        return _missing(key, NO_RECENT)
    value = _shortfall(data.recent.inflow, data.recent.outflow)
    if value is None:
        return _missing(key, "No money going out was recorded in the last 3 months.")
    before = _shortfall(data.previous.inflow, data.previous.outflow) if data.previous else None
    text = (
        f"{value}% of the money that went out was not covered by money coming in."
        if value > ZERO
        else "Money coming in covered all the money that went out."
    )
    return IndicatorResult(
        config.RULES[key],
        ASSESSED,
        text,
        severity_for(value, config.RULES[key].thresholds),
        value,
        None if before is None else Comparison(LAST_3, value, BEFORE_3, before, "percent"),
        (
            _money("Money in, last 3 months", data.recent.inflow),
            _money("Money out, last 3 months", data.recent.outflow),
            _money("Net movement", data.recent.inflow - data.recent.outflow),
        ),
    )


def _balance_indicator(
    key: str,
    data: RadarInputs,
    label: str,
    now: Decimal,
    before: Decimal | None,
    invoice_count: int,
) -> IndicatorResult:
    if invoice_count == 0:
        return _missing(key, "No invoices of this kind are recorded.")
    if data.recent is None:
        return _missing(key, NO_RECENT)
    value = percent(now, data.recent.inflow)
    if value is None:
        return _missing(key, "No money received in the last 3 months to compare the amount with.")
    severity = severity_for(value, config.RULES[key].thresholds)
    text = f"{label} equal {value}% of the money received in the last 3 months."
    evidence = [_money(label, now), _money("Money in, last 3 months", data.recent.inflow)]
    comparison = None
    if before is None:
        text += " The balance 90 days ago could not be worked out from the records."
    else:
        evidence.append(_money(f"{label} 90 days ago", before))
        comparison = Comparison("Now", now, DAYS_AGO, before, "money")
        if now > before:
            text += " They are higher than 90 days ago."
        elif now < before:
            text += " They are lower than 90 days ago."
        grown = now > before and (
            before == ZERO or percent(now - before, before) >= config.GROWTH_STEP_PERCENT
        )
        if grown and severity not in (HEALTHY, CRITICAL):
            severity = _worse(severity)
            text += " The rise is 25% or more, so this is rated one level worse."
    return IndicatorResult(
        config.RULES[key], ASSESSED, text, severity, value, comparison, tuple(evidence)
    )


def _overdue(data: RadarInputs) -> IndicatorResult:
    before = data.receivables_before
    return _balance_indicator(
        config.OVERDUE_RECEIVABLES,
        data,
        "Overdue customer invoices",
        data.receivables.overdue,
        None if before is None else before.overdue,
        data.customer_invoices,
    )


def _payables(data: RadarInputs) -> IndicatorResult:
    before = data.payables_before
    return _balance_indicator(
        config.PAYABLE_PRESSURE,
        data,
        "Unpaid supplier bills",
        data.payables.outstanding,
        None if before is None else before.outstanding,
        data.supplier_invoices,
    )


def _delays(data: RadarInputs) -> IndicatorResult:
    key = config.PAYMENT_DELAYS
    if data.delay is None:
        return _missing(key, "No recent customer payments or overdue invoices are recorded.")
    evidence = []
    if data.delay.paid_average is not None:
        evidence.append(Evidence("Days late on paid amounts", data.delay.paid_average, "days"))
    if data.delay.open_average is not None:
        evidence.append(Evidence("Days late on unpaid amounts", data.delay.open_average, "days"))
    return IndicatorResult(
        config.RULES[key],
        ASSESSED,
        f"Customers are {data.delay.average} days late on average, weighted by amount.",
        severity_for(data.delay.average, config.RULES[key].thresholds),
        data.delay.average,
        None
        if data.delay_before is None
        else Comparison("Now", data.delay.average, DAYS_AGO, data.delay_before.average, "days"),
        tuple(evidence),
    )


def _concentration(data: RadarInputs) -> IndicatorResult:
    key = config.CUSTOMER_CONCENTRATION
    share = data.top_customer_share
    if share is None:
        return _missing(key, "At least 5 receipts linked to customers are needed.")
    return IndicatorResult(
        config.RULES[key],
        ASSESSED,
        f"{data.top_customer} brought in {share}% of the receipts linked to customers.",
        severity_for(share, config.RULES[key].thresholds),
        share,
        evidence=(
            Evidence("Largest customer", data.top_customer, "text"),
            _money("Received from this customer", data.top_customer_amount),
        ),
    )


def _working_capital(data: RadarInputs) -> IndicatorResult:
    key = config.WORKING_CAPITAL
    if data.customer_invoices == 0 or data.supplier_invoices == 0:
        return _missing(key, "Both customer invoices and supplier bills are needed.")
    owed = data.payables.outstanding
    value = percent(owed, owed + data.collectable) or ZERO
    text = (
        "More is owed to suppliers than is likely to come in from customers."
        if owed > data.collectable
        else "Customer invoices that are likely to be paid cover the supplier bills."
    )
    return IndicatorResult(
        config.RULES[key],
        ASSESSED,
        text,
        severity_for(value, config.RULES[key].thresholds),
        value,
        evidence=(
            _money("Unpaid supplier bills", owed),
            _money("Customer invoices up to 90 days overdue", data.collectable),
        ),
    )


def _forecast(data: RadarInputs) -> IndicatorResult:
    key = config.FORECAST_SHORTFALL
    if data.forecast is None:
        return _missing(key, data.forecast_reason or "No forecast is available.")
    value = _shortfall(data.forecast.inflow, data.forecast.outflow)
    if value is None:
        return _missing(key, "The forecast has no money going out.")
    severity = severity_for(value, config.RULES[key].thresholds)
    text = (
        f"The forecast shows {value}% of money out not covered by money in over 3 months."
        if value > ZERO
        else "The forecast shows money in covering money out over the next 3 months."
    )
    actual = _shortfall(data.recent.inflow, data.recent.outflow) if data.recent else None
    if data.forecast.confidence == "LOW" and severity == CRITICAL:
        severity = HIGH
        text += " The forecast has low confidence, so this is rated High at most."
    return IndicatorResult(
        config.RULES[key],
        ASSESSED,
        text,
        severity,
        value,
        None
        if actual is None
        else Comparison("Next 3 months, forecast", value, "Last 3 months", actual, "percent"),
        (
            _money("Projected money in", data.forecast.inflow),
            _money("Projected money out", data.forecast.outflow),
            _money("Projected net movement", data.forecast.inflow - data.forecast.outflow),
            Evidence("Forecast confidence", data.forecast.confidence.capitalize(), "text"),
        ),
    )


def assess_stress(data: RadarInputs) -> RadarResult:
    found = {
        item.rule.key: item
        for item in (
            _revenue(data),
            _expenses(data),
            _cash_flow(data),
            _missing(
                config.CASH_RESERVES,
                "The bank balance is not stored, so cash reserves cannot be checked.",
                UNAVAILABLE,
            ),
            _overdue(data),
            _payables(data),
            _delays(data),
            _concentration(data),
            _working_capital(data),
            _forecast(data),
        )
    }
    assessed_weight = sum(
        (item.rule.weight for item in found.values() if item.severity is not None), ZERO
    )
    coverage = assessed_weight / HUNDRED
    if coverage < config.MINIMUM_COVERAGE:
        return RadarResult(tuple(found.values()), coverage, by_key=found)

    total = ZERO
    results = []
    for item in found.values():
        if item.severity is None:
            results.append(item)
            continue
        points = SEVERITY_POINTS[item.severity] * item.rule.weight / assessed_weight
        total += points
        results.append(IndicatorResult(**{**item.__dict__, "contribution": one_decimal(points)}))
    score = one_decimal(total)
    category = next(name for name, minimum in config.CATEGORY_MINIMUMS if score >= minimum)

    critical = sum(1 for item in results if item.severity == CRITICAL)
    floor = next((name for count, name in config.CRITICAL_FLOORS if critical >= count), HEALTHY)
    raised = SEVERITIES.index(floor) > SEVERITIES.index(category)
    return RadarResult(
        tuple(results),
        coverage,
        score,
        floor if raised else category,
        raised,
        {item.rule.key: item for item in results},
    )


def main_factors(result: RadarResult, limit: int = 3) -> list[IndicatorResult]:
    """The indicators that added most to the score, healthy and low ones are left out."""
    serious = [i for i in result.indicators if i.severity in (MODERATE, HIGH, CRITICAL)]
    serious.sort(key=lambda i: (-SEVERITY_POINTS[i.severity] * i.rule.weight, i.rule.key))
    return serious[:limit]
