"""Customer, supplier, invoice, and invoice-payment endpoints."""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q
from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework import status as http_status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.exceptions import DomainAPIError
from apps.core.responses import success_response
from apps.invoices.models import Customer, Invoice, InvoicePayment, Supplier
from apps.invoices.serializers import (
    CustomerDetailSerializer,
    CustomerSummarySerializer,
    InvoicePatchSerializer,
    InvoicePaymentSerializer,
    InvoiceSerializer,
    SupplierDetailSerializer,
    SupplierSummarySerializer,
)
from apps.invoices.services import (
    create_customer,
    create_invoice,
    create_supplier,
    record_invoice_payment,
)
from apps.memberships.mixins import BusinessScopedViewMixin
from apps.memberships.models import AccessScope


class CustomerListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CustomerSummarySerializer

    def get_queryset(self):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        qs = Customer.objects.filter(business=ctx.business)
        search = (self.request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(customer_identifier__icontains=search)
                | Q(contact_email__icontains=search)
                | Q(industry_or_category__icontains=search)
            )
        return qs

    @extend_schema(request=CustomerDetailSerializer, responses=CustomerDetailSerializer)
    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        serializer = CustomerDetailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        customer = create_customer(
            business=ctx.business,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data=CustomerDetailSerializer(customer).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class CustomerDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def _get_object(self, business, customer_id):
        obj = Customer.objects.filter(id=customer_id, business=business).first()
        if obj is None:
            raise DomainAPIError(
                message="Customer not found.",
                code="NOT_FOUND",
                status_code=http_status.HTTP_404_NOT_FOUND,
            )
        return obj

    @extend_schema(responses=CustomerDetailSerializer)
    def get(self, request, business_id, customer_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        obj = self._get_object(ctx.business, customer_id)
        serializer = CustomerSummarySerializer(obj) if ctx.is_read_only_grant else CustomerDetailSerializer(obj)
        return success_response(request, data=serializer.data)

    @extend_schema(request=CustomerDetailSerializer, responses=CustomerDetailSerializer)
    def patch(self, request, business_id, customer_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        obj = self._get_object(ctx.business, customer_id)
        serializer = CustomerDetailSerializer(instance=obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return success_response(request, data=serializer.data)

    def delete(self, request, business_id, customer_id):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        obj = self._get_object(ctx.business, customer_id)
        if Invoice.objects.filter(business=ctx.business, customer=obj).exists():
            raise DomainAPIError(
                message="Cannot delete a customer with linked invoices.",
                code="CONFLICT",
                status_code=http_status.HTTP_409_CONFLICT,
            )
        obj.delete()
        return success_response(request, data={"deleted": True, "id": str(customer_id)})


class SupplierListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = SupplierSummarySerializer

    def get_queryset(self):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        qs = Supplier.objects.filter(business=ctx.business)
        search = (self.request.query_params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(supplier_identifier__icontains=search)
                | Q(contact_email__icontains=search)
                | Q(category__icontains=search)
            )
        return qs

    @extend_schema(request=SupplierDetailSerializer, responses=SupplierDetailSerializer)
    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        serializer = SupplierDetailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        supplier = create_supplier(
            business=ctx.business,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data=SupplierDetailSerializer(supplier).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class SupplierDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def _get_object(self, business, supplier_id):
        obj = Supplier.objects.filter(id=supplier_id, business=business).first()
        if obj is None:
            raise DomainAPIError(
                message="Supplier not found.",
                code="NOT_FOUND",
                status_code=http_status.HTTP_404_NOT_FOUND,
            )
        return obj

    @extend_schema(responses=SupplierDetailSerializer)
    def get(self, request, business_id, supplier_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        obj = self._get_object(ctx.business, supplier_id)
        serializer = SupplierSummarySerializer(obj) if ctx.is_read_only_grant else SupplierDetailSerializer(obj)
        return success_response(request, data=serializer.data)

    @extend_schema(request=SupplierDetailSerializer, responses=SupplierDetailSerializer)
    def patch(self, request, business_id, supplier_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        obj = self._get_object(ctx.business, supplier_id)
        serializer = SupplierDetailSerializer(instance=obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return success_response(request, data=serializer.data)

    def delete(self, request, business_id, supplier_id):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        obj = self._get_object(ctx.business, supplier_id)
        if Invoice.objects.filter(business=ctx.business, supplier=obj).exists():
            raise DomainAPIError(
                message="Cannot delete a supplier with linked invoices.",
                code="CONFLICT",
                status_code=http_status.HTTP_409_CONFLICT,
            )
        obj.delete()
        return success_response(request, data={"deleted": True, "id": str(supplier_id)})


class InvoiceListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = InvoiceSerializer

    def get_queryset(self):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        qs = Invoice.objects.filter(business=ctx.business).prefetch_related("payments")
        params = self.request.query_params
        if params.get("invoice_type"):
            qs = qs.filter(invoice_type=params["invoice_type"])
        if params.get("payment_status"):
            qs = qs.filter(payment_status=params["payment_status"])
        if params.get("customer"):
            qs = qs.filter(customer_id=params["customer"])
        if params.get("supplier"):
            qs = qs.filter(supplier_id=params["supplier"])
        search = (params.get("search") or "").strip()
        if search:
            qs = qs.filter(
                Q(invoice_number__icontains=search)
                | Q(customer__name__icontains=search)
                | Q(supplier__name__icontains=search)
                | Q(notes__icontains=search)
            )
        return qs

    @extend_schema(request=InvoiceSerializer, responses=InvoiceSerializer)
    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        serializer = InvoiceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invoice = create_invoice(
            business=ctx.business,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data=InvoiceSerializer(invoice).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class InvoiceDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    def _get_object(self, business, invoice_id):
        obj = Invoice.objects.filter(id=invoice_id, business=business).prefetch_related("payments").first()
        if obj is None:
            raise DomainAPIError(
                message="Invoice not found.",
                code="NOT_FOUND",
                status_code=http_status.HTTP_404_NOT_FOUND,
            )
        return obj

    @extend_schema(responses=InvoiceSerializer)
    def get(self, request, business_id, invoice_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        return success_response(request, data=InvoiceSerializer(self._get_object(ctx.business, invoice_id)).data)

    @extend_schema(request=InvoicePatchSerializer, responses=InvoiceSerializer)
    def patch(self, request, business_id, invoice_id):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        obj = self._get_object(ctx.business, invoice_id)
        serializer = InvoicePatchSerializer(instance=obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        for field, val in serializer.validated_data.items():
            setattr(obj, field, val)
        try:
            obj.full_clean()
            obj.save()
        except DjangoValidationError as exc:
            raise DomainAPIError(
                message="Invalid invoice update.",
                code="VALIDATION_ERROR",
                status_code=http_status.HTTP_400_BAD_REQUEST,
                details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
            ) from exc
        return success_response(request, data=InvoiceSerializer(obj).data)

    def delete(self, request, business_id, invoice_id):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        obj = self._get_object(ctx.business, invoice_id)
        if InvoicePayment.objects.filter(business=ctx.business, invoice=obj).exists():
            raise DomainAPIError(
                message="Cannot delete an invoice with recorded payments.",
                code="CONFLICT",
                status_code=http_status.HTTP_409_CONFLICT,
            )
        obj.delete()
        return success_response(request, data={"deleted": True, "id": str(invoice_id)})


class InvoicePaymentListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = InvoicePaymentSerializer

    def get_queryset(self):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.INVOICES,
            allow_lender_read=True,
        )
        return InvoicePayment.objects.filter(
            business=ctx.business,
            invoice_id=self.kwargs["invoice_id"],
        )

    @extend_schema(request=InvoicePaymentSerializer, responses=InvoicePaymentSerializer)
    def post(self, request, business_id, invoice_id):
        ctx = self.get_business_context(allowed_member_roles=self.WRITE_ROLES)
        serializer = InvoicePaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payment, invoice = record_invoice_payment(
            business=ctx.business,
            invoice_id=invoice_id,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data={
                "payment": InvoicePaymentSerializer(payment).data,
                "invoice": InvoiceSerializer(invoice).data,
            },
            status_code=http_status.HTTP_201_CREATED,
        )
