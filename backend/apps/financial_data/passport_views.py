"""API view for the credit passport (Phase 19)."""

from datetime import UTC, datetime

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.responses import success_response
from apps.financial_data.health_views import _reference_date
from apps.financial_data.passport_serializers import CreditPassportEnvelopeSerializer
from apps.financial_data.passport_services import get_credit_passport
from apps.memberships.mixins import BusinessScopedViewMixin


class CreditPassportView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(
        parameters=[OpenApiParameter("reference_date", OpenApiTypes.DATE, required=False)],
        responses=CreditPassportEnvelopeSerializer,
    )
    def get(self, request, business_id):
        # members only, sharing a passport with lenders is not part of this phase
        ctx = self.get_business_context()
        data = get_credit_passport(ctx.business, _reference_date(request))
        now = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        data["generated_at"] = now
        data["financial_health"]["calculated_at"] = now
        return success_response(request, data=data)
