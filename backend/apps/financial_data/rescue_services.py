"""Builds the cashflow rescue response. The rules are in domain/engines/rescue.py."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from apps.businesses.models import Business
from apps.financial_data.health_services import _evidence, _number
from apps.financial_data.stress_services import (
    DISCLAIMER,
    NO_BANK_BALANCE,
    assessment_basis,
    build_picture,
    has_records,
)
from domain.engines import stress_config as config
from domain.engines.rescue import (
    ENGINE_VERSION,
    Obligations,
    Recommendation,
    build_rescue,
)
from domain.engines.stress_radar import ZERO, RadarResult
from domain.money import quantize_money


def _money(value: Decimal | None) -> str | None:
    return None if value is None else str(quantize_money(value))


def _recommendation(item: Recommendation) -> dict[str, Any]:
    return {
        "id": item.id,
        "code": item.code,
        "category": item.category,
        "title": item.title,
        "description": item.description,
        "reason": item.reason,
        "potential_impact": item.impact,
        "suggested_action": item.action,
        "amount": _money(item.amount),
        "due_date": item.due_date.isoformat() if item.due_date else None,
        "priority": item.priority,
        "priority_score": float(item.priority_score),
        "priority_factors": [
            {
                "key": f.key,
                "label": f.label,
                "score": float(f.score),
                "weight": float(f.weight),
                "detail": f.detail,
            }
            for f in item.factors
        ],
        "confidence": item.confidence,
        "evidence": _evidence(item.evidence),
        "related": [
            {
                "type": r.kind,
                "id": r.id,
                "label": r.label,
                "amount": _money(r.amount),
                "detail": r.detail,
            }
            for r in item.related
        ],
        "related_total": item.related_total,
    }


def _liquidity(radar: RadarResult, obligations: Obligations) -> dict[str, Any]:
    cash_flow = radar.by_key[config.NEGATIVE_CASH_FLOW]
    forecast = radar.by_key[config.FORECAST_SHORTFALL]
    checks = [
        ("Cash flow, last 3 months", cash_flow.severity),
        ("Forecast, next 3 months", forecast.severity),
        ("Payments due in 30 days", obligations.severity),
    ]
    known = [(label, s) for label, s in checks if s is not None]
    worst = max(known, key=lambda c: config.SEVERITIES.index(c[1]), default=None)
    if worst is None:
        text = "There are not enough records to judge liquidity."
    elif worst[1] == config.HEALTHY:
        text = "None of the liquidity checks that could be done shows a problem."
    else:
        text = f"Set by the worst check: {worst[0].lower()}."
    return {
        "status": worst[1] if worst else "INSUFFICIENT_DATA",
        "explanation": text,
        "checks": [{"label": label, "severity": severity} for label, severity in checks],
    }


def get_cashflow_rescue(business: Business, reference_date: date | None = None) -> dict[str, Any]:
    picture = build_picture(business, reference_date or date.today())
    radar_inputs = picture.inputs.radar
    result = build_rescue(picture.inputs, picture.radar)
    items = [_recommendation(r) for r in result.recommendations]
    owed = result.obligations
    forecast = radar_inputs.forecast
    overdue = [i for i in picture.inputs.receivables if i.days_overdue > 0]
    return {
        **assessment_basis(picture),
        "has_records": has_records(picture),
        "liquidity": _liquidity(picture.radar, owed),
        "available_cash": {"amount": None, "status": "UNAVAILABLE", "reason": NO_BANK_BALANCE},
        "upcoming_payments": {
            "days": 30,
            "overdue_bills": _money(owed.overdue_bills),
            "bills_due": _money(owed.bills_due_soon),
            "loan_instalments_due": _money(owed.loans_due_soon),
            "total": _money(owed.total),
            "percent_of_monthly_inflow": _number(owed.share_of_inflow),
            "severity": owed.severity,
        },
        "projected_net_movement": {
            "amount": _money(forecast.inflow - forecast.outflow) if forecast else None,
            "confidence": forecast.confidence if forecast else None,
            "reason": radar_inputs.forecast_reason,
        },
        "overdue_receivables": {
            "amount": _money(sum((i.outstanding for i in overdue), ZERO)),
            "invoice_count": len(overdue),
        },
        "counts": {
            "total": len(items),
            **{
                name.lower(): sum(1 for i in items if i["priority"] == name)
                for name in config.PRIORITIES
            },
        },
        "risks": [
            {
                "code": r.code,
                "title": r.title,
                "status": r.status,
                "severity": r.severity,
                "explanation": r.explanation,
                "evidence": _evidence(r.evidence),
            }
            for r in result.risks
        ],
        "recommendations": items,
        "priority_method": {
            "weights": {k: float(v) for k, v in config.PRIORITY_WEIGHTS.items()},
            "minimums": [
                {"priority": name, "minimum": float(m)} for name, m in config.PRIORITY_MINIMUMS
            ],
            "confidence_factors": {k: float(v) for k, v in config.CONFIDENCE_FACTORS.items()},
        },
        "limitations": [
            DISCLAIMER,
            f"{NO_BANK_BALANCE} The page cannot say when the money would run out.",
            "Amounts of different suggestions must not be added together. Some bring money in, "
            "some only move or settle what you owe.",
            "Loans without an instalment amount or a next payment date are not in the upcoming "
            "payments.",
            "The weights and thresholds are initial values chosen by judgement.",
        ],
        "engine_version": ENGINE_VERSION,
    }
