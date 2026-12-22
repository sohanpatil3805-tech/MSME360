"""DRF API views for Financial Data Quality and Reconciliation (Phase 15)."""

from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.responses import success_response
from apps.financial_data.quality_services import (
    get_finding,
    get_quality_summary,
    get_reconciliation_summary,
    list_findings,
    run_quality_analysis,
    update_finding_review,
)
from apps.memberships.mixins import BusinessScopedViewMixin
from apps.memberships.models import AccessScope


class QualitySummaryView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        return success_response(request, data=get_quality_summary(ctx.business))


class QualityAnalyseView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        state = run_quality_analysis(business=ctx.business, actor=request.user, request=request)
        return success_response(request, data=state["summary"])


class QualityFindingListView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        params = request.query_params
        items = list_findings(
            ctx.business,
            category=params.get("category"),
            severity=params.get("severity"),
            finding_type=params.get("finding_type"),
            status=params.get("status"),
            search=params.get("search"),
        )
        return success_response(request, data=items)


class QualityFindingDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id, finding_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        return success_response(request, data=get_finding(ctx.business, finding_id))

    def patch(self, request, business_id, finding_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        updated = update_finding_review(
            business=ctx.business,
            finding_id=finding_id,
            actor=request.user,
            status_value=request.data.get("status"),
            resolution_note=request.data.get("resolution_note"),
            request=request,
        )
        return success_response(request, data=updated)


class ReconciliationSummaryView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        return success_response(request, data=get_reconciliation_summary(ctx.business))


class ReconciliationFindingListView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        params = request.query_params
        items = list_findings(
            ctx.business,
            category="RECONCILIATION",
            severity=params.get("severity"),
            finding_type=params.get("finding_type"),
            status=params.get("status"),
            search=params.get("search"),
        )
        return success_response(request, data=items)


class ReconciliationRunView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        state = run_quality_analysis(business=ctx.business, actor=request.user, request=request)
        return success_response(request, data=state["reconciliation_summary"])
