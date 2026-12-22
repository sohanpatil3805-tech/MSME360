"""Builds the growth advisor response. The rules are in domain/engines/growth_advisor.py."""

from __future__ import annotations

from datetime import date
from typing import Any

from apps.businesses.models import Business
from apps.financial_data.stress_services import assessment_basis, build_picture, has_records
from apps.financial_data.twin_services import advice_data, growth_inputs, recorded_months
from domain.engines import growth_advisor as growth

LIMITATIONS = [
    "This is decision support based on fixed rules. Results are not guaranteed and it is not "
    "financial advice.",
    "No savings or growth figures are promised, because the records cannot prove them.",
    "At most one suggestion is shown for each area. Urgent steps are listed in Cashflow Rescue.",
    "The records do not show market demand, product margins or which costs are essential.",
]


def get_growth_advice(business: Business, reference_date: date | None = None) -> dict[str, Any]:
    picture = build_picture(business, reference_date or date.today())
    data = growth_inputs(business, picture, recorded_months(business, picture))
    items = growth.advise(data)
    return {
        **assessment_basis(picture),
        "has_records": has_records(picture),
        "opportunities": [advice_data(i) for i in items if i.kind == growth.OPPORTUNITY],
        "warnings": [advice_data(i) for i in items if i.kind == growth.WARNING],
        "limitations": LIMITATIONS,
        "engine_version": growth.ENGINE_VERSION,
    }
