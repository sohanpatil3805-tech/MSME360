"""Business-scoped financial data, inventory, and loan endpoints."""

from django.core.exceptions import ValidationError as DjangoValidationError
from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework import status as http_status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.exceptions import DomainAPIError
from apps.core.responses import success_response
from apps.financial_data.models import (
    FinancialDataSource,
    FinancialTransaction,
    InventoryItem,
    InventoryMovement,
    LoanLiability,
)
from apps.financial_data.serializers import (
    FinancialDataSourceSerializer,
    FinancialTransactionSerializer,
    InventoryItemSerializer,
    InventoryMovementSerializer,
    LoanLiabilitySerializer,
)
from apps.financial_data.services import (
    create_data_source,
    create_inventory_item,
    create_loan_liability,
    create_transaction,
    record_inventory_movement,
)
from apps.memberships.mixins import BusinessScopedViewMixin
from apps.memberships.models import AccessScope


class DataSourceListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = FinancialDataSourceSerializer

    def get_queryset(self):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.DATA_SOURCES,
            allow_lender_read=True,
        )
        qs = FinancialDataSource.objects.filter(business=ctx.business)
        source_type = self.request.query_params.get("source_type")
        if source_type:
            qs = qs.filter(source_type=source_type)
        processing_status = self.request.query_params.get("processing_status")
        if processing_status:
            qs = qs.filter(processing_status=processing_status)
        return qs

    @extend_schema(request=FinancialDataSourceSerializer, responses=FinancialDataSourceSerializer)
    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        serializer = FinancialDataSourceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        source = create_data_source(
            business=ctx.business,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data=FinancialDataSourceSerializer(source).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class DataSourceDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def _get_object(self, business, source_id):
        obj = FinancialDataSource.objects.filter(id=source_id, business=business).first()
        if obj is None:
            raise DomainAPIError(
                message="Financial data source not found.",
                code="NOT_FOUND",
                status_code=http_status.HTTP_404_NOT_FOUND,
            )
        return obj

    @extend_schema(responses=FinancialDataSourceSerializer)
    def get(self, request, business_id, source_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.DATA_SOURCES,
            allow_lender_read=True,
        )
        obj = self._get_object(ctx.business, source_id)
        return success_response(request, data=FinancialDataSourceSerializer(obj).data)

    @extend_schema(request=FinancialDataSourceSerializer, responses=FinancialDataSourceSerializer)
    def patch(self, request, business_id, source_id):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        obj = self._get_object(ctx.business, source_id)
        serializer = FinancialDataSourceSerializer(instance=obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        for field, val in serializer.validated_data.items():
            setattr(obj, field, val)
        try:
            obj.full_clean()
            obj.save()
        except DjangoValidationError as exc:
            raise DomainAPIError(
                message="Invalid data source update.",
                code="VALIDATION_ERROR",
                status_code=http_status.HTTP_400_BAD_REQUEST,
                details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
            ) from exc
        return success_response(request, data=FinancialDataSourceSerializer(obj).data)


class TransactionListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = FinancialTransactionSerializer

    def get_queryset(self):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        qs = FinancialTransaction.objects.filter(business=ctx.business)
        params = self.request.query_params
        if params.get("transaction_type"):
            qs = qs.filter(transaction_type=params["transaction_type"])
        if params.get("category"):
            qs = qs.filter(category=params["category"].strip().upper())
        if params.get("direction"):
            qs = qs.filter(direction=params["direction"])
        if params.get("reconciliation_status"):
            qs = qs.filter(reconciliation_status=params["reconciliation_status"])
        if params.get("date_from"):
            qs = qs.filter(transaction_date__gte=params["date_from"])
        if params.get("date_to"):
            qs = qs.filter(transaction_date__lte=params["date_to"])
        return qs

    @extend_schema(request=FinancialTransactionSerializer, responses=FinancialTransactionSerializer)
    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        serializer = FinancialTransactionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tx = create_transaction(
            business=ctx.business,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data=FinancialTransactionSerializer(tx).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class TransactionDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def _get_object(self, business, tx_id):
        obj = FinancialTransaction.objects.filter(id=tx_id, business=business).first()
        if obj is None:
            raise DomainAPIError(
                message="Financial transaction not found.",
                code="NOT_FOUND",
                status_code=http_status.HTTP_404_NOT_FOUND,
            )
        return obj

    @extend_schema(responses=FinancialTransactionSerializer)
    def get(self, request, business_id, tx_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.FINANCIAL_TRANSACTIONS,
            allow_lender_read=True,
        )
        obj = self._get_object(ctx.business, tx_id)
        return success_response(request, data=FinancialTransactionSerializer(obj).data)

    @extend_schema(request=FinancialTransactionSerializer, responses=FinancialTransactionSerializer)
    def patch(self, request, business_id, tx_id):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        obj = self._get_object(ctx.business, tx_id)
        serializer = FinancialTransactionSerializer(instance=obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        for field, val in serializer.validated_data.items():
            setattr(obj, field, val)
        try:
            obj.full_clean()
            obj.save()
        except DjangoValidationError as exc:
            raise DomainAPIError(
                message="Invalid transaction update.",
                code="VALIDATION_ERROR",
                status_code=http_status.HTTP_400_BAD_REQUEST,
                details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
            ) from exc
        return success_response(request, data=FinancialTransactionSerializer(obj).data)


class InventoryItemListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = InventoryItemSerializer

    def get_queryset(self):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVENTORY,
            allow_lender_read=True,
        )
        return InventoryItem.objects.filter(business=ctx.business)

    @extend_schema(request=InventoryItemSerializer, responses=InventoryItemSerializer)
    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        serializer = InventoryItemSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        item = create_inventory_item(
            business=ctx.business,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data=InventoryItemSerializer(item).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class InventoryMovementListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = InventoryMovementSerializer

    def get_queryset(self):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVENTORY,
            allow_lender_read=True,
        )
        return InventoryMovement.objects.filter(
            business=ctx.business,
            item_id=self.kwargs["item_id"],
        )

    @extend_schema(request=InventoryMovementSerializer, responses=InventoryMovementSerializer)
    def post(self, request, business_id, item_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        serializer = InventoryMovementSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        movement = record_inventory_movement(
            business=ctx.business,
            item_id=item_id,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data=InventoryMovementSerializer(movement).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class LoanLiabilityListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = LoanLiabilitySerializer

    def get_queryset(self):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.LOANS,
            allow_lender_read=True,
        )
        return LoanLiability.objects.filter(business=ctx.business)

    @extend_schema(request=LoanLiabilitySerializer, responses=LoanLiabilitySerializer)
    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        serializer = LoanLiabilitySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        loan = create_loan_liability(
            business=ctx.business,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data=LoanLiabilitySerializer(loan).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class LoanLiabilityDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def _get_object(self, business, loan_id):
        obj = LoanLiability.objects.filter(id=loan_id, business=business).first()
        if obj is None:
            raise DomainAPIError(
                message="Loan record not found.",
                code="NOT_FOUND",
                status_code=http_status.HTTP_404_NOT_FOUND,
            )
        return obj

    @extend_schema(responses=LoanLiabilitySerializer)
    def get(self, request, business_id, loan_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.LOANS,
            allow_lender_read=True,
        )
        return success_response(
            request,
            data=LoanLiabilitySerializer(self._get_object(ctx.business, loan_id)).data,
        )

    @extend_schema(request=LoanLiabilitySerializer, responses=LoanLiabilitySerializer)
    def patch(self, request, business_id, loan_id):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        obj = self._get_object(ctx.business, loan_id)
        serializer = LoanLiabilitySerializer(instance=obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        for field, val in serializer.validated_data.items():
            setattr(obj, field, val)
        try:
            obj.full_clean()
            obj.save()
        except DjangoValidationError as exc:
            raise DomainAPIError(
                message="Invalid loan update.",
                code="VALIDATION_ERROR",
                status_code=http_status.HTTP_400_BAD_REQUEST,
                details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
            ) from exc
        return success_response(request, data=LoanLiabilitySerializer(obj).data)
