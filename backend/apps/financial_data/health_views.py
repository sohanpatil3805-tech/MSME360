"""API view for the financial health assessment (Phase 18)."""

from datetime import UTC, date, datetime

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import status as http_status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.exceptions import DomainAPIError
from apps.core.responses import success_response
from apps.financial_data.health_serializers import FinancialHealthEnvelopeSerializer
from apps.financial_data.health_services import get_financial_health
from apps.memberships.mixins import BusinessScopedViewMixin
from apps.memberships.models import AccessScope

# the result mixes all three kinds of records, so a lender needs consent for each
REQUIRED_SCOPES = (
    AccessScope.FINANCIAL_TRANSACTIONS,
    AccessScope.INVOICES,
    AccessScope.LOANS,
)


def _reference_date(request) -> date | None:
    raw = request.query_params.get("reference_date")
    if not raw:
        return None
    try:
        value = date.fromisoformat(raw)
    except ValueError:
        value = None
    if value is None or value > date.today() or value.year < 2000:
        raise DomainAPIError(
            message="reference_date must be a past or current date in YYYY-MM-DD format.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    return value


class FinancialHealthView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        parameters=[OpenApiParameter("reference_date", OpenApiTypes.DATE, required=False)],
        responses=FinancialHealthEnvelopeSerializer,
    )
    def get(self, request, business_id):
        for scope in REQUIRED_SCOPES:
            ctx = self.get_business_context(required_grant_scope=scope, allow_lender_read=True)
        data = get_financial_health(ctx.business, _reference_date(request))
        data["calculated_at"] = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        return success_response(request, data=data)
