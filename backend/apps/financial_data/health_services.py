"""Collects a business's records for the financial health engine and shapes the response.

The totals come from the Phase 15, 16 and 17 services. Only numbers those services do not
provide are queried here. Nothing is saved, so the same records always give the same result.
"""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from django.db.models import Q, Sum
from django.db.models.functions import TruncMonth

from apps.businesses.models import Business
from apps.financial_data.analytics_services import _shift_month, get_analytics_overview
from apps.financial_data.cashflow_services import (
    NON_OPERATING_DEBIT_TYPES,
    _tx_qs,
    get_cashflow_indicators,
    get_payables_summary,
    get_receivables_summary,
)
from apps.financial_data.models import LoanLiability, TransactionDirection, TransactionType
from apps.financial_data.quality_services import compute_quality_state
from apps.invoices.models import Invoice, InvoicePayment, InvoicePaymentStatus, InvoiceType
from domain.engines import health_insights as insights
from domain.engines.health import (
    ZERO,
    Evidence,
    HealthInputs,
    HealthResult,
    InvoiceSide,
    LoanRecord,
    MetricResult,
    MonthRecord,
    QualityInput,
    assess,
)
from domain.engines.health_config import CASH_FLOW, DEFAULT_CONFIG, INVOICES
from domain.money import quantize_money

DISCLAIMER = (
    "This is a rule-based self-assessment for the business owner. It is not a credit bureau "
    "score, it has not been validated against lender data and it does not predict approval "
    "or default."
)

# Phase 16 indicators shown here as well. The others have a closer match in the engine.
REUSED_INDICATORS = {
    "NEGATIVE_NET_CASH_FLOW": CASH_FLOW,
    "HIGH_OVERDUE_RECEIVABLES": INVOICES,
    "CUSTOMER_CONCENTRATION_RISK": INVOICES,
}


def assessment_window(as_of: date, months: int) -> tuple[date, date]:
    """Whole calendar months only. A half-finished month would look like a revenue drop."""
    tomorrow = as_of + timedelta(days=1)
    end = as_of if tomorrow.day == 1 else as_of.replace(day=1) - timedelta(days=1)
    year, month = _shift_month(end.year, end.month, -(months - 1))
    return date(year, month, 1), end


def _month_records(
    business: Business, start: date, end: date, as_of: date
) -> tuple[MonthRecord, ...]:
    overview = get_analytics_overview(
        business, date_from=start.isoformat(), date_to=end.isoformat(), reference_date=as_of
    )
    rows = (
        _tx_qs(business, start, end)
        .filter(direction=TransactionDirection.DEBIT)
        .annotate(bucket=TruncMonth("transaction_date"))
        .values("bucket")
        .annotate(
            repayments=Sum("amount", filter=Q(transaction_type=TransactionType.LOAN_REPAYMENT)),
            purchases=Sum("amount", filter=Q(transaction_type=TransactionType.PURCHASE)),
        )
        .order_by("bucket")
    )
    split = {row["bucket"].strftime("%Y-%m"): row for row in rows}

    records = []
    for row in overview["monthly_series"]:
        extra = split.get(row["period"], {})
        records.append(
            MonthRecord(
                period=row["period"],
                inflow=Decimal(row["inflow"]),
                outflow=Decimal(row["outflow"]),
                revenue=Decimal(row["revenue"]),
                expenses=Decimal(row["expenses"]),
                loan_repayments=quantize_money(extra.get("repayments") or ZERO),
                purchases=quantize_money(extra.get("purchases") or ZERO),
            )
        )
    return tuple(records)


def _collection_delay(business: Business, start: date, end: date) -> tuple[Decimal | None, int]:
    payments = (
        InvoicePayment.objects.filter(
            business=business,
            invoice__invoice_type=InvoiceType.CUSTOMER_INVOICE,
            payment_date__gte=start,
            payment_date__lte=end,
        )
        .exclude(invoice__payment_status=InvoicePaymentStatus.CANCELLED)
        .values_list("amount", "payment_date", "invoice__due_date")
    )
    total = ZERO
    weighted = ZERO
    count = 0
    for amount, paid_on, due_on in payments:
        total += amount
        weighted += amount * (paid_on - due_on).days
        count += 1
    if total == ZERO:
        return None, 0
    return (weighted / total).quantize(Decimal("0.01")), count


def _side(summary: dict[str, Any]) -> InvoiceSide:
    return InvoiceSide(
        invoice_count=summary["invoice_count"],
        outstanding=Decimal(summary["total_outstanding"]),
        overdue=Decimal(summary["overdue_amount"]),
    )


def collect_inputs(business: Business, as_of: date) -> HealthInputs:
    start, end = assessment_window(as_of, DEFAULT_CONFIG.window_months)
    delay, payment_count = _collection_delay(business, start, end)
    due_soon = (
        Invoice.objects.filter(
            business=business,
            invoice_type=InvoiceType.SUPPLIER_INVOICE,
            due_date__lte=as_of + timedelta(days=30),
        )
        .exclude(payment_status__in=[InvoicePaymentStatus.CANCELLED, InvoicePaymentStatus.PAID])
        .aggregate(total=Sum("outstanding_amount"))["total"]
    )
    loans = LoanLiability.objects.filter(business=business).order_by("created_at", "id")
    quality = compute_quality_state(business)["summary"]
    score = quality["overall_score"]
    # loan repayments are scored under debt, so they are left out of the cost list
    top_expenses = (
        _tx_qs(business, start, end)
        .filter(direction=TransactionDirection.DEBIT)
        .exclude(transaction_type__in=[*NON_OPERATING_DEBIT_TYPES, TransactionType.LOAN_REPAYMENT])
        .values("category")
        .annotate(total=Sum("amount"))
        .order_by("-total", "category")[:3]
    )

    return HealthInputs(
        currency=business.preferred_currency or "INR",
        period_start=start,
        period_end=end,
        as_of=as_of,
        months=_month_records(business, start, end, as_of),
        receivables=_side(get_receivables_summary(business, as_of)),
        payables=_side(get_payables_summary(business, as_of)),
        payables_due_soon=quantize_money(due_soon or ZERO),
        collection_delay_days=delay,
        collection_payments=payment_count,
        loans=tuple(
            LoanRecord(
                status=loan.loan_status,
                outstanding=loan.outstanding_amount,
                instalment=loan.emi_amount,
                frequency=loan.repayment_frequency,
            )
            for loan in loans
        ),
        quality=QualityInput(
            score=None if score is None else Decimal(str(score)),
            records=quality["total_records_analysed"],
            incomplete=quality["missing_or_incomplete"],
            duplicates=quality["potential_duplicates"],
            unreconciled=quality["unreconciled_transactions"],
        ),
        top_expenses=tuple(
            (row["category"].replace("_", " ").capitalize(), quantize_money(row["total"]))
            for row in top_expenses
        ),
    )


def _reused_indicators(business: Business, as_of: date) -> tuple[insights.RiskIndicator, ...]:
    found = []
    for item in get_cashflow_indicators(business, reference_date=as_of):
        component = REUSED_INDICATORS.get(item["code"])
        if component is None:
            continue
        explanation = item["explanation"]
        values = dict(item["supporting_values"])
        if item["code"] == "CUSTOMER_CONCENTRATION_RISK":
            # the customer's name stays on the cash flow page
            values.pop("customer", None)
            explanation = (
                f"One customer owes {values['exposure_percent']}% of all outstanding receivables."
            )
        evidence = tuple(
            Evidence(
                key.replace("_", " ").capitalize(),
                Decimal(str(value)),
                "percent" if key.endswith("percent") else "money",
            )
            for key, value in values.items()
        )
        found.append(
            insights.RiskIndicator(
                item["code"],
                item["title"],
                item["severity"],
                component,
                explanation,
                evidence,
                item["date_range"]["date_from"],
                item["date_range"]["date_to"],
                item["recommended_action"],
            )
        )
    return tuple(found)


def _number(value: Decimal | None) -> float | None:
    return None if value is None else float(value)


def _evidence(items: tuple[Evidence, ...]) -> list[dict[str, Any]]:
    rows = []
    for item in items:
        value = item.value
        if isinstance(value, Decimal):
            # money stays an exact string like in the other endpoints
            value = str(quantize_money(value)) if item.unit == "money" else float(value)
        rows.append({"label": item.label, "value": value, "unit": item.unit})
    return rows


def _metric(metric: MetricResult) -> dict[str, Any]:
    return {
        "key": metric.rule.key,
        "title": metric.rule.title,
        "status": metric.status,
        "value": _number(metric.value),
        "unit": metric.rule.unit,
        "score": _number(metric.score),
        "weight_percent": float(metric.rule.weight * 100),
        "scores_zero_at": float(metric.rule.zero_at),
        "scores_full_at": float(metric.rule.full_at),
        "formula": metric.rule.formula,
        "explanation": metric.detail,
        "points": _number(metric.points),
        "max_points": _number(metric.max_points),
        "evidence": _evidence(metric.evidence),
    }


def _factor(metric: MetricResult) -> dict[str, Any]:
    return {
        "metric": metric.rule.key,
        "component": metric.component,
        "title": metric.rule.title,
        "score": _number(metric.score),
        "points": _number(metric.points),
        "max_points": _number(metric.max_points),
        "explanation": metric.detail,
        "evidence": _evidence(metric.evidence),
    }


def _limitations(business: Business, inputs: HealthInputs, result: HealthResult) -> list[str]:
    notes = [
        DISCLAIMER,
        "The bank balance is not recorded, so cash checks use movements and not cash in hand.",
        "Only complete calendar months are used. Transactions in the current month are not "
        "scored yet.",
        "Invoice and loan balances are the ones stored today, even if an older date is chosen.",
        "The weights and thresholds are initial values chosen by judgement.",
    ]
    if any(c.score is None and c.rule.key == "debt_burden" for c in result.components):
        notes.append(
            "No usable loan or repayment record was found. The business may be debt-free or the "
            "loans may not be entered, so debt was left out of the score."
        )
    currencies = set(
        _tx_qs(business, inputs.period_start, inputs.period_end)
        .order_by()
        .values_list("currency", flat=True)
        .distinct()
    )
    if currencies - {inputs.currency}:
        notes.append(
            "Some transactions use another currency. Amounts are added without conversion, so "
            "treat the result with care."
        )
    return notes


def get_financial_health(business: Business, reference_date: date | None = None) -> dict[str, Any]:
    as_of = reference_date or date.today()
    inputs = collect_inputs(business, as_of)
    result = assess(inputs)
    risks = insights.build_risks(inputs, result, _reused_indicators(business, as_of))
    advice = insights.build_recommendations(inputs, result, risks)
    missing = insights.missing_information(result)

    return {
        "currency": inputs.currency,
        "status": "READY" if result.overall_score is not None else "INSUFFICIENT_DATA",
        "overall_score": _number(result.overall_score),
        "score_scale": {"min": 0, "max": 100},
        "score_range": (
            None
            if result.overall_score is None
            else {
                "lowest": float(result.lowest_score),
                "highest": float(result.highest_score),
            }
        ),
        "category": {"code": result.band_key, "label": result.band_label},
        "category_bands": [
            {"code": b.key, "label": b.label, "minimum": float(b.minimum)}
            for b in DEFAULT_CONFIG.bands
        ],
        "summary": insights.build_summary(result),
        "withheld_reasons": list(result.withheld_reasons),
        "confidence": result.confidence,
        "components": [
            {
                "key": c.rule.key,
                "title": c.rule.title,
                "status": c.status,
                "score": _number(c.score),
                "weight_percent": float(c.rule.weight * 100),
                "effective_weight_percent": (
                    None
                    if c.effective_weight is None
                    else round(float(c.effective_weight * 100), 2)
                ),
                "contribution": _number(c.contribution),
                "evidence_percent": float(c.evidence_share * 100),
                "metrics": [_metric(m) for m in c.metrics],
            }
            for c in result.components
        ],
        "positive_factors": [_factor(m) for m in insights.positive_factors(result)],
        "negative_factors": [_factor(m) for m in insights.negative_factors(result)],
        "risk_indicators": [
            {
                "code": r.code,
                "title": r.title,
                "severity": r.severity,
                "component": r.component,
                "explanation": r.explanation,
                "evidence": _evidence(r.evidence),
                "period": {"date_from": r.period_from, "date_to": r.period_to},
                "suggested_action": r.action,
            }
            for r in risks
        ],
        "recommendations": [
            {
                "code": r.code,
                "title": r.title,
                "component": r.component,
                "priority": r.priority,
                "explanation": r.explanation,
                "evidence": _evidence(r.evidence),
                "suggested_action": r.action,
                "points_available": _number(r.points_available),
            }
            for r in advice
        ],
        "data_completeness": {
            "percent": float(result.completeness),
            "months_recorded": len(inputs.months),
            "months_expected": DEFAULT_CONFIG.window_months,
            "records_checked": inputs.quality.records,
            "customer_invoices": inputs.receivables.invoice_count,
            "supplier_invoices": inputs.payables.invoice_count,
            "loans": len(inputs.loans),
            "missing_information": missing,
        },
        "assessment_period": {
            "date_from": inputs.period_start.isoformat(),
            "date_to": inputs.period_end.isoformat(),
            "balances_as_of": as_of.isoformat(),
        },
        "limitations": _limitations(business, inputs, result),
        "engine_version": result.engine_version,
        "config_version": result.config_version,
        "input_fingerprint": result.fingerprint,
    }
