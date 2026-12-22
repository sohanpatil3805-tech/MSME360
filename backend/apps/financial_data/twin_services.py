"""Collects records for the digital twin and builds its responses.

The records are only read. A scenario works on copies in memory and is never saved.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal
from typing import Any

from django.db.models import Sum
from django.db.models.functions import TruncMonth

from apps.businesses.models import Business
from apps.financial_data.analytics_services import (
    _shift_month,
    forecast_cashflow,
    forecast_revenue,
)
from apps.financial_data.cashflow_services import (
    NON_OPERATING_CREDIT_TYPES,
    NON_OPERATING_DEBIT_TYPES,
    _tx_qs,
)
from apps.financial_data.health_services import _evidence, _number
from apps.financial_data.models import TransactionDirection, TransactionType
from apps.financial_data.stress_services import (
    CATEGORY_LABELS,
    NO_BANK_BALANCE,
    FinancialPicture,
    assessment_basis,
    build_picture,
    has_records,
)
from apps.invoices.models import InvoicePayment, InvoicePaymentStatus, InvoiceType
from domain.engines import digital_twin as twin
from domain.engines import growth_advisor as growth
from domain.engines import stress_config as stress
from domain.engines.health import HealthInputs, HealthResult, assess
from domain.engines.stress_radar import ZERO, RadarResult, assess_stress, one_decimal
from domain.money import quantize_money

HORIZON_CODES = {3: "90d", 6: "6m", 12: "12m"}
SHARE_MONTHS = 6
LOWER_CONFIDENCE = {"HIGHER": "MODERATE", "MODERATE": "LOW", "LOW": "LOW"}

UTILITY_WORDS = {"UTILITIES", "UTILITY", "ELECTRICITY", "POWER", "WATER", "FUEL", "INTERNET"}
LOGISTICS_WORDS = {
    "LOGISTICS",
    "FREIGHT",
    "TRANSPORT",
    "TRANSPORTATION",
    "DELIVERY",
    "SHIPPING",
    "COURIER",
}

ASSUMPTIONS = [
    "The baseline is the existing cash flow forecast. It is split into cost lines by their share "
    "of the last 6 recorded months.",
    "Material purchases follow the revenue change. All other costs stay fixed unless you change "
    "them.",
    "A percentage for one cost line replaces the general percentage, it is not added to it. Loan "
    "repayments are never changed by it.",
    "A payment delay moves only the money customers pay against invoices. It is late, not lost.",
    "New loan money arrives in the first month and the first instalment is due a month later.",
    "Operating profit is revenue minus operating expenses, before loan repayments. Revenue is "
    "counted when money is received, like on the other pages.",
]

LIMITATIONS = [
    "These are hypothetical estimates, not real records and not predictions. Your transactions, "
    "invoices, loans and Credit Passport are not changed.",
    f"{NO_BANK_BALANCE} The results show how cash changes, not how much you will have.",
    "Material purchases stand in for cost of goods sold, which is not recorded.",
    "What customers owe and what you owe suppliers are today's balances, not forecasts. Only a "
    "payment delay changes them.",
    "Simulated scores are not a credit assessment.",
]


@dataclass(frozen=True)
class TwinContext:
    picture: FinancialPicture
    # every recorded month of the assessment period, split into lines
    months: list[twin.TwinMonth]
    share: Decimal
    horizon: int
    options: list[dict[str, Any]]
    baseline: twin.Baseline | None
    reason: str
    confidence_reason: str


def _cost_line(kind: str, category: str) -> str:
    if kind == TransactionType.PURCHASE:
        return twin.MATERIALS
    if kind == TransactionType.PAYROLL:
        return twin.SALARIES
    if kind == TransactionType.EXPENSE:
        words = set(re.split(r"[^A-Z]+", category.upper()))
        if words & LOGISTICS_WORDS:
            return twin.LOGISTICS
        if words & UTILITY_WORDS:
            return twin.UTILITIES
    return twin.OTHER


def _recorded_months(business: Business, inputs: HealthInputs) -> list[twin.TwinMonth]:
    """The months of the health assessment with their expenses split into lines."""
    rows = (
        _tx_qs(business, inputs.period_start, inputs.period_end)
        .filter(direction=TransactionDirection.DEBIT)
        .exclude(transaction_type__in=[*NON_OPERATING_DEBIT_TYPES, TransactionType.LOAN_REPAYMENT])
        .annotate(bucket=TruncMonth("transaction_date"))
        .values("bucket", "transaction_type", "category")
        .annotate(total=Sum("amount"))
        .order_by("bucket")
    )
    lines: dict[str, dict[str, Decimal]] = {}
    for row in rows:
        costs = lines.setdefault(row["bucket"].strftime("%Y-%m"), {})
        line = _cost_line(row["transaction_type"], row["category"])
        costs[line] = costs.get(line, ZERO) + row["total"]

    months = []
    for month in inputs.months:
        found = lines.get(month.period, {})
        costs = {line: quantize_money(found.get(line, ZERO)) for line in twin.COST_LINES}
        # keeps the total equal to the other pages down to the last paisa
        costs[twin.OTHER] += month.expenses - month.loan_repayments - sum(costs.values(), ZERO)
        months.append(
            twin.TwinMonth(
                period=month.period,
                revenue=month.revenue,
                receipts=month.revenue,
                costs=costs,
                other_inflow=month.inflow - month.revenue,
                loan_repayments=month.loan_repayments,
                non_operating=month.outflow - month.expenses,
            )
        )
    return months


def _credit_share(business: Business, inputs: HealthInputs) -> Decimal:
    paid = (
        InvoicePayment.objects.filter(
            business=business,
            invoice__invoice_type=InvoiceType.CUSTOMER_INVOICE,
            payment_date__gte=inputs.period_start,
            payment_date__lte=inputs.period_end,
        )
        .exclude(invoice__payment_status=InvoicePaymentStatus.CANCELLED)
        .aggregate(total=Sum("amount"))["total"]
    )
    return twin.credit_share(paid or ZERO, sum((m.revenue for m in inputs.months), ZERO))


def _options(recorded: int, usable: bool, reason: str) -> list[dict[str, Any]]:
    return [
        {
            "months": months,
            "available": usable and recorded >= months,
            "reason": reason
            if not usable
            else ""
            if recorded >= months
            else f"Needs {months} recorded months, found {recorded}.",
        }
        for months in twin.HORIZONS
    ]


def build_context(business: Business, as_of: date, horizon: int) -> TwinContext:
    picture = build_picture(business, as_of)
    health = picture.health
    months = _recorded_months(business, health)
    share = _credit_share(business, health)

    cash = forecast_cashflow(business, horizon=HORIZON_CODES[horizon], reference_date=as_of)
    usable = picture.inputs.radar.forecast is not None
    reason = picture.inputs.radar.forecast_reason
    if usable and not any(m.outflow or m.inflow for m in months[-SHARE_MONTHS:]):
        usable, reason = False, "No complete month with transactions is recorded yet."
    options = _options(len(cash["historical"]), usable, reason)
    chosen = next(o for o in options if o["months"] == horizon)
    if not chosen["available"]:
        return TwinContext(picture, months, share, horizon, options, None, chosen["reason"], "")

    sales = forecast_revenue(business, horizon=HORIZON_CODES[horizon], reference_date=as_of)
    debt = twin.existing_debt(health)
    history = [{**m.costs, "non_operating": m.non_operating} for m in months[-SHARE_MONTHS:]]
    projected = []
    for money, sale in zip(cash["forecast"], sales["forecast"], strict=True):
        inflow = Decimal(money["projected_inflow"])
        # both forecasts are separate, so revenue is kept within the money coming in
        revenue = min(Decimal(sale["predicted_revenue"]), inflow)
        costs, repayments, other = twin.split_costs(
            Decimal(money["projected_outflow"]), debt, history
        )
        projected.append(
            twin.TwinMonth(
                period=money["period"],
                revenue=revenue,
                receipts=revenue,
                costs=costs,
                other_inflow=inflow - revenue,
                loan_repayments=repayments,
                non_operating=other,
            )
        )
    confidence = cash["confidence"]
    confidence_reason = cash["confidence_reason"]
    if horizon > 6:
        confidence = LOWER_CONFIDENCE[confidence]
        confidence_reason += " Lowered one step because 12 months is far ahead."
    baseline = twin.Baseline(
        projection=twin.Projection(tuple(projected)),
        confidence=confidence,
        credit_share=share,
        receivables=(
            health.receivables.outstanding if health.receivables.invoice_count else None
        ),
        payables=health.payables.outstanding if health.payables.invoice_count else None,
    )
    return TwinContext(
        picture, months, share, horizon, options, baseline, "", confidence_reason
    )


def _money(value: Decimal | None) -> str | None:
    return None if value is None else str(quantize_money(value))


def _average(months: Iterable[twin.TwinMonth], name: str) -> Decimal | None:
    values = [getattr(m, name) for m in months]
    return sum(values, ZERO) / len(values) if values else None


def _line_totals(context: TwinContext) -> dict[str, Decimal]:
    return {
        line: sum((m.costs[line] for m in context.months[-SHARE_MONTHS:]), ZERO)
        for line in twin.COST_LINES
    }


def _month_data(month: twin.TwinMonth, running: Decimal) -> dict[str, Any]:
    return {
        "period": month.period,
        "revenue": _money(month.revenue),
        "expenses": _money(month.expenses),
        "operating_profit": _money(month.profit),
        "cash_inflow": _money(month.inflow),
        "cash_outflow": _money(month.outflow),
        "loan_repayments": _money(month.debt),
        "net_cash_flow": _money(month.net),
        "cumulative_net_cash_flow": _money(running),
    }


def _projection_data(projection: twin.Projection) -> dict[str, Any]:
    return {
        "months": [
            _month_data(m, total)
            for m, total in zip(projection.months, projection.running(), strict=True)
        ],
        "cash_needed": _money(projection.cash_needed),
        "received_after_period": _money(projection.deferred),
    }


def _availability(context: TwinContext) -> list[dict[str, Any]]:
    health = context.picture.health
    share = one_decimal(context.share * 100)
    rows = [
        (
            "transactions",
            "Monthly transactions",
            bool(context.months),
            f"{len(context.months)} of 12 complete months",
        ),
        (
            "forecast",
            "Cash flow forecast",
            context.baseline is not None,
            context.reason or f"{context.horizon} months",
        ),
        (
            "customer_invoices",
            "Customer invoices",
            health.receivables.invoice_count > 0,
            f"{share}% of revenue was paid against invoices"
            if context.share
            else "No invoice payments, so a payment delay cannot be simulated",
        ),
        (
            "supplier_invoices",
            "Supplier bills",
            health.payables.invoice_count > 0,
            f"{health.payables.invoice_count} recorded",
        ),
        ("loans", "Loans", bool(health.loans), f"{len(health.loans)} recorded"),
        ("cost_of_goods_sold", "Cost of goods sold", False, "Material purchases are used instead"),
        ("bank_balance", "Bank balance", False, "Not stored in MSME360"),
    ]
    return [
        {"key": key, "label": label, "available": there, "detail": detail}
        for key, label, there, detail in rows
    ]


def _shared(context: TwinContext) -> dict[str, Any]:
    baseline = context.baseline
    return {
        **assessment_basis(context.picture),
        "has_records": has_records(context.picture),
        "status": "READY" if baseline else "INSUFFICIENT_DATA",
        "reason": context.reason,
        "horizon_months": context.horizon,
        "confidence": baseline.confidence if baseline else None,
        "confidence_reason": context.confidence_reason,
        "assumptions": ASSUMPTIONS,
        "limitations": LIMITATIONS,
        "engine_version": twin.ENGINE_VERSION,
    }


def _score(value: Decimal | None, code: str, label: str) -> dict[str, Any]:
    return {"score": _number(value), "category": {"code": code, "label": label}}


def _health_score(result: HealthResult) -> dict[str, Any]:
    return _score(result.overall_score, result.band_key, result.band_label)


def _stress_score(result: RadarResult) -> dict[str, Any]:
    return _score(result.score, result.category, CATEGORY_LABELS[result.category])


def get_twin_baseline(
    business: Business, reference_date: date | None = None, horizon: int = 6
) -> dict[str, Any]:
    context = build_context(business, reference_date or date.today(), horizon)
    health = context.picture.health
    recent = context.months[-3:]
    totals = _line_totals(context)
    return {
        **_shared(context),
        "horizon_options": context.options,
        "data_availability": _availability(context),
        "recent_monthly_average": {
            "months": [m.period for m in recent],
            "revenue": _money(_average(recent, "revenue")),
            "expenses": _money(_average(recent, "expenses")),
            "operating_profit": _money(_average(recent, "profit")),
            "net_cash_flow": _money(_average(recent, "net")),
        },
        "balances": {
            "receivables": _money(
                health.receivables.outstanding if health.receivables.invoice_count else None
            ),
            "payables": _money(
                health.payables.outstanding if health.payables.invoice_count else None
            ),
            "monthly_loan_repayments": _money(twin.existing_debt(health) or None),
            "bank_balance": None,
        },
        "cost_lines": [
            {
                "key": line,
                "label": twin.LINE_LABELS[line],
                "available": totals[line] > ZERO,
                "monthly_average": (
                    _money(totals[line] / len(context.months[-SHARE_MONTHS:]))
                    if totals[line] > ZERO
                    else None
                ),
            }
            for line in twin.COST_LINES
        ],
        "payment_delay_available": context.share > ZERO,
        "current_scores": {
            "financial_health": _health_score(assess(health)),
            "business_stress": _stress_score(context.picture.radar),
        },
        "projection": (
            _projection_data(context.baseline.projection) if context.baseline else None
        ),
    }


def _comparison(row: twin.ComparisonRow, confidence: str) -> dict[str, Any]:
    known = row.baseline is not None
    return {
        "key": row.key,
        "label": row.label,
        "available": known,
        "baseline": _money(row.baseline),
        "scenario": _money(row.scenario),
        "difference": _money(row.difference),
        "difference_percent": _number(row.percent),
        "direction": row.direction,
        "effect": row.effect,
        "basis": row.basis,
        "confidence": confidence if known and row.basis == "FORECAST" else None,
    }


def _loan(
    plan: twin.LoanPlan | None, projection: twin.Projection | None
) -> dict[str, Any] | None:
    if plan is None:
        return None
    cover = twin.debt_cover(projection, plan.emi) if projection else None
    paid = projection.total("new_repayment") if projection else None
    return {
        "amount": _money(plan.loan.amount),
        "annual_interest_rate": float(plan.loan.annual_rate),
        "tenure_months": plan.loan.months,
        "repayment_frequency": "MONTHLY",
        "emi": _money(plan.emi),
        "total_interest": _money(plan.total_interest),
        "total_repayment": _money(plan.total_repayment),
        "final_instalment": _money(plan.instalments[-1].payment),
        "repaid_in_period": _money(paid),
        "debt_cover": _number(cover),
        "debt_pressure": twin.cover_level(cover),
        "note": "Hypothetical estimate. A lender may add fees and use another schedule.",
    }


def _health_impact(
    before: HealthResult, after: HealthResult, changed: bool
) -> dict[str, Any]:
    drivers = []
    components = []
    same_basis = True
    for old, new in zip(before.components, after.components, strict=True):
        components.append(
            {
                "key": old.rule.key,
                "title": old.rule.title,
                "baseline": _number(old.score),
                "scenario": _number(new.score),
            }
        )
        for metric, other in zip(old.metrics, new.metrics, strict=True):
            if (metric.score is None) != (other.score is None):
                same_basis = False
            if metric.score is None or other.score is None or metric.score == other.score:
                continue
            weight = old.rule.weight * metric.rule.weight
            drivers.append(((other.score - metric.score) * weight, metric, other))
    drivers.sort(key=lambda d: (-abs(d[0]), d[1].rule.key))
    known = before.overall_score is not None and after.overall_score is not None
    # a first loan adds a new part to the score, and that alone could raise it
    comparable = known and same_basis
    difference = after.overall_score - before.overall_score if comparable else None
    note = ""
    if known and not comparable:
        note = (
            "The scenario changes which parts can be scored, for example because there was no "
            "loan before. The two scores cannot be compared directly."
        )
    elif changed and difference == ZERO:
        note = (
            "The score does not move. Parts that are already at their lowest or highest value "
            "cannot go further, so look at the money figures instead."
        )
    return {
        "status": (
            "ESTIMATED" if comparable else "NOT_COMPARABLE" if known else "INSUFFICIENT_DATA"
        ),
        "baseline": _health_score(before),
        "scenario": _health_score(after),
        "difference": _number(difference),
        "components": components,
        "drivers": [
            {
                "key": metric.rule.key,
                "title": metric.rule.title,
                "effect": twin.BETTER if change > ZERO else twin.WORSE,
                "baseline_score": _number(metric.score),
                "scenario_score": _number(other.score),
                "explanation": other.detail,
            }
            for change, metric, other in drivers[:4]
        ],
        "method": "All recorded months of the last year are recalculated as if the scenario had "
        "applied to them. Unpaid supplier bills are assumed to grow with the costs. A higher "
        "score is better.",
        "note": note,
    }


def _stress_impact(before: RadarResult, after: RadarResult) -> dict[str, Any]:
    warning = (stress.MODERATE, stress.HIGH, stress.CRITICAL)
    changed = []
    for old in before.indicators:
        new = after.by_key[old.rule.key]
        if old.severity == new.severity or old.severity is None or new.severity is None:
            continue
        worse = stress.SEVERITIES.index(new.severity) > stress.SEVERITIES.index(old.severity)
        changed.append(
            {
                "key": old.rule.key,
                "title": old.rule.title,
                "baseline_severity": old.severity,
                "scenario_severity": new.severity,
                "effect": twin.WORSE if worse else twin.BETTER,
                "new_warning": new.severity in warning and old.severity not in warning,
                "explanation": new.explanation,
            }
        )
    known = before.score is not None and after.score is not None
    return {
        "status": "ESTIMATED" if known else "INSUFFICIENT_DATA",
        "baseline": _stress_score(before),
        "scenario": _stress_score(after),
        "difference": _number(after.score - before.score) if known else None,
        "changed_indicators": changed,
        "method": "The last 3 complete months are recalculated under the scenario and compared "
        "with the real 3 months before. A higher score is worse.",
    }


def _not_applied(context: TwinContext, scenario: twin.Scenario) -> list[str]:
    notes = []
    totals = _line_totals(context)
    for line, change in scenario.line_percents.items():
        if change and totals[line] <= ZERO:
            notes.append(
                f"{twin.LINE_LABELS[line]}: no such costs are recorded in the last 6 months, so "
                "the change has no effect."
            )
    if scenario.delay_days and not context.share:
        notes.append(
            "Payment delay: no customer payments against invoices are recorded, so there is "
            "nothing to delay."
        )
    return notes


def _scenario_data(scenario: twin.Scenario) -> dict[str, Any]:
    return {
        "revenue_change_percent": float(scenario.revenue_percent),
        "expense_change_percent": float(scenario.expense_percent),
        "cost_changes": {k: float(v) for k, v in scenario.line_percents.items()},
        "payment_delay_days": scenario.delay_days,
        "has_new_loan": scenario.loan is not None,
        "is_baseline": scenario.is_baseline(),
    }


def advice_data(item: growth.Advice) -> dict[str, Any]:
    return {
        "code": item.code,
        "area": item.area,
        "kind": item.kind,
        "title": item.title,
        "description": item.description,
        "reason": item.reason,
        "expected_direction": item.direction,
        "priority": item.priority,
        "suggested_action": item.action,
        "confidence": item.confidence,
        "metric": _evidence((item.metric,))[0],
        "evidence": _evidence(item.evidence),
    }


def _sales_changes(
    business: Business, end: date
) -> tuple[tuple[growth.SalesChange, ...], tuple[growth.SalesChange, ...]]:
    """Receipts of the last 3 complete months and the 3 before, by category and customer."""
    recent_from = date(*_shift_month(end.year, end.month, -2), 1)
    previous_from = date(*_shift_month(end.year, end.month, -5), 1)
    rows = (
        _tx_qs(business, previous_from, end)
        .filter(direction=TransactionDirection.CREDIT)
        .exclude(transaction_type__in=NON_OPERATING_CREDIT_TYPES)
        .annotate(bucket=TruncMonth("transaction_date"))
        .values("bucket", "category", "customer_id", "customer__name")
        .annotate(total=Sum("amount"))
        .order_by("category", "customer_id", "bucket")
    )
    categories: dict[str, list[Any]] = {}
    customers: dict[Any, list[Any]] = {}
    for row in rows:
        index = 1 if row["bucket"].strftime("%Y-%m") >= recent_from.strftime("%Y-%m") else 2
        categories.setdefault(row["category"], [row["category"], ZERO, ZERO])[index] += row[
            "total"
        ]
        if row["customer_id"]:
            customers.setdefault(row["customer_id"], [row["customer__name"], ZERO, ZERO])[
                index
            ] += row["total"]
    return (
        tuple(growth.SalesChange(*c) for c in categories.values()),
        tuple(growth.SalesChange(*c) for c in customers.values()),
    )


def growth_inputs(
    business: Business, picture: FinancialPicture, months: list[twin.TwinMonth]
) -> growth.GrowthInputs:
    radar = picture.inputs.radar
    categories, customers = (), ()
    if radar.recent and radar.previous:
        categories, customers = _sales_changes(business, picture.health.period_end)
    return growth.GrowthInputs(
        health=picture.health,
        health_result=assess(picture.health),
        rescue=picture.inputs,
        radar=picture.radar,
        months=tuple(months[-3:]) if radar.recent else (),
        sales_categories=categories,
        customers=customers,
    )


def recorded_months(business: Business, picture: FinancialPicture) -> list[twin.TwinMonth]:
    return _recorded_months(business, picture.health)


def simulate(
    business: Business,
    scenario: twin.Scenario,
    horizon: int,
    reference_date: date | None = None,
) -> dict[str, Any]:
    context = build_context(business, reference_date or date.today(), horizon)
    picture, baseline = context.picture, context.baseline
    plan = twin.plan_loan(scenario.loan) if scenario.loan else None
    result = (
        twin.apply_scenario(baseline.projection.months, scenario, context.share, plan)
        if baseline
        else None
    )

    actual = growth_inputs(business, picture, context.months)
    health = twin.simulate_health(
        picture.health, context.months, scenario, context.share, plan
    )
    radar_inputs = twin.simulate_radar(
        picture.inputs.radar,
        picture.health.collection_delay_days,
        context.months,
        scenario,
        context.share,
        plan,
        twin.Projection(result.months) if result else None,
    )
    changed = replace(
        actual,
        health=health,
        health_result=assess(health),
        rescue=replace(picture.inputs, radar=radar_inputs),
        radar=assess_stress(radar_inputs),
        months=twin.apply_scenario(actual.months, scenario, context.share).months,
    )
    advice = growth.changed_advice(growth.advise(actual), growth.advise(changed))

    return {
        **_shared(context),
        "scenario": _scenario_data(scenario),
        "not_applied": _not_applied(context, scenario),
        "comparison": (
            [_comparison(r, baseline.confidence) for r in twin.compare(baseline, result)]
            if baseline
            else []
        ),
        "projection": (
            {
                "baseline": _projection_data(baseline.projection),
                "scenario": _projection_data(result),
            }
            if baseline
            else None
        ),
        "contributions": (
            [
                {
                    "key": c.key,
                    "label": c.label,
                    "net_cash_effect": _money(c.net_cash),
                    "profit_effect": _money(c.profit),
                    "explanation": c.explanation,
                }
                for c in twin.contributions(baseline, scenario, plan)
            ]
            if baseline
            else []
        ),
        "warnings": (
            [
                {
                    "code": w.code,
                    "title": w.title,
                    "severity": w.severity,
                    "explanation": w.explanation,
                }
                for w in twin.find_warnings(baseline, result, plan)
            ]
            if baseline
            else []
        ),
        "loan": _loan(plan, result),
        "score_impact": {
            "financial_health": _health_impact(
                actual.health_result, changed.health_result, not scenario.is_baseline()
            ),
            "business_stress": _stress_impact(actual.radar, changed.radar),
        },
        "advice": [advice_data(item) for item in advice],
    }
