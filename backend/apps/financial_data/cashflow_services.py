"""Server-side Cash-flow, Receivables, Payables & Working-capital engine (Phase 16).

Rules:
- Uses Django ORM aggregations with Decimal precision (never loads full ledgers for sums).
- Excludes reconciliation_status='EXCLUDED' transactions.
- Never double counts InvoicePayment rows on top of FinancialTransaction rows.
- Never invents opening cash balance, current loan portion, or complete NWC when inputs are missing.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from django.db.models import Count, DecimalField, ExpressionWrapper, F, Q, Sum
from django.db.models.functions import TruncDay, TruncMonth, TruncWeek

from apps.businesses.models import Business
from apps.financial_data.models import (
    FinancialTransaction,
    InventoryItem,
    ReconciliationStatus,
    TransactionDirection,
    TransactionType,
)
from apps.invoices.models import (
    Invoice,
    InvoicePaymentStatus,
    InvoiceType,
)
from domain.money import quantize_money

NON_OPERATING_CREDIT_TYPES = (
    TransactionType.LOAN_DISBURSEMENT,
    TransactionType.OWNER_CONTRIBUTION,
    TransactionType.BANK_TRANSFER,
)
NON_OPERATING_DEBIT_TYPES = (
    TransactionType.OWNER_DRAW,
    TransactionType.BANK_TRANSFER,
)


def _safe_pct_change(current: Decimal, previous: Decimal) -> float | None:
    if previous == Decimal("0.00"):
        return None
    change = ((current - previous) / abs(previous)) * Decimal("100")
    return round(float(change), 1)


def resolve_date_window(
    *,
    period: str = "all",
    date_from_str: str | None = None,
    date_to_str: str | None = None,
    reference_date: date | None = None,
) -> tuple[date | None, date | None, date | None, date | None, str]:
    """Return (start, end, prev_start, prev_end, effective_period)."""
    today = reference_date or date.today()
    p = (period or "all").strip().lower()

    if p == "custom" or (date_from_str or date_to_str):
        start = date.fromisoformat(date_from_str) if date_from_str else None
        end = date.fromisoformat(date_to_str) if date_to_str else None
        if start and end and end < start:
            start, end = end, start
        if start and end:
            span_days = (end - start).days + 1
            prev_end = start - timedelta(days=1)
            prev_start = prev_end - timedelta(days=span_days - 1)
            return start, end, prev_start, prev_end, "custom"
        return start, end, None, None, "custom"

    if p == "7d":
        start, end = today - timedelta(days=6), today
        prev_end = start - timedelta(days=1)
        return start, end, prev_end - timedelta(days=6), prev_end, "7d"
    if p == "30d":
        start, end = today - timedelta(days=29), today
        prev_end = start - timedelta(days=1)
        return start, end, prev_end - timedelta(days=29), prev_end, "30d"
    if p == "90d":
        start, end = today - timedelta(days=89), today
        prev_end = start - timedelta(days=1)
        return start, end, prev_end - timedelta(days=89), prev_end, "90d"
    if p == "180d":
        start, end = today - timedelta(days=179), today
        prev_end = start - timedelta(days=1)
        return start, end, prev_end - timedelta(days=179), prev_end, "180d"
    if p == "current_month":
        start = date(today.year, today.month, 1)
        prev_end = start - timedelta(days=1)
        prev_start = date(prev_end.year, prev_end.month, 1)
        return start, today, prev_start, prev_end, "current_month"
    if p == "previous_month":
        first_this = date(today.year, today.month, 1)
        end = first_this - timedelta(days=1)
        start = date(end.year, end.month, 1)
        prev_end = start - timedelta(days=1)
        prev_start = date(prev_end.year, prev_end.month, 1)
        return start, end, prev_start, prev_end, "previous_month"

    return None, None, None, None, "all"


def _tx_qs(business: Business, start: date | None, end: date | None):
    qs = FinancialTransaction.objects.filter(business=business).exclude(
        reconciliation_status=ReconciliationStatus.EXCLUDED
    )
    if start is not None:
        qs = qs.filter(transaction_date__gte=start)
    if end is not None:
        qs = qs.filter(transaction_date__lte=end)
    return qs


def _aggregate_cashflow_window(qs) -> dict[str, Decimal | int]:
    agg = qs.aggregate(
        tx_count=Count("id"),
        total_inflow=Sum("amount", filter=Q(direction=TransactionDirection.CREDIT)),
        total_outflow=Sum("amount", filter=Q(direction=TransactionDirection.DEBIT)),
        total_revenue=Sum(
            "amount",
            filter=Q(direction=TransactionDirection.CREDIT)
            & ~Q(transaction_type__in=NON_OPERATING_CREDIT_TYPES),
        ),
        total_expenses=Sum(
            "amount",
            filter=Q(direction=TransactionDirection.DEBIT)
            & ~Q(transaction_type__in=NON_OPERATING_DEBIT_TYPES),
        ),
    )
    inflow = quantize_money(agg["total_inflow"] or Decimal("0.00"))
    outflow = quantize_money(agg["total_outflow"] or Decimal("0.00"))
    revenue = quantize_money(agg["total_revenue"] or Decimal("0.00"))
    expenses = quantize_money(agg["total_expenses"] or Decimal("0.00"))
    return {
        "transaction_count": int(agg["tx_count"] or 0),
        "total_inflows": inflow,
        "total_outflows": outflow,
        "net_cash_movement": quantize_money(inflow - outflow),
        "total_revenue": revenue,
        "total_expenses": expenses,
        "net_operating_profit": quantize_money(revenue - expenses),
    }


def get_cashflow_summary(
    business: Business,
    *,
    period: str = "all",
    date_from: str | None = None,
    date_to: str | None = None,
    reference_date: date | None = None,
) -> dict[str, Any]:
    start, end, prev_start, prev_end, eff_period = resolve_date_window(
        period=period,
        date_from_str=date_from,
        date_to_str=date_to,
        reference_date=reference_date,
    )
    qs = _tx_qs(business, start, end)
    cur = _aggregate_cashflow_window(qs)

    prev_data = None
    changes = None
    if prev_start is not None and prev_end is not None:
        prev = _aggregate_cashflow_window(_tx_qs(business, prev_start, prev_end))
        prev_data = {
            "date_from": prev_start.isoformat(),
            "date_to": prev_end.isoformat(),
            "total_inflows": str(prev["total_inflows"]),
            "total_outflows": str(prev["total_outflows"]),
            "net_cash_movement": str(prev["net_cash_movement"]),
            "transaction_count": prev["transaction_count"],
        }
        changes = {
            "inflows_pct": _safe_pct_change(cur["total_inflows"], prev["total_inflows"]),
            "outflows_pct": _safe_pct_change(cur["total_outflows"], prev["total_outflows"]),
            "net_movement_pct": _safe_pct_change(
                cur["net_cash_movement"], prev["net_cash_movement"]
            ),
        }

    top_in = list(
        qs.filter(direction=TransactionDirection.CREDIT)
        .values("category")
        .annotate(total=Sum("amount"), count=Count("id"))
        .order_by("-total")[:5]
    )
    top_out = list(
        qs.filter(direction=TransactionDirection.DEBIT)
        .values("category")
        .annotate(total=Sum("amount"), count=Count("id"))
        .order_by("-total")[:5]
    )

    return {
        "currency": business.preferred_currency or "INR",
        "period": eff_period,
        "date_from": start.isoformat() if start else None,
        "date_to": end.isoformat() if end else None,
        "transaction_count": cur["transaction_count"],
        "total_inflows": str(cur["total_inflows"]),
        "total_outflows": str(cur["total_outflows"]),
        "net_cash_movement": str(cur["net_cash_movement"]),
        "total_revenue": str(cur["total_revenue"]),
        "total_expenses": str(cur["total_expenses"]),
        "net_operating_profit": str(cur["net_operating_profit"]),
        "available_cash_balance": None,
        "available_cash_reason": (
            "Opening bank balance is not verified in the ledger. "
            "Showing net cash movement rather than assuming a zero opening balance."
        ),
        "previous_period": prev_data,
        "period_changes": changes,
        "top_inflow_categories": [
            {
                "category": r["category"],
                "amount": str(quantize_money(r["total"])),
                "count": r["count"],
            }
            for r in top_in
        ],
        "top_outflow_categories": [
            {
                "category": r["category"],
                "amount": str(quantize_money(r["total"])),
                "count": r["count"],
            }
            for r in top_out
        ],
    }


def get_cashflow_trends(
    business: Business,
    *,
    period: str = "all",
    date_from: str | None = None,
    date_to: str | None = None,
    reference_date: date | None = None,
    monthly: bool = False,
) -> dict[str, Any]:
    """The bucket size follows the length of the window unless monthly is set."""
    start, end, _, _, eff_period = resolve_date_window(
        period=period,
        date_from_str=date_from,
        date_to_str=date_to,
        reference_date=reference_date,
    )
    qs = _tx_qs(business, start, end)

    if start and end and not monthly:
        span = (end - start).days + 1
    else:
        span = 365

    if span <= 31:
        granularity = "daily"
        trunc_fn = TruncDay("transaction_date")
    elif span <= 120:
        granularity = "weekly"
        trunc_fn = TruncWeek("transaction_date")
    else:
        granularity = "monthly"
        trunc_fn = TruncMonth("transaction_date")

    rows = (
        qs.annotate(bucket=trunc_fn)
        .values("bucket")
        .annotate(
            inflow=Sum("amount", filter=Q(direction=TransactionDirection.CREDIT)),
            outflow=Sum("amount", filter=Q(direction=TransactionDirection.DEBIT)),
            revenue=Sum(
                "amount",
                filter=Q(direction=TransactionDirection.CREDIT)
                & ~Q(transaction_type__in=NON_OPERATING_CREDIT_TYPES),
            ),
            expenses=Sum(
                "amount",
                filter=Q(direction=TransactionDirection.DEBIT)
                & ~Q(transaction_type__in=NON_OPERATING_DEBIT_TYPES),
            ),
            count=Count("id"),
        )
        .order_by("bucket")
    )

    series = []
    for r in rows:
        bucket = r["bucket"]
        if bucket is None:
            continue
        label = bucket.strftime("%Y-%m") if granularity == "monthly" else bucket.isoformat()[:10]
        inflow = quantize_money(r["inflow"] or Decimal("0.00"))
        outflow = quantize_money(r["outflow"] or Decimal("0.00"))
        revenue = quantize_money(r["revenue"] or Decimal("0.00"))
        expenses = quantize_money(r["expenses"] or Decimal("0.00"))
        series.append(
            {
                "period": label,
                "inflow": str(inflow),
                "outflow": str(outflow),
                "net_cash_flow": str(quantize_money(inflow - outflow)),
                "revenue": str(revenue),
                "expenses": str(expenses),
                "transaction_count": r["count"],
            }
        )

    return {
        "currency": business.preferred_currency or "INR",
        "period": eff_period,
        "granularity": granularity,
        "date_from": start.isoformat() if start else None,
        "date_to": end.isoformat() if end else None,
        "series": series,
    }


def get_cashflow_categories(
    business: Business,
    *,
    period: str = "all",
    date_from: str | None = None,
    date_to: str | None = None,
    reference_date: date | None = None,
) -> dict[str, Any]:
    start, end, _, _, eff_period = resolve_date_window(
        period=period,
        date_from_str=date_from,
        date_to_str=date_to,
        reference_date=reference_date,
    )
    qs = _tx_qs(business, start, end)

    def _build_side(direction: str, excluded_types: tuple = ()) -> list[dict[str, Any]]:
        rows = list(
            qs.filter(direction=direction)
            .exclude(transaction_type__in=excluded_types)
            .values("category")
            .annotate(total=Sum("amount"), count=Count("id"))
            .order_by("-total")
        )
        grand = sum((r["total"] or Decimal("0.00") for r in rows), Decimal("0.00"))
        result = []
        for r in rows:
            amt = quantize_money(r["total"] or Decimal("0.00"))
            share = round(float((amt / grand) * Decimal("100")), 1) if grand > 0 else 0.0
            result.append(
                {
                    "category": r["category"],
                    "amount": str(amt),
                    "count": r["count"],
                    "share_percent": share,
                }
            )
        return result

    return {
        "currency": business.preferred_currency or "INR",
        "period": eff_period,
        "inflows": _build_side(TransactionDirection.CREDIT),
        "outflows": _build_side(TransactionDirection.DEBIT),
        # adds up to total_expenses in the summary, outflows also has owner draws and transfers
        "expenses": _build_side(TransactionDirection.DEBIT, NON_OPERATING_DEBIT_TYPES),
    }


def _build_invoice_side_summary(
    business: Business,
    invoice_type: str,
    reference_date: date | None = None,
) -> dict[str, Any]:
    today = reference_date or date.today()
    base_qs = (
        Invoice.objects.filter(business=business, invoice_type=invoice_type)
        .exclude(payment_status=InvoicePaymentStatus.CANCELLED)
        .select_related("customer", "supplier")
    )
    invoices = list(base_qs)

    total_billed = Decimal("0.00")
    outstanding_total = Decimal("0.00")
    overdue_total = Decimal("0.00")
    current_total = Decimal("0.00")

    status_counts = {"PAID": 0, "PARTIALLY_PAID": 0, "OVERDUE": 0, "UNPAID": 0, "DISPUTED": 0}
    billed_by_status = {
        key: {"status": key, "count": 0, "amount": Decimal("0.00")}
        for key in ("PAID", "PARTIALLY_PAID", "OVERDUE", "UNPAID_CURRENT")
    }
    buckets = {
        "not_due": {"bucket": "Not yet due", "amount": Decimal("0.00"), "count": 0, "tone": "ok"},
        "d1_30": {"bucket": "1–30 days", "amount": Decimal("0.00"), "count": 0, "tone": "brand"},
        "d31_60": {"bucket": "31–60 days", "amount": Decimal("0.00"), "count": 0, "tone": "warn"},
        "d61_90": {"bucket": "61–90 days", "amount": Decimal("0.00"), "count": 0, "tone": "warn"},
        "d90_plus": {"bucket": "90+ days", "amount": Decimal("0.00"), "count": 0, "tone": "danger"},
    }
    exposure_map: dict[str, dict[str, Any]] = defaultdict(
        lambda: {
            "party_id": "",
            "party_name": "Unassigned",
            "outstanding": Decimal("0.00"),
            "billed": Decimal("0.00"),
            "count": 0,
        }
    )
    overdue_invoices: list[dict[str, Any]] = []

    for inv in invoices:
        total_billed += inv.total_amount
        st = inv.payment_status
        if st in status_counts:
            status_counts[st] += 1

        if st in (InvoicePaymentStatus.PAID, InvoicePaymentStatus.PARTIALLY_PAID):
            billed_key = st
        elif st == InvoicePaymentStatus.OVERDUE or (
            st == InvoicePaymentStatus.UNPAID and inv.due_date < today
        ):
            billed_key = "OVERDUE"
        else:
            billed_key = "UNPAID_CURRENT"
        billed_by_status[billed_key]["count"] += 1
        billed_by_status[billed_key]["amount"] += inv.total_amount

        party_obj = inv.customer if invoice_type == InvoiceType.CUSTOMER_INVOICE else inv.supplier
        pid = str(party_obj.id) if party_obj else "unassigned"
        pname = party_obj.name if party_obj else "Unassigned"
        exp = exposure_map[pid]
        exp["party_id"] = pid
        exp["party_name"] = pname
        exp["billed"] += inv.total_amount
        exp["count"] += 1

        if st != InvoicePaymentStatus.PAID and inv.outstanding_amount > Decimal("0.00"):
            outstanding_total += inv.outstanding_amount
            exp["outstanding"] += inv.outstanding_amount
            diff_days = (today - inv.due_date).days
            if diff_days <= 0:
                buckets["not_due"]["amount"] += inv.outstanding_amount
                buckets["not_due"]["count"] += 1
                current_total += inv.outstanding_amount
            else:
                overdue_total += inv.outstanding_amount
                if diff_days <= 30:
                    bkey = "d1_30"
                elif diff_days <= 60:
                    bkey = "d31_60"
                elif diff_days <= 90:
                    bkey = "d61_90"
                else:
                    bkey = "d90_plus"
                buckets[bkey]["amount"] += inv.outstanding_amount
                buckets[bkey]["count"] += 1
                overdue_invoices.append(
                    {
                        "id": str(inv.id),
                        "invoice_number": inv.invoice_number,
                        "party_name": pname,
                        "due_date": inv.due_date.isoformat(),
                        "days_overdue": diff_days,
                        "outstanding_amount": str(quantize_money(inv.outstanding_amount)),
                        "payment_status": st,
                    }
                )

    overdue_invoices.sort(key=lambda r: r["days_overdue"], reverse=True)
    exposure_list = []
    for exp in exposure_map.values():
        if exp["outstanding"] <= Decimal("0.00"):
            continue
        pct = (
            round(float((exp["outstanding"] / outstanding_total) * Decimal("100")), 1)
            if outstanding_total > 0
            else 0.0
        )
        exposure_list.append(
            {
                "party_id": exp["party_id"],
                "party_name": exp["party_name"],
                "outstanding_amount": str(quantize_money(exp["outstanding"])),
                "total_billed": str(quantize_money(exp["billed"])),
                "invoice_count": exp["count"],
                "exposure_percent": pct,
            }
        )
    exposure_list.sort(key=lambda r: Decimal(r["outstanding_amount"]), reverse=True)

    return {
        "currency": business.preferred_currency or "INR",
        "invoice_type": invoice_type,
        "invoice_count": len(invoices),
        "open_invoice_count": sum(b["count"] for b in buckets.values()),
        "total_billed": str(quantize_money(total_billed)),
        "total_outstanding": str(quantize_money(outstanding_total)),
        "overdue_amount": str(quantize_money(overdue_total)),
        "current_amount": str(quantize_money(current_total)),
        "status_counts": status_counts,
        "billed_by_status": [
            {**row, "amount": str(quantize_money(row["amount"]))}
            for row in billed_by_status.values()
        ],
        "ageing": [
            {
                "bucket": b["bucket"],
                "amount": str(quantize_money(b["amount"])),
                "count": b["count"],
                "tone": b["tone"],
            }
            for b in buckets.values()
        ],
        "exposure": exposure_list[:10],
        "oldest_overdue": overdue_invoices[:5],
    }


def get_receivables_summary(
    business: Business, reference_date: date | None = None
) -> dict[str, Any]:
    return _build_invoice_side_summary(business, InvoiceType.CUSTOMER_INVOICE, reference_date)


def get_payables_summary(business: Business, reference_date: date | None = None) -> dict[str, Any]:
    return _build_invoice_side_summary(business, InvoiceType.SUPPLIER_INVOICE, reference_date)


def get_working_capital_summary(
    business: Business,
    reference_date: date | None = None,
) -> dict[str, Any]:
    receivables = get_receivables_summary(business, reference_date)
    payables = get_payables_summary(business, reference_date)

    # Compute inventory valuation strictly from items that have an explicit unit_cost
    inv_qs = InventoryItem.objects.filter(
        business=business, is_active=True, unit_cost__isnull=False
    )
    val_expr = ExpressionWrapper(
        F("current_stock_quantity") * F("unit_cost"),
        output_field=DecimalField(max_digits=24, decimal_places=4),
    )
    inv_agg = inv_qs.aggregate(total_val=Sum(val_expr), valued_count=Count("id"))
    total_skus = InventoryItem.objects.filter(business=business, is_active=True).count()
    valued_skus = int(inv_agg["valued_count"] or 0)
    inv_val = quantize_money(inv_agg["total_val"] or Decimal("0.00")) if valued_skus > 0 else None

    rec_amt = Decimal(receivables["total_outstanding"])
    pay_amt = Decimal(payables["total_outstanding"])

    return {
        "currency": business.preferred_currency or "INR",
        "receivables": str(rec_amt),
        "payables": str(pay_amt),
        "inventory_value_at_cost": str(inv_val) if inv_val is not None else None,
        "inventory_valued_skus": valued_skus,
        "inventory_total_skus": total_skus,
        "available_cash": None,
        "current_loan_portion": None,
        "current_assets": None,
        "current_liabilities": None,
        "net_working_capital": None,
        "status": "PARTIAL_DATA",
        "explanation": (
            "Receivables, payables, and cost-basis inventory are available, "
            "but complete Net Working Capital (Current Assets − Current Liabilities) requires "
            "verified opening cash balance and the short-term/current portion of loans."
        ),
        "unavailable_metrics": [
            {
                "metric": "available_cash",
                "reason": "Opening bank balance is not verified in the database.",
            },
            {
                "metric": "current_loan_portion",
                "reason": "Loan records store total outstanding principal without separating the 12-month current portion.",
            },
            {
                "metric": "net_working_capital",
                "reason": "Cannot be accurately computed without verified cash and current liabilities.",
            },
        ],
    }


def get_cashflow_indicators(
    business: Business,
    *,
    period: str = "90d",
    date_from: str | None = None,
    date_to: str | None = None,
    reference_date: date | None = None,
) -> list[dict[str, Any]]:
    cf = get_cashflow_summary(
        business,
        period=period,
        date_from=date_from,
        date_to=date_to,
        reference_date=reference_date,
    )
    rec = get_receivables_summary(business, reference_date)
    pay = get_payables_summary(business, reference_date)

    indicators: list[dict[str, Any]] = []
    date_range = {"date_from": cf["date_from"], "date_to": cf["date_to"], "period": cf["period"]}

    net_move = Decimal(cf["net_cash_movement"])
    inflows = Decimal(cf["total_inflows"])
    overdue_rec = Decimal(rec["overdue_amount"])
    payables_out = Decimal(pay["total_outstanding"])

    if cf["transaction_count"] > 0 and net_move < Decimal("0.00"):
        indicators.append(
            {
                "code": "NEGATIVE_NET_CASH_FLOW",
                "severity": "CRITICAL",
                "title": "Negative Net Cash Movement",
                "explanation": (
                    f"Cash outflows exceeded inflows by {abs(net_move)} {cf['currency']} "
                    f"during the selected period."
                ),
                "supporting_values": {
                    "total_inflows": cf["total_inflows"],
                    "total_outflows": cf["total_outflows"],
                    "net_cash_movement": cf["net_cash_movement"],
                },
                "date_range": date_range,
                "recommended_action": "Review discretionary outflows and prioritize overdue receivable collections.",
            }
        )

    if overdue_rec > Decimal("0.00"):
        ratio = round(float((overdue_rec / inflows) * Decimal("100")), 1) if inflows > 0 else None
        if ratio is None or ratio >= 25.0:
            indicators.append(
                {
                    "code": "HIGH_OVERDUE_RECEIVABLES",
                    "severity": "WARNING" if (ratio or 100) < 50 else "CRITICAL",
                    "title": "Elevated Overdue Receivables",
                    "explanation": (
                        f"Overdue customer invoices total {overdue_rec} {cf['currency']}"
                        + (f" ({ratio}% of period inflows)." if ratio is not None else ".")
                    ),
                    "supporting_values": {
                        "overdue_receivables": str(overdue_rec),
                        "period_inflows": cf["total_inflows"],
                    },
                    "date_range": date_range,
                    "recommended_action": "Send follow-ups on the oldest overdue customer invoices first.",
                }
            )

    if payables_out > Decimal("0.00") and payables_out > inflows and cf["transaction_count"] > 0:
        indicators.append(
            {
                "code": "HIGH_SUPPLIER_PAYABLES",
                "severity": "WARNING",
                "title": "Outstanding Payables Exceed Period Inflows",
                "explanation": (
                    f"Supplier payables ({payables_out} {cf['currency']}) exceed cash inflows "
                    f"({inflows} {cf['currency']}) in the selected window."
                ),
                "supporting_values": {
                    "outstanding_payables": str(payables_out),
                    "period_inflows": cf["total_inflows"],
                },
                "date_range": date_range,
                "recommended_action": "Align supplier payment schedules with expected customer collections.",
            }
        )

    if rec["exposure"]:
        top_cust = rec["exposure"][0]
        if top_cust["exposure_percent"] >= 40.0:
            indicators.append(
                {
                    "code": "CUSTOMER_CONCENTRATION_RISK",
                    "severity": "WARNING",
                    "title": "High Receivable Concentration",
                    "explanation": (
                        f"{top_cust['party_name']} accounts for {top_cust['exposure_percent']}% "
                        f"of outstanding receivables."
                    ),
                    "supporting_values": {
                        "customer": top_cust["party_name"],
                        "outstanding_amount": top_cust["outstanding_amount"],
                        "exposure_percent": top_cust["exposure_percent"],
                    },
                    "date_range": date_range,
                    "recommended_action": "Monitor this customer closely and diversify credit exposure.",
                }
            )

    if cf["period_changes"] and (cf["period_changes"]["outflows_pct"] or 0) >= 20.0:
        pct = cf["period_changes"]["outflows_pct"]
        indicators.append(
            {
                "code": "OUTFLOW_INCREASE",
                "severity": "INFO",
                "title": "Cash Outflows Increased vs Previous Period",
                "explanation": f"Total outflows increased by {pct}% compared to the prior period.",
                "supporting_values": {
                    "current_outflows": cf["total_outflows"],
                    "previous_outflows": cf["previous_period"]["total_outflows"],
                    "change_percent": pct,
                },
                "date_range": date_range,
                "recommended_action": "Inspect top outflow categories for unexpected cost growth.",
            }
        )

    return indicators
