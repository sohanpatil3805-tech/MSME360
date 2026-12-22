"""API views for the business digital twin and the growth advisor (Phase 21)."""

from drf_spectacular.utils import OpenApiParameter, extend_schema

from apps.core.exceptions import DomainAPIError
from apps.core.responses import success_response
from apps.financial_data import twin_serializers as shapes
from apps.financial_data.growth_services import get_growth_advice
from apps.financial_data.stress_views import REFERENCE_DATE, RescueViewBase
from apps.financial_data.twin_services import get_twin_baseline, simulate
from domain.engines.digital_twin import HORIZONS


def _horizon(request) -> int:
    raw = request.query_params.get("horizon", "6")
    if raw not in [str(months) for months in HORIZONS]:
        raise DomainAPIError(
            message=f"horizon must be one of {', '.join(str(m) for m in HORIZONS)}.",
            code="VALIDATION_ERROR",
        )
    return int(raw)


class DigitalTwinBaselineView(RescueViewBase):
    @extend_schema(
        parameters=[REFERENCE_DATE, OpenApiParameter("horizon", int, enum=HORIZONS)],
        responses=shapes.TwinBaselineEnvelopeSerializer,
    )
    def get(self, request, business_id):
        self.get_business_context()
        horizon = _horizon(request)
        return success_response(
            request,
            data=self.load(request, lambda b, day: get_twin_baseline(b, day, horizon)),
        )


class DigitalTwinSimulateView(RescueViewBase):
    """A POST because the scenario is sent as a body. It writes nothing to the database."""

    @extend_schema(
        parameters=[REFERENCE_DATE],
        request=shapes.SimulationRequestSerializer,
        responses=shapes.SimulationEnvelopeSerializer,
    )
    def post(self, request, business_id):
        # access is checked before the input, so an outsider learns nothing from it
        self.get_business_context()
        form = shapes.SimulationRequestSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        scenario = form.to_scenario()
        horizon = form.validated_data["horizon_months"]
        return success_response(
            request,
            data=self.load(request, lambda b, day: simulate(b, scenario, horizon, day)),
        )


class GrowthAdvisorView(RescueViewBase):
    @extend_schema(
        parameters=[REFERENCE_DATE], responses=shapes.GrowthAdvisorEnvelopeSerializer
    )
    def get(self, request, business_id):
        return success_response(request, data=self.load(request, get_growth_advice))
