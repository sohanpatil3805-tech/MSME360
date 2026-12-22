"""Collects records for the stress radar and the rescue engine, and builds the radar response.

Totals come from the Phase 15 to 18 services. Only what they do not give is queried here:
every open invoice, balances 90 days ago, category changes, loan dates and slow stock.
Nothing is saved.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from django.db.models import Count, Exists, F, Max, Min, OuterRef, Q, Sum

from apps.businesses.models import Business
from apps.financial_data.analytics_services import _shift_month, forecast_cashflow
from apps.financial_data.cashflow_services import (
    NON_OPERATING_CREDIT_TYPES,
    NON_OPERATING_DEBIT_TYPES,
    _tx_qs,
)
from apps.financial_data.health_services import _evidence, _number, collect_inputs
from apps.financial_data.models import (
    InventoryItem,
    InventoryMovement,
    InventoryMovementType,
    LoanLiability,
    LoanStatus,
    RepaymentFrequency,
    TransactionDirection,
    TransactionType,
)
from apps.invoices.models import Invoice, InvoicePayment, InvoicePaymentStatus, InvoiceType
from domain.engines import stress_config as config
from domain.engines.health import HealthInputs, MonthRecord, assess
from domain.engines.rescue import (
    UNASSIGNED,
    CategoryChange,
    LoanDue,
    OpenInvoice,
    RescueInputs,
    SlowItem,
)
from domain.engines.stress_radar import (
    ENGINE_VERSION,
    HUNDRED,
    ZERO,
    Balance,
    Delay,
    Forecast,
    IndicatorResult,
    PeriodTotals,
    RadarInputs,
    RadarResult,
    assess_stress,
    main_factors,
    one_decimal,
    percent,
)
from domain.money import quantize_money

COMPARE_DAYS = 90
DUE_SOON_DAYS = 30
MINIMUM_RECEIPTS = 5

DISCLAIMER = (
    "These are rule-based suggestions to help you decide. They are not guaranteed results and "
    "not financial advice."
)
NO_BANK_BALANCE = "The bank balance is not stored in MSME360."

CATEGORY_LABELS = {
    config.HEALTHY: "Healthy",
    config.LOW: "Low stress",
    config.MODERATE: "Moderate stress",
    config.HIGH: "High stress",
    config.CRITICAL: "Critical stress",
    "INSUFFICIENT_DATA": "Not enough data",
}


@dataclass(frozen=True)
class FinancialPicture:
    health: HealthInputs
    inputs: RescueInputs
    radar: RadarResult


@dataclass(frozen=True)
class InvoiceRow:
    type: str
    issued: date
    due: date
    outstanding: Decimal
    paid: Decimal
    payments: tuple[tuple[date, Decimal], ...]

    def unpaid_on(self, day: date) -> Decimal:
        """The balance on an earlier day is today's balance plus what was paid since then."""
        return self.outstanding + sum((a for paid_on, a in self.payments if paid_on > day), ZERO)


def _last_months(end: date, skip: int) -> list[str]:
    """Names of 3 months in a row. skip=0 ends with the last complete month."""
    months = [_shift_month(end.year, end.month, -(skip + i)) for i in range(3)]
    return [f"{year:04d}-{month:02d}" for year, month in months]


def _period_totals(months: dict[str, MonthRecord], names: list[str]) -> PeriodTotals | None:
    # a month without records may just not be entered yet, so it is not counted as zero
    if any(name not in months for name in names):
        return None
    rows = [months[name] for name in names]
    return PeriodTotals(
        revenue=sum((r.revenue for r in rows), ZERO),
        expenses=sum((r.expenses for r in rows), ZERO),
        inflow=sum((r.inflow for r in rows), ZERO),
        outflow=sum((r.outflow for r in rows), ZERO),
    )


def _load_invoices(business: Business) -> tuple[list[InvoiceRow], list[Any]]:
    payments: dict[Any, list[tuple[date, Decimal]]] = {}
    for invoice_id, paid_on, amount in InvoicePayment.objects.filter(
        business=business
    ).values_list("invoice_id", "payment_date", "amount"):
        payments.setdefault(invoice_id, []).append((paid_on, amount))

    invoices = list(
        Invoice.objects.filter(business=business)
        .exclude(payment_status=InvoicePaymentStatus.CANCELLED)
        .select_related("customer", "supplier")
        .order_by("due_date", "invoice_number")
    )
    rows = [
        InvoiceRow(
            type=i.invoice_type,
            issued=i.issue_date,
            due=i.due_date,
            outstanding=(
                ZERO if i.payment_status == InvoicePaymentStatus.PAID else i.outstanding_amount
            ),
            paid=i.amount_paid,
            payments=tuple(payments.get(i.id, ())),
        )
        for i in invoices
    ]
    return rows, invoices


def _open_invoices(invoices: list[Any], kind: str, as_of: date) -> tuple[OpenInvoice, ...]:
    """Same rule as the receivables and payables summaries, but without a row limit."""
    found = []
    for invoice in invoices:
        if invoice.invoice_type != kind or invoice.outstanding_amount <= ZERO:
            continue
        if invoice.payment_status == InvoicePaymentStatus.PAID:
            continue
        party = (
            invoice.customer if kind == InvoiceType.CUSTOMER_INVOICE else invoice.supplier
        )
        found.append(
            OpenInvoice(
                id=str(invoice.id),
                number=invoice.invoice_number,
                party_id=str(party.id) if party else UNASSIGNED,
                party_name=party.name if party else "Unassigned",
                due_date=invoice.due_date,
                days_overdue=(as_of - invoice.due_date).days,
                outstanding=invoice.outstanding_amount,
                disputed=invoice.payment_status == InvoicePaymentStatus.DISPUTED,
            )
        )
    return tuple(found)


def _balance_on(rows: list[InvoiceRow], day: date) -> Balance | None:
    """None when no invoice existed yet or a paid amount has no payment record behind it."""
    issued = [r for r in rows if r.issued <= day]
    complete = all(sum((a for _, a in r.payments), ZERO) == r.paid for r in rows)
    if not issued or not complete:
        return None
    return Balance(
        outstanding=quantize_money(sum((r.unpaid_on(day) for r in issued), ZERO)),
        overdue=quantize_money(sum((r.unpaid_on(day) for r in issued if r.due < day), ZERO)),
    )


def _delay_on(rows: list[InvoiceRow], day: date) -> Delay | None:
    """Days late on money paid in the 90 days before, and on money still overdue that day.

    Looking only at paid invoices would hide the customers who have not paid at all.
    """
    since = day - timedelta(days=COMPARE_DAYS)
    paid = [
        (amount, max((paid_on - r.due).days, 0))
        for r in rows
        for paid_on, amount in r.payments
        if since < paid_on <= day
    ]
    still_open = [
        (r.unpaid_on(day), (day - r.due).days) for r in rows if r.issued <= day and r.due < day
    ]

    def average(pairs: list[tuple[Decimal, int]]) -> Decimal | None:
        total = sum((amount for amount, _ in pairs), ZERO)
        if total <= ZERO:
            return None
        return one_decimal(sum((amount * days for amount, days in pairs), ZERO) / total)

    overall = average(paid + still_open)
    return None if overall is None else Delay(overall, average(paid), average(still_open))


def _top_customer(
    business: Business, start: date, end: date
) -> tuple[str, Decimal | None, Decimal]:
    rows = list(
        _tx_qs(business, start, end)
        .filter(direction=TransactionDirection.CREDIT, customer__isnull=False)
        .exclude(transaction_type__in=NON_OPERATING_CREDIT_TYPES)
        .values("customer_id", "customer__name")
        .annotate(total=Sum("amount"), receipts=Count("id"))
        .order_by("-total", "customer_id")
    )
    if sum(r["receipts"] for r in rows) < MINIMUM_RECEIPTS:
        return "", None, ZERO
    top = rows[0]
    return (
        top["customer__name"],
        percent(top["total"], sum((r["total"] for r in rows), ZERO)),
        quantize_money(top["total"]),
    )


def _forecast(business: Business, as_of: date) -> tuple[Forecast | None, str]:
    data = forecast_cashflow(business, horizon="90d", reference_date=as_of)
    if data["status"] != "READY":
        return None, "At least 3 months of transactions are needed for a forecast."
    # the Phase 17 forecast always starts after the latest record, whatever date is asked for
    latest = data["historical"][-1]["period"]
    year, month = _shift_month(as_of.year, as_of.month, -1)
    if latest > f"{as_of:%Y-%m}":
        return None, "The forecast uses later records, so it does not fit this date."
    if latest < f"{year:04d}-{month:02d}":
        return None, "The latest transactions are too old for a forecast of the next 3 months."
    points = data["forecast"]
    return (
        Forecast(
            sum((Decimal(p["projected_inflow"]) for p in points), ZERO),
            sum((Decimal(p["projected_outflow"]) for p in points), ZERO),
            data["confidence"],
        ),
        "",
    )


def _category_changes(business: Business, end: date) -> tuple[CategoryChange, ...]:
    """Salaries, taxes and loan repayments are left out, they cannot simply be cut."""
    recent_from = date(*_shift_month(end.year, end.month, -2), 1)
    previous_from = date(*_shift_month(end.year, end.month, -5), 1)
    rows = (
        _tx_qs(business, previous_from, end)
        .filter(direction=TransactionDirection.DEBIT)
        .exclude(
            transaction_type__in=[
                *NON_OPERATING_DEBIT_TYPES,
                TransactionType.PAYROLL,
                TransactionType.TAX,
                TransactionType.LOAN_REPAYMENT,
            ]
        )
        .values("category")
        .annotate(
            recent=Sum("amount", filter=Q(transaction_date__gte=recent_from)),
            previous=Sum("amount", filter=Q(transaction_date__lt=recent_from)),
        )
        .order_by("category")
    )
    return tuple(
        CategoryChange(r["category"], r["recent"] or ZERO, r["previous"] or ZERO) for r in rows
    )


def _loan_dues(business: Business, as_of: date) -> tuple[LoanDue, ...]:
    limit = as_of + timedelta(days=DUE_SOON_DAYS)
    loans = []
    for loan in (
        LoanLiability.objects.filter(business=business)
        .exclude(loan_status=LoanStatus.CLOSED)
        .order_by("lender_name", "id")
    ):
        due_soon = ZERO
        next_date = loan.next_payment_date
        if loan.emi_amount and next_date and next_date <= limit:
            weekly = loan.repayment_frequency == RepaymentFrequency.WEEKLY
            due_soon = loan.emi_amount * ((limit - next_date).days // 7 + 1 if weekly else 1)
        loans.append(
            LoanDue(
                id=str(loan.id),
                lender=loan.lender_name,
                amount=loan.emi_amount,
                next_date=next_date,
                due_soon=due_soon,
                behind=loan.loan_status in (LoanStatus.OVERDUE, LoanStatus.DEFAULTED)
                or bool(next_date and next_date < as_of),
            )
        )
    return tuple(loans)


def _slow_items(business: Business, as_of: date) -> tuple[SlowItem, ...]:
    """Items in stock for 90 days or more without a sale in that time."""
    cutoff = as_of - timedelta(days=COMPARE_DAYS)
    # without any recorded sale the business may simply not track stock movements
    recent_sales = InventoryMovement.objects.filter(
        business=business,
        movement_type=InventoryMovementType.SALE,
        occurred_at__date__gt=cutoff,
        occurred_at__date__lte=as_of,
    )
    if not recent_sales.exists():
        return ()
    rows = (
        InventoryItem.objects.filter(
            business=business, is_active=True, unit_cost__gt=0, current_stock_quantity__gt=0
        )
        .annotate(
            first_seen=Min("movements__occurred_at"),
            last_sale=Max(
                "movements__occurred_at",
                filter=Q(movements__movement_type=InventoryMovementType.SALE),
            ),
            sold_recently=Exists(recent_sales.filter(item=OuterRef("pk"))),
            value=F("current_stock_quantity") * F("unit_cost"),
        )
        .filter(sold_recently=False, first_seen__date__lte=cutoff)
        .order_by("name")
    )
    return tuple(
        SlowItem(
            str(item.id),
            item.name,
            quantize_money(item.value),
            item.last_sale.date() if item.last_sale else None,
        )
        for item in rows
    )


def build_picture(business: Business, as_of: date) -> FinancialPicture:
    """Loads everything once, for both the radar and the rescue page."""
    health = collect_inputs(business, as_of)
    months = {m.period: m for m in health.months}
    recent = _period_totals(months, _last_months(health.period_end, 0))
    previous = _period_totals(months, _last_months(health.period_end, 3))
    rows, invoices = _load_invoices(business)
    customer_rows = [r for r in rows if r.type == InvoiceType.CUSTOMER_INVOICE]
    supplier_rows = [r for r in rows if r.type == InvoiceType.SUPPLIER_INVOICE]
    receivables = _open_invoices(invoices, InvoiceType.CUSTOMER_INVOICE, as_of)
    earlier = as_of - timedelta(days=COMPARE_DAYS)
    before = _balance_on(customer_rows, earlier)
    name, share, amount = _top_customer(business, health.period_start, health.period_end)
    forecast, forecast_reason = _forecast(business, as_of)

    radar_inputs = RadarInputs(
        recent=recent,
        previous=previous,
        customer_invoices=health.receivables.invoice_count,
        supplier_invoices=health.payables.invoice_count,
        receivables=Balance(health.receivables.outstanding, health.receivables.overdue),
        payables=Balance(health.payables.outstanding, health.payables.overdue),
        receivables_before=before,
        payables_before=_balance_on(supplier_rows, earlier),
        collectable=quantize_money(
            sum((i.outstanding for i in receivables if i.days_overdue <= COMPARE_DAYS), ZERO)
        ),
        delay=_delay_on(customer_rows, as_of),
        delay_before=None if before is None else _delay_on(customer_rows, earlier),
        top_customer=name,
        top_customer_share=share,
        top_customer_amount=amount,
        forecast=forecast,
        forecast_reason=forecast_reason,
    )
    inputs = RescueInputs(
        as_of=as_of,
        radar=radar_inputs,
        receivables=receivables,
        payables=_open_invoices(invoices, InvoiceType.SUPPLIER_INVOICE, as_of),
        loans=_loan_dues(business, as_of),
        categories=(
            _category_changes(business, health.period_end) if recent and previous else ()
        ),
        slow_items=_slow_items(business, as_of),
        top_expenses=health.top_expenses,
        quality_score=health.quality.score,
    )
    return FinancialPicture(health, inputs, assess_stress(radar_inputs))


def _value(value: Decimal | None, unit: str) -> str | float | None:
    if value is None:
        return None
    return str(quantize_money(value)) if unit == "money" else float(value)


def indicator_data(item: IndicatorResult) -> dict[str, Any]:
    rule = item.rule
    levels = rule.thresholds or ()
    compared = item.comparison
    return {
        "key": rule.key,
        "title": rule.title,
        "status": item.status,
        "severity": item.severity,
        "value": _value(item.value, rule.unit),
        "unit": rule.unit,
        "comparison": (
            None
            if compared is None
            else {
                "current_label": compared.current_label,
                "current": _value(compared.current, compared.unit),
                "previous_label": compared.previous_label,
                "previous": _value(compared.previous, compared.unit),
                "unit": compared.unit,
            }
        ),
        "detection_rule": {
            "measures": rule.measures,
            "thresholds": [
                {"severity": name, "minimum": float(limit)}
                for name, limit in zip(config.SEVERITIES[1:], levels, strict=False)
            ],
        },
        "explanation": item.explanation,
        "evidence": _evidence(item.evidence),
        "recommended_action": rule.action,
        "weight_percent": float(rule.weight),
        "contribution": _number(item.contribution),
    }


def assessment_basis(picture: FinancialPicture) -> dict[str, Any]:
    health = picture.health
    return {
        "currency": health.currency,
        "assessment_period": {
            "date_from": health.period_start.isoformat(),
            "date_to": health.period_end.isoformat(),
            "balances_as_of": health.as_of.isoformat(),
        },
        "data_quality": {
            "score": _number(health.quality.score),
            "records_checked": health.quality.records,
            "months_recorded": len(health.months),
            "months_expected": 12,
        },
    }


def has_records(picture: FinancialPicture) -> bool:
    health = picture.health
    return bool(
        health.quality.records
        or health.loans
        or health.months
        or health.receivables.invoice_count
        or health.payables.invoice_count
    )


def _monthly_trend(months: tuple[MonthRecord, ...]) -> list[dict[str, Any]]:
    running = ZERO
    rows = []
    for month in months:
        net = month.inflow - month.outflow
        running += net
        rows.append(
            {
                "period": month.period,
                "revenue": str(quantize_money(month.revenue)),
                "expenses": str(quantize_money(month.expenses)),
                "net_cash_movement": str(quantize_money(net)),
                "cumulative_net_movement": str(quantize_money(running)),
            }
        )
    return rows


def _summary(result: RadarResult) -> str:
    if result.score is None:
        return "There are not enough records to work out an overall stress score."
    critical = result.count(config.CRITICAL)
    high = result.count(config.HIGH)
    text = (
        f"The stress score is {result.score} out of 100, where a higher score is worse. "
        f"{critical} critical and {high} high warnings were found."
    )
    if result.raised_by_floor:
        text += (
            " The category was raised because of the critical warnings, "
            "the score alone would be milder."
        )
    return text


def get_business_stress(business: Business, reference_date: date | None = None) -> dict[str, Any]:
    picture = build_picture(business, reference_date or date.today())
    result = picture.radar
    factors = main_factors(result)
    health = assess(picture.health)
    return {
        **assessment_basis(picture),
        "status": "READY" if result.score is not None else "INSUFFICIENT_DATA",
        "has_records": has_records(picture),
        "overall_score": _number(result.score),
        "score_scale": {"min": 0, "max": 100, "higher_is": "worse"},
        "category": {"code": result.category, "label": CATEGORY_LABELS[result.category]},
        "category_bands": [
            {"code": name, "label": CATEGORY_LABELS[name], "minimum": float(minimum)}
            for name, minimum in config.CATEGORY_MINIMUMS
        ],
        "category_raised": result.raised_by_floor,
        "coverage_percent": float(result.coverage * HUNDRED),
        "summary": _summary(result),
        "counts": {
            "critical": result.count(config.CRITICAL),
            "high": result.count(config.HIGH),
            "moderate": result.count(config.MODERATE),
            "low": result.count(config.LOW),
            "healthy": result.count(config.HEALTHY),
            "not_assessed": sum(1 for i in result.indicators if i.severity is None),
        },
        "indicators": [indicator_data(i) for i in result.indicators],
        "major_factors": [
            {
                "key": i.rule.key,
                "title": i.rule.title,
                "severity": i.severity,
                "contribution": _number(i.contribution),
                "explanation": i.explanation,
            }
            for i in factors
        ],
        "priority_actions": [
            {"indicator": i.rule.key, "severity": i.severity, "action": i.rule.action}
            for i in factors
        ],
        "monthly_trend": _monthly_trend(picture.health.months),
        "financial_health": {
            "score": _number(health.overall_score),
            "category": {"code": health.band_key, "label": health.band_label},
        },
        "limitations": [
            DISCLAIMER,
            f"{NO_BANK_BALANCE} Cash reserves are left out and the cash chart shows changes only.",
            "Only complete calendar months are compared. Invoice and loan balances are the ones "
            "stored today.",
            "Past scores are not kept, so only the figures behind each indicator are compared.",
            "The weights and thresholds are initial values chosen by judgement.",
        ],
        "engine_version": ENGINE_VERSION,
    }
