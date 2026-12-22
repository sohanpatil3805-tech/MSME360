"""DRF API views for Cash-flow and Working-capital Intelligence (Phase 16)."""

from datetime import date

from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.responses import success_response
from apps.financial_data.cashflow_services import (
    get_cashflow_categories,
    get_cashflow_indicators,
    get_cashflow_summary,
    get_cashflow_trends,
    get_payables_summary,
    get_receivables_summary,
    get_working_capital_summary,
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


class CashflowSummaryView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        params = request.query_params
        data = get_cashflow_summary(
            ctx.business,
            period=params.get("period", "all"),
            date_from=params.get("date_from"),
            date_to=params.get("date_to"),
            reference_date=_parse_ref_date(request),
        )
        return success_response(request, data=data)


class CashflowTrendsView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        params = request.query_params
        data = get_cashflow_trends(
            ctx.business,
            period=params.get("period", "all"),
            date_from=params.get("date_from"),
            date_to=params.get("date_to"),
            reference_date=_parse_ref_date(request),
            monthly=params.get("granularity") == "monthly",
        )
        return success_response(request, data=data)


class CashflowCategoriesView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        params = request.query_params
        data = get_cashflow_categories(
            ctx.business,
            period=params.get("period", "all"),
            date_from=params.get("date_from"),
            date_to=params.get("date_to"),
            reference_date=_parse_ref_date(request),
        )
        return success_response(request, data=data)


class ReceivablesSummaryView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        return success_response(
            request,
            data=get_receivables_summary(ctx.business, _parse_ref_date(request)),
        )


class ReceivablesAgeingView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        rec = get_receivables_summary(ctx.business, _parse_ref_date(request))
        return success_response(
            request,
            data={
                "currency": rec["currency"],
                "total_outstanding": rec["total_outstanding"],
                "ageing": rec["ageing"],
                "exposure": rec["exposure"],
                "oldest_overdue": rec["oldest_overdue"],
            },
        )


class PayablesSummaryView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        return success_response(
            request,
            data=get_payables_summary(ctx.business, _parse_ref_date(request)),
        )


class PayablesAgeingView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        pay = get_payables_summary(ctx.business, _parse_ref_date(request))
        return success_response(
            request,
            data={
                "currency": pay["currency"],
                "total_outstanding": pay["total_outstanding"],
                "ageing": pay["ageing"],
                "exposure": pay["exposure"],
                "oldest_overdue": pay["oldest_overdue"],
            },
        )


class WorkingCapitalSummaryView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        return success_response(
            request,
            data=get_working_capital_summary(ctx.business, _parse_ref_date(request)),
        )


class CashflowIndicatorsView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        params = request.query_params
        data = get_cashflow_indicators(
            ctx.business,
            period=params.get("period", "90d"),
            date_from=params.get("date_from"),
            date_to=params.get("date_to"),
            reference_date=_parse_ref_date(request),
        )
        return success_response(request, data=data)
