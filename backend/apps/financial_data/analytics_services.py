"""Financial Analytics and Explainable Statistical Forecasting Engine (Phase 17).

Reuses Phase 16 ORM aggregation helpers (cashflow_services.py).
All calculations use Decimal precision; forecasts use transparent moving-average
and dampened linear-trend methods with explicit confidence classifications.
Never fabricates historical data, COGS, bank balances, or guaranteed predictions.
"""

from __future__ import annotations

import math
from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from django.db.models import Count, Max, Min, Sum

from apps.businesses.models import Business
from apps.financial_data.cashflow_services import (
    _safe_pct_change,
    _tx_qs,
    get_cashflow_categories,
    get_cashflow_summary,
    get_cashflow_trends,
    get_payables_summary,
    get_receivables_summary,
    resolve_date_window,
)
from apps.financial_data.models import (
    TransactionDirection,
)
from domain.money import quantize_money

HORIZON_MONTHS: dict[str, int] = {
    "30d": 1,
    "60d": 2,
    "90d": 3,
    "6m": 6,
    "180d": 6,
    "12m": 12,
}

MIN_FORECAST_MONTHS = 3


def _shift_month(year: int, month: int, offset: int) -> tuple[int, int]:
    total = year * 12 + (month - 1) + offset
    return total // 12, (total % 12) + 1


def _resolve_fy_window(
    period: str, reference_date: date | None = None
) -> tuple[str, str | None, str | None]:
    """Handle Indian Financial Year (Apr 1 – Mar 31) windows cleanly."""
    today = reference_date or date.today()
    p = (period or "12m").strip().lower()
    if p == "current_fy":
        fy_start_year = today.year if today.month >= 4 else today.year - 1
        return "custom", date(fy_start_year, 4, 1).isoformat(), today.isoformat()
    if p == "previous_fy":
        fy_start_year = (today.year - 1) if today.month >= 4 else today.year - 2
        return (
            "custom",
            date(fy_start_year, 4, 1).isoformat(),
            date(fy_start_year + 1, 3, 31).isoformat(),
        )
    if p == "12m":
        return "custom", (today - timedelta(days=364)).isoformat(), today.isoformat()
    if p == "6m":
        return "180d", None, None
    return p, None, None


def _months_covered(
    business: Business, start: date | None, end: date | None, today: date
) -> Decimal:
    """Length of the window in calendar months, a part month counts by its days.

    Months before the first record and days after today are left out. A shorter window
    counts as one month so that a few days are never scaled up.
    """
    limits = _tx_qs(business, None, None).aggregate(
        first=Min("transaction_date"), last=Max("transaction_date")
    )
    if limits["first"] is None:
        return Decimal("0")
    first_day = limits["first"].replace(day=1)
    last_day = max(today, limits["last"])
    start = max(start or first_day, first_day)
    end = min(end or last_day, last_day)
    if end < start:
        return Decimal("0")

    def position(day: date, days_done: int) -> Decimal:
        days_in_month = monthrange(day.year, day.month)[1]
        return day.year * 12 + day.month + Decimal(days_done) / days_in_month

    months = position(end, end.day) - position(start, start.day - 1)
    return max(Decimal("1"), months.quantize(Decimal("0.01")))


def monthly_average(total: Decimal, months: Decimal | int) -> Decimal:
    return quantize_money(total / months) if months else Decimal("0.00")


def get_analytics_overview(
    business: Business,
    *,
    period: str = "12m",
    date_from: str | None = None,
    date_to: str | None = None,
    reference_date: date | None = None,
) -> dict[str, Any]:
    if not (date_from or date_to):
        eff_p, fy_from, fy_to = _resolve_fy_window(period, reference_date)
    else:
        eff_p, fy_from, fy_to = "custom", date_from, date_to

    cf = get_cashflow_summary(
        business,
        period=eff_p,
        date_from=fy_from,
        date_to=fy_to,
        reference_date=reference_date,
    )
    trends = get_cashflow_trends(
        business,
        period=eff_p,
        date_from=fy_from,
        date_to=fy_to,
        reference_date=reference_date,
    )

    series = trends["series"]
    monthly_rows = series
    if trends["granularity"] != "monthly":
        # short windows have daily or weekly rows, those must not be counted as months
        monthly_rows = get_cashflow_trends(
            business,
            period=eff_p,
            date_from=fy_from,
            date_to=fy_to,
            reference_date=reference_date,
            monthly=True,
        )["series"]
    total_rev = Decimal(cf["total_revenue"])
    total_exp = Decimal(cf["total_expenses"])
    net_profit = quantize_money(total_rev - total_exp)
    margin_pct = (
        round(float((net_profit / total_rev) * Decimal("100")), 1)
        if total_rev > Decimal("0.00")
        else None
    )

    average_months = _months_covered(
        business,
        date.fromisoformat(cf["date_from"]) if cf["date_from"] else None,
        date.fromisoformat(cf["date_to"]) if cf["date_to"] else None,
        reference_date or date.today(),
    )

    best_month = max(series, key=lambda r: Decimal(r["revenue"]), default=None)
    weakest_month = min(series, key=lambda r: Decimal(r["revenue"]), default=None)

    rev_growth = None
    exp_growth = None
    if cf["previous_period"] is not None:
        prev_start = date.fromisoformat(cf["previous_period"]["date_from"])
        prev_end = date.fromisoformat(cf["previous_period"]["date_to"])
        prev_cf = get_cashflow_summary(
            business,
            period="custom",
            date_from=prev_start.isoformat(),
            date_to=prev_end.isoformat(),
            reference_date=reference_date,
        )
        rev_growth = _safe_pct_change(total_rev, Decimal(prev_cf["total_revenue"]))
        exp_growth = _safe_pct_change(total_exp, Decimal(prev_cf["total_expenses"]))

    return {
        "currency": cf["currency"],
        "period": period,
        "date_from": cf["date_from"],
        "date_to": cf["date_to"],
        "total_revenue": str(total_rev),
        "total_expenses": str(total_exp),
        "gross_profit": None,
        "gross_profit_reason": "Cost-of-goods-sold (COGS) is not separately tracked in the current ledger model.",
        "net_profit": str(net_profit),
        "profit_margin_percent": margin_pct,
        "net_cash_movement": cf["net_cash_movement"],
        "total_inflows": cf["total_inflows"],
        "total_outflows": cf["total_outflows"],
        "revenue_growth_percent": rev_growth,
        "expense_growth_percent": exp_growth,
        "avg_monthly_revenue": str(monthly_average(total_rev, average_months)),
        "avg_monthly_expenses": str(monthly_average(total_exp, average_months)),
        "average_months": float(average_months),
        "best_period": best_month,
        "weakest_period": weakest_month,
        "months_with_data": len(monthly_rows),
        "transaction_count": cf["transaction_count"],
        "granularity": trends["granularity"],
        "monthly_series": series,
    }


def get_revenue_analytics(
    business: Business,
    *,
    period: str = "12m",
    date_from: str | None = None,
    date_to: str | None = None,
    reference_date: date | None = None,
) -> dict[str, Any]:
    overview = get_analytics_overview(
        business,
        period=period,
        date_from=date_from,
        date_to=date_to,
        reference_date=reference_date,
    )
    series = overview["monthly_series"]
    mom_growth = []
    for idx, row in enumerate(series):
        prev_rev = Decimal(series[idx - 1]["revenue"]) if idx > 0 else None
        pct = _safe_pct_change(Decimal(row["revenue"]), prev_rev) if prev_rev is not None else None
        mom_growth.append({**row, "mom_growth_percent": pct})

    return {
        "currency": overview["currency"],
        "total_revenue": overview["total_revenue"],
        "avg_monthly_revenue": overview["avg_monthly_revenue"],
        "revenue_growth_percent": overview["revenue_growth_percent"],
        "best_period": overview["best_period"],
        "weakest_period": overview["weakest_period"],
        "series": mom_growth,
    }


def get_expense_analytics(
    business: Business,
    *,
    period: str = "12m",
    date_from: str | None = None,
    date_to: str | None = None,
    reference_date: date | None = None,
) -> dict[str, Any]:
    if not (date_from or date_to):
        eff_p, fy_from, fy_to = _resolve_fy_window(period, reference_date)
    else:
        eff_p, fy_from, fy_to = "custom", date_from, date_to

    start, end, prev_start, prev_end, _ = resolve_date_window(
        period=eff_p,
        date_from_str=fy_from,
        date_to_str=fy_to,
        reference_date=reference_date,
    )
    cats = get_cashflow_categories(
        business, period=eff_p, date_from=fy_from, date_to=fy_to, reference_date=reference_date
    )
    # owner draws and bank transfers are not expenses, so these add up to total_expenses
    current = cats["expenses"]

    insights: list[str] = []
    prev_map: dict[str, Decimal] = {}
    if prev_start and prev_end:
        prev_cats = get_cashflow_categories(
            business,
            period="custom",
            date_from=prev_start.isoformat(),
            date_to=prev_end.isoformat(),
            reference_date=reference_date,
        )
        prev_map = {r["category"]: Decimal(r["amount"]) for r in prev_cats["expenses"]}
        for item in current[:5]:
            cat_name = item["category"]
            cur_amt = Decimal(item["amount"])
            prev_amt = prev_map.get(cat_name, Decimal("0.00"))
            pct = _safe_pct_change(cur_amt, prev_amt)
            if pct is not None and abs(pct) >= 15.0:
                direction = "increased" if pct > 0 else "decreased"
                label = cat_name.replace("_", " ").title()
                insights.append(
                    f"{label} expenses {direction} by {abs(pct)}% compared with the previous period."
                )

    top_share = sum((c.get("share_percent", 0.0) for c in current[:3]), 0.0)
    return {
        "currency": cats["currency"],
        "date_from": start.isoformat() if start else None,
        "date_to": end.isoformat() if end else None,
        "categories": current,
        "top_3_concentration_percent": round(top_share, 1),
        "change_insights": insights,
    }


def get_customer_analytics(
    business: Business, reference_date: date | None = None
) -> dict[str, Any]:
    rec = get_receivables_summary(business, reference_date)
    linked = _tx_qs(business, None, None).filter(
        direction=TransactionDirection.CREDIT, customer__isnull=False
    )
    tx_rows = list(
        linked.values("customer_id", "customer__name")
        .annotate(total_received=Sum("amount"), tx_count=Count("id"))
        .order_by("-total_received")[:10]
    )
    # every linked customer counts here, only the list below is cut to 10
    total_linked = linked.aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
    top_customers = [
        {
            "customer_id": str(r["customer_id"]),
            "customer_name": r["customer__name"],
            "total_received": str(quantize_money(r["total_received"])),
            "transaction_count": r["tx_count"],
            "share_percent": round(float((r["total_received"] / total_linked) * Decimal("100")), 1)
            if total_linked > 0
            else 0.0,
        }
        for r in tx_rows
    ]
    return {
        "currency": business.preferred_currency or "INR",
        "total_linked_customer_receipts": str(quantize_money(total_linked)),
        "top_customers_by_receipts": top_customers,
        "outstanding_receivables": rec["total_outstanding"],
        "overdue_receivables": rec["overdue_amount"],
        "receivables_exposure": rec["exposure"],
    }


def get_supplier_analytics(
    business: Business, reference_date: date | None = None
) -> dict[str, Any]:
    pay = get_payables_summary(business, reference_date)
    linked = _tx_qs(business, None, None).filter(
        direction=TransactionDirection.DEBIT, supplier__isnull=False
    )
    tx_rows = list(
        linked.values("supplier_id", "supplier__name")
        .annotate(total_paid=Sum("amount"), tx_count=Count("id"))
        .order_by("-total_paid")[:10]
    )
    total_linked = linked.aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
    top_suppliers = [
        {
            "supplier_id": str(r["supplier_id"]),
            "supplier_name": r["supplier__name"],
            "total_paid": str(quantize_money(r["total_paid"])),
            "transaction_count": r["tx_count"],
            "share_percent": round(float((r["total_paid"] / total_linked) * Decimal("100")), 1)
            if total_linked > 0
            else 0.0,
        }
        for r in tx_rows
    ]
    return {
        "currency": business.preferred_currency or "INR",
        "total_linked_supplier_payments": str(quantize_money(total_linked)),
        "top_suppliers_by_payments": top_suppliers,
        "outstanding_payables": pay["total_outstanding"],
        "overdue_payables": pay["overdue_amount"],
        "payables_exposure": pay["exposure"],
    }


def _weighted_moving_average(values: list[float]) -> float:
    recent = values[-3:]
    weights = list(range(1, len(recent) + 1))
    return sum(v * w for v, w in zip(recent, weights, strict=False)) / sum(weights)


def _linear_slope(values: list[float]) -> tuple[float, float]:
    n = len(values)
    if n < 2:
        return values[-1] if values else 0.0, 0.0
    xs = list(range(n))
    x_mean = sum(xs) / n
    y_mean = sum(values) / n
    num = sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, values, strict=False))
    den = sum((x - x_mean) ** 2 for x in xs)
    slope = num / den if den > 0 else 0.0
    intercept = y_mean - slope * x_mean
    return intercept, slope


def _std_dev(values: list[float]) -> float:
    if len(values) < 2:
        return 0.0
    mean = sum(values) / len(values)
    variance = sum((v - mean) ** 2 for v in values) / (len(values) - 1)
    return math.sqrt(variance)


def _classify_confidence(count: int, values: list[float]) -> tuple[str, str]:
    if count < MIN_FORECAST_MONTHS:
        return (
            "INSUFFICIENT_DATA",
            "At least 3 monthly observations are required for a reliable forecast.",
        )
    mean = sum(values) / count if count else 0.0
    std = _std_dev(values)
    cv = (std / abs(mean)) if abs(mean) > 0 else 1.0
    if count >= 10 and cv < 0.25:
        return "HIGHER", f"Based on {count} months of consistent history (CV={cv:.2f})."
    if count >= 6 and cv < 0.45:
        return (
            "MODERATE",
            f"Based on {count} months of history with moderate variability (CV={cv:.2f}).",
        )
    return "LOW", f"Limited history ({count} months) or high volatility (CV={cv:.2f})."


def _project_series(
    values: list[float], steps: int, *, non_negative: bool = True
) -> tuple[str, list[dict[str, float]]]:
    n = len(values)
    wma = _weighted_moving_average(values)
    std = _std_dev(values)

    if n >= 6:
        method = "DAMPENED_LINEAR_TREND_WMA"
        intercept, slope = _linear_slope(values)
        damped_slope = slope * 0.5  # conservative dampening to avoid runaway projections
        base_last = intercept + slope * (n - 1)
        anchor = 0.5 * wma + 0.5 * base_last
    else:
        method = "WEIGHTED_MOVING_AVERAGE"
        damped_slope = 0.0
        anchor = wma

    out = []
    for step in range(1, steps + 1):
        point = anchor + damped_slope * step
        band = std * (0.8 + 0.15 * step)
        low = point - band
        high = point + band
        if non_negative:
            point = max(0.0, point)
            low = max(0.0, low)
            high = max(point, high)
        out.append({"value": round(point, 2), "lower": round(low, 2), "upper": round(high, 2)})
    return method, out


def _monthly_history(
    business: Business, reference_date: date | None = None
) -> list[dict[str, Any]]:
    trends = get_cashflow_trends(business, period="all", reference_date=reference_date)
    return trends["series"]


def forecast_revenue(
    business: Business,
    *,
    horizon: str = "90d",
    reference_date: date | None = None,
) -> dict[str, Any]:
    steps = HORIZON_MONTHS.get(horizon.lower(), 3)
    history = _monthly_history(business, reference_date)
    rev_values = [float(Decimal(r["revenue"])) for r in history]
    confidence, conf_reason = _classify_confidence(len(rev_values), rev_values)

    if len(rev_values) < MIN_FORECAST_MONTHS:
        return {
            "currency": business.preferred_currency or "INR",
            "horizon": horizon,
            "status": "INSUFFICIENT_DATA",
            "message": "Not enough historical data to generate a reliable forecast.",
            "method": None,
            "confidence": confidence,
            "confidence_reason": conf_reason,
            "assumptions": ["Minimum 3 monthly revenue observations required."],
            "historical": [{"period": r["period"], "revenue": r["revenue"]} for r in history],
            "forecast": [],
        }

    last_period = history[-1]["period"]
    ly, lm = int(last_period[:4]), int(last_period[5:7])
    method, projected = _project_series(rev_values, steps, non_negative=True)

    forecast_points = []
    for idx, proj in enumerate(projected, start=1):
        fy, fm = _shift_month(ly, lm, idx)
        forecast_points.append(
            {
                "period": f"{fy:04d}-{fm:02d}",
                "predicted_revenue": str(quantize_money(Decimal(str(proj["value"])))),
                "lower_bound": str(quantize_money(Decimal(str(proj["lower"])))),
                "upper_bound": str(quantize_money(Decimal(str(proj["upper"])))),
            }
        )

    return {
        "currency": business.preferred_currency or "INR",
        "horizon": horizon,
        "status": "READY",
        "message": "Statistical projection based on historical monthly revenue (not a guaranteed outcome).",
        "method": method,
        "confidence": confidence,
        "confidence_reason": conf_reason,
        "assumptions": [
            "Derived solely from recorded operating credit transactions.",
            "Linear trend slope is conservatively dampened by 50% when >= 6 months exist.",
            "Forecast bands represent ±1.0 historical standard deviation widened by horizon.",
        ],
        "historical": [{"period": r["period"], "revenue": r["revenue"]} for r in history],
        "forecast": forecast_points,
    }


def forecast_cashflow(
    business: Business,
    *,
    horizon: str = "90d",
    reference_date: date | None = None,
) -> dict[str, Any]:
    steps = HORIZON_MONTHS.get(horizon.lower(), 3)
    history = _monthly_history(business, reference_date)
    in_vals = [float(Decimal(r["inflow"])) for r in history]
    out_vals = [float(Decimal(r["outflow"])) for r in history]
    net_vals = [float(Decimal(r["net_cash_flow"])) for r in history]
    confidence, conf_reason = _classify_confidence(len(net_vals), net_vals)

    if len(history) < MIN_FORECAST_MONTHS:
        return {
            "currency": business.preferred_currency or "INR",
            "horizon": horizon,
            "status": "INSUFFICIENT_DATA",
            "message": "Not enough historical data to generate a reliable forecast.",
            "method": None,
            "confidence": confidence,
            "confidence_reason": conf_reason,
            "opening_cash_note": "Opening bank balance is unavailable; reporting projected net cash movement only.",
            "assumptions": ["Minimum 3 monthly cash-flow observations required."],
            "historical": history,
            "forecast": [],
        }

    last_period = history[-1]["period"]
    ly, lm = int(last_period[:4]), int(last_period[5:7])
    method, in_proj = _project_series(in_vals, steps, non_negative=True)
    _, out_proj = _project_series(out_vals, steps, non_negative=True)

    forecast_points = []
    for idx in range(steps):
        fy, fm = _shift_month(ly, lm, idx + 1)
        pin = quantize_money(Decimal(str(in_proj[idx]["value"])))
        pout = quantize_money(Decimal(str(out_proj[idx]["value"])))
        pnet = quantize_money(pin - pout)
        forecast_points.append(
            {
                "period": f"{fy:04d}-{fm:02d}",
                "projected_inflow": str(pin),
                "projected_outflow": str(pout),
                "projected_net_cash_movement": str(pnet),
            }
        )

    return {
        "currency": business.preferred_currency or "INR",
        "horizon": horizon,
        "status": "READY",
        "message": "Projected net cash movement from historical inflows/outflows (not a bank balance prediction).",
        "method": method,
        "confidence": confidence,
        "confidence_reason": conf_reason,
        "opening_cash_note": "Opening bank balance is unavailable; reporting projected net cash movement only.",
        "assumptions": [
            "Projects inflows and outflows independently using historical monthly series.",
            "Excludes transactions marked EXCLUDED from reconciliation.",
            "Does not assume a zero opening cash balance.",
        ],
        "historical": history,
        "forecast": forecast_points,
    }


def evaluate_forecast_accuracy(
    business: Business,
    reference_date: date | None = None,
) -> dict[str, Any]:
    """One-step-ahead backtest over historical revenue months to measure MAE."""
    history = _monthly_history(business, reference_date)
    if len(history) < MIN_FORECAST_MONTHS + 1:
        return {
            "status": "INSUFFICIENT_DATA",
            "message": "At least 4 monthly observations are required to backtest forecast accuracy.",
            "evaluated_months": 0,
            "mae": None,
            "details": [],
        }

    rev_vals = [float(Decimal(r["revenue"])) for r in history]
    eval_rows = []
    abs_errors = []

    for idx in range(MIN_FORECAST_MONTHS, len(rev_vals)):
        train = rev_vals[:idx]
        actual = rev_vals[idx]
        _, proj = _project_series(train, 1, non_negative=True)
        predicted = proj[0]["value"]
        err = abs(actual - predicted)
        abs_errors.append(err)
        eval_rows.append(
            {
                "period": history[idx]["period"],
                "actual": str(quantize_money(Decimal(str(actual)))),
                "predicted": str(quantize_money(Decimal(str(predicted)))),
                "absolute_error": str(quantize_money(Decimal(str(err)))),
            }
        )

    mae = round(sum(abs_errors) / len(abs_errors), 2)
    return {
        "status": "EVALUATED",
        "currency": business.preferred_currency or "INR",
        "evaluated_months": len(eval_rows),
        "mae": str(quantize_money(Decimal(str(mae)))),
        "limitations": "Small-sample rolling backtest; MAE reflects historical volatility, not future guarantee.",
        "details": eval_rows,
    }
