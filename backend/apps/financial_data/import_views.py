"""DRF API views for CSV & Excel financial data import workflow (Phase 14)."""

from rest_framework import status as http_status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.exceptions import DomainAPIError
from apps.core.responses import success_response
from apps.financial_data.import_services import (
    _build_inspection_payload,
    _load_state,
    confirm_import,
    get_import_preview,
    save_import_mapping,
    serialize_import_history_item,
    upload_and_inspect_import,
    validate_import_rows,
)
from apps.financial_data.models import DataSourceType, FinancialDataSource
from apps.memberships.mixins import BusinessScopedViewMixin
from apps.memberships.models import AccessScope


def _get_import_source(business, import_id) -> FinancialDataSource:
    obj = FinancialDataSource.objects.filter(id=import_id, business=business).first()
    if obj is None:
        raise DomainAPIError(
            message="Import record not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )
    return obj


class ImportHistoryListView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.DATA_SOURCES,
            allow_lender_read=True,
        )
        sources = FinancialDataSource.objects.filter(business=ctx.business).order_by("-uploaded_at")
        items = [serialize_import_history_item(s) for s in sources[:50]]
        return success_response(request, data=items)


class ImportUploadView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        uploaded_file = request.FILES.get("file")
        source_type = request.data.get("source_type") or DataSourceType.BANK_STATEMENT
        payload = upload_and_inspect_import(
            business=ctx.business,
            actor=request.user,
            uploaded_file=uploaded_file,
            source_type=source_type,
            request=request,
        )
        return success_response(request, data=payload, status_code=http_status.HTTP_201_CREATED)


class ImportDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id, import_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.DATA_SOURCES,
            allow_lender_read=True,
        )
        source = _get_import_source(ctx.business, import_id)
        state = _load_state(source)
        return success_response(request, data=_build_inspection_payload(source, state))


class ImportMappingView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def post(self, request, business_id, import_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        source = _get_import_source(ctx.business, import_id)
        mapping = request.data.get("mapping")
        if not isinstance(mapping, dict):
            raise DomainAPIError(
                message="Request body must include a 'mapping' object.",
                code="VALIDATION_ERROR",
                status_code=http_status.HTTP_400_BAD_REQUEST,
            )
        payload = save_import_mapping(source=source, mapping=mapping)
        return success_response(request, data=payload)


class ImportValidateView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, business_id, import_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        source = _get_import_source(ctx.business, import_id)
        payload = validate_import_rows(source=source)
        return success_response(request, data=payload)


class ImportPreviewView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id, import_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.DATA_SOURCES,
            allow_lender_read=True,
        )
        source = _get_import_source(ctx.business, import_id)
        return success_response(request, data=get_import_preview(source=source))


class ImportConfirmView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser]

    def post(self, request, business_id, import_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        source = _get_import_source(ctx.business, import_id)
        approved_rows = request.data.get("approved_row_numbers")
        if approved_rows is not None and not isinstance(approved_rows, list):
            raise DomainAPIError(
                message="'approved_row_numbers' must be a list of integers.",
                code="VALIDATION_ERROR",
                status_code=http_status.HTTP_400_BAD_REQUEST,
            )
        include_duplicates = bool(request.data.get("include_duplicates", False))
        result = confirm_import(
            source=source,
            actor=request.user,
            approved_row_numbers=approved_rows,
            include_duplicates=include_duplicates,
            request=request,
        )
        return success_response(request, data=result)
