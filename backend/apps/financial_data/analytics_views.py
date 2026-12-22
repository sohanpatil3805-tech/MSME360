"""DRF API views for Financial Analytics and Forecasting (Phase 17)."""

from datetime import date

from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.responses import success_response
from apps.financial_data.analytics_services import (
    evaluate_forecast_accuracy,
    forecast_cashflow,
    forecast_revenue,
    get_analytics_overview,
    get_customer_analytics,
    get_expense_analytics,
    get_revenue_analytics,
    get_supplier_analytics,
)
from apps.memberships.mixins import BusinessScopedViewMixin
from apps.memberships.models import AccessScope


def _parse_ref_date(request) -> date | None:
    raw = request.query_params.get("reference_date")
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return None


class AnalyticsOverviewView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        p = request.query_params
        data = get_analytics_overview(
            ctx.business,
            period=p.get("period", "12m"),
            date_from=p.get("date_from"),
            date_to=p.get("date_to"),
            reference_date=_parse_ref_date(request),
        )
        return success_response(request, data=data)


class AnalyticsRevenueView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        p = request.query_params
        data = get_revenue_analytics(
            ctx.business,
            period=p.get("period", "12m"),
            date_from=p.get("date_from"),
            date_to=p.get("date_to"),
            reference_date=_parse_ref_date(request),
        )
        return success_response(request, data=data)


class AnalyticsExpensesView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        p = request.query_params
        data = get_expense_analytics(
            ctx.business,
            period=p.get("period", "12m"),
            date_from=p.get("date_from"),
            date_to=p.get("date_to"),
            reference_date=_parse_ref_date(request),
        )
        return success_response(request, data=data)


class AnalyticsCustomersView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        return success_response(
            request,
            data=get_customer_analytics(ctx.business, _parse_ref_date(request)),
        )


class AnalyticsSuppliersView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        return success_response(
            request,
            data=get_supplier_analytics(ctx.business, _parse_ref_date(request)),
        )


class RevenueForecastView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        return success_response(
            request,
            data=forecast_revenue(
                ctx.business,
                horizon=request.query_params.get("horizon", "90d"),
                reference_date=_parse_ref_date(request),
            ),
        )


class CashflowForecastView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        return success_response(
            request,
            data=forecast_cashflow(
                ctx.business,
                horizon=request.query_params.get("horizon", "90d"),
                reference_date=_parse_ref_date(request),
            ),
        )


class ForecastAccuracyView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        return success_response(
            request,
            data=evaluate_forecast_accuracy(ctx.business, _parse_ref_date(request)),
        )
