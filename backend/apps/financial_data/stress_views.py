"""API views for the cashflow rescue engine and the business stress radar (Phase 20)."""

from datetime import UTC, datetime

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status as http_status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.exceptions import DomainAPIError
from apps.core.responses import success_response
from apps.financial_data import stress_serializers as shapes
from apps.financial_data.health_views import _reference_date
from apps.financial_data.rescue_services import get_cashflow_rescue
from apps.financial_data.stress_services import get_business_stress
from apps.memberships.mixins import BusinessScopedViewMixin
from domain.engines.rescue import CATEGORIES
from domain.engines.stress_config import PRIORITIES, SEVERITIES

REFERENCE_DATE = OpenApiParameter("reference_date", OpenApiTypes.DATE, required=False)


def _choice(request, name: str, allowed: tuple[str, ...]) -> str | None:
    raw = request.query_params.get(name)
    if not raw:
        return None
    value = raw.strip().upper()
    if value not in allowed:
        raise DomainAPIError(
            message=f"{name} must be one of {', '.join(allowed)}.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    return value


def _find(items: list[dict], key: str, value: str, message: str) -> dict:
    for item in items:
        if item[key] == value:
            return item
    raise DomainAPIError(
        message=message, code="NOT_FOUND", status_code=http_status.HTTP_404_NOT_FOUND
    )


class RescueViewBase(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def load(self, request, service) -> dict:
        # members only, the results name customers, suppliers and lenders
        ctx = self.get_business_context()
        data = service(ctx.business, _reference_date(request))
        data["calculated_at"] = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        return data


class CashflowRescueView(RescueViewBase):
    @extend_schema(
        parameters=[REFERENCE_DATE], responses=shapes.CashflowRescueEnvelopeSerializer
    )
    def get(self, request, business_id):
        return success_response(request, data=self.load(request, get_cashflow_rescue))


class RescueRecommendationListView(RescueViewBase):
    @extend_schema(
        operation_id="rescue_recommendations_list",
        parameters=[
            REFERENCE_DATE,
            OpenApiParameter("priority", enum=PRIORITIES, required=False),
            OpenApiParameter("category", enum=CATEGORIES, required=False),
        ],
        responses=shapes.RescueRecommendationListEnvelopeSerializer,
    )
    def get(self, request, business_id):
        self.get_business_context()
        priority = _choice(request, "priority", PRIORITIES)
        category = _choice(request, "category", CATEGORIES)
        items = self.load(request, get_cashflow_rescue)["recommendations"]
        return success_response(
            request,
            data=[
                i
                for i in items
                if priority in (None, i["priority"]) and category in (None, i["category"])
            ],
        )


class RescueRecommendationDetailView(RescueViewBase):
    @extend_schema(
        parameters=[REFERENCE_DATE], responses=shapes.RescueRecommendationEnvelopeSerializer
    )
    def get(self, request, business_id, recommendation_id):
        items = self.load(request, get_cashflow_rescue)["recommendations"]
        item = _find(
            items,
            "id",
            recommendation_id,
            "This recommendation was not found. It may no longer apply to the current records.",
        )
        return success_response(request, data=item)


class BusinessStressView(RescueViewBase):
    @extend_schema(
        parameters=[REFERENCE_DATE], responses=shapes.BusinessStressEnvelopeSerializer
    )
    def get(self, request, business_id):
        return success_response(request, data=self.load(request, get_business_stress))


class StressIndicatorListView(RescueViewBase):
    @extend_schema(
        operation_id="stress_indicators_list",
        parameters=[REFERENCE_DATE, OpenApiParameter("severity", enum=SEVERITIES, required=False)],
        responses=shapes.StressIndicatorListEnvelopeSerializer,
    )
    def get(self, request, business_id):
        self.get_business_context()
        severity = _choice(request, "severity", SEVERITIES)
        items = self.load(request, get_business_stress)["indicators"]
        return success_response(
            request, data=[i for i in items if severity in (None, i["severity"])]
        )


class StressIndicatorDetailView(RescueViewBase):
    @extend_schema(
        parameters=[REFERENCE_DATE], responses=shapes.StressIndicatorEnvelopeSerializer
    )
    def get(self, request, business_id, indicator_key):
        items = self.load(request, get_business_stress)["indicators"]
        item = _find(items, "key", indicator_key.upper(), "This stress indicator does not exist.")
        return success_response(request, data=item)
