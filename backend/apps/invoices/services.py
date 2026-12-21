"""Invoice, counterparty, and atomic partial-payment services."""

from decimal import Decimal
from uuid import UUID

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from rest_framework import status as http_status

from apps.accounts.models import User
from apps.audit.services import record_audit_event
from apps.businesses.models import Business
from apps.core.exceptions import DomainAPIError
from apps.financial_data.models import FinancialDataSource, FinancialTransaction
from apps.invoices.models import (
    Customer,
    Invoice,
    InvoicePayment,
    InvoicePaymentStatus,
    InvoiceType,
    Supplier,
)
from domain.money import quantize_money


def _ensure_same_business(obj, business: Business, field_name: str) -> None:
    if obj is not None and obj.business_id != business.id:
        raise DomainAPIError(
            message=f"{field_name} does not belong to this business.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details={field_name: ["Cross-business reference is not permitted."]},
        )


@transaction.atomic
def create_customer(*, business: Business, actor: User, validated_data: dict, request=None) -> Customer:
    customer = Customer(business=business, **validated_data)
    try:
        customer.full_clean()
        customer.save()
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Invalid customer record.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
        ) from exc
    except IntegrityError as exc:
        raise DomainAPIError(
            message="A customer with this identifier already exists in this business.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        ) from exc

    record_audit_event(
        action="invoices.customer_created",
        entity_type="Customer",
        entity_id=customer.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"customer_name": customer.name},
    )
    return customer


@transaction.atomic
def create_supplier(*, business: Business, actor: User, validated_data: dict, request=None) -> Supplier:
    supplier = Supplier(business=business, **validated_data)
    try:
        supplier.full_clean()
        supplier.save()
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Invalid supplier record.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
        ) from exc
    except IntegrityError as exc:
        raise DomainAPIError(
            message="A supplier with this identifier already exists in this business.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        ) from exc

    record_audit_event(
        action="invoices.supplier_created",
        entity_type="Supplier",
        entity_id=supplier.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"supplier_name": supplier.name},
    )
    return supplier


@transaction.atomic
def create_invoice(*, business: Business, actor: User, validated_data: dict, request=None) -> Invoice:
    data = dict(validated_data)
    customer: Customer | None = data.get("customer")
    supplier: Supplier | None = data.get("supplier")
    data_source: FinancialDataSource | None = data.get("data_source")

    _ensure_same_business(customer, business, "customer")
    _ensure_same_business(supplier, business, "supplier")
    _ensure_same_business(data_source, business, "data_source")

    total_amount = quantize_money(data["total_amount"])
    if total_amount <= Decimal("0.00"):
        raise DomainAPIError(
            message="Invoice total_amount must be greater than 0.00.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details={"total_amount": ["Must be greater than 0.00."]},
        )

    tax_amount = data.get("tax_amount")
    if tax_amount is not None:
        tax_amount = quantize_money(tax_amount)
        data["tax_amount"] = tax_amount

    invoice_type = data["invoice_type"]
    if invoice_type == InvoiceType.CUSTOMER_INVOICE and supplier is not None:
        raise DomainAPIError(
            message="Customer invoices cannot reference a supplier.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    if invoice_type == InvoiceType.SUPPLIER_INVOICE and customer is not None:
        raise DomainAPIError(
            message="Supplier invoices cannot reference a customer.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    data["total_amount"] = total_amount
    data["amount_paid"] = Decimal("0.00")
    data["outstanding_amount"] = total_amount
    data.setdefault("payment_status", InvoicePaymentStatus.UNPAID)

    if Invoice.objects.filter(
        business=business,
        invoice_type=invoice_type,
        invoice_number=data["invoice_number"].strip(),
    ).exists():
        raise DomainAPIError(
            message="An invoice with this number and type already exists for this business.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        )

    invoice = Invoice(business=business, **data)
    try:
        invoice.full_clean(validate_unique=False, validate_constraints=False)
        invoice.save()
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Invalid invoice details.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
        ) from exc
    except IntegrityError as exc:
        raise DomainAPIError(
            message="An invoice with this number and type already exists for this business.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        ) from exc

    record_audit_event(
        action="invoices.created",
        entity_type="Invoice",
        entity_id=invoice.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={
            "invoice_number": invoice.invoice_number,
            "invoice_type": invoice.invoice_type,
            "total_amount": str(invoice.total_amount),
        },
    )
    return invoice


@transaction.atomic
def record_invoice_payment(
    *,
    business: Business,
    invoice_id: UUID,
    actor: User,
    validated_data: dict,
    request=None,
) -> tuple[InvoicePayment, Invoice]:
    """Record a partial or full payment atomically and recompute invoice balances."""
    invoice = Invoice.objects.select_for_update().filter(id=invoice_id, business=business).first()
    if invoice is None:
        raise DomainAPIError(
            message="Invoice not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )

    if invoice.payment_status == InvoicePaymentStatus.CANCELLED:
        raise DomainAPIError(
            message="Payments cannot be applied to a cancelled invoice.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        )

    linked_tx: FinancialTransaction | None = validated_data.get("linked_transaction")
    _ensure_same_business(linked_tx, business, "linked_transaction")

    payment_amount = quantize_money(validated_data["amount"])
    if payment_amount <= Decimal("0.00"):
        raise DomainAPIError(
            message="Payment amount must be greater than 0.00.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details={"amount": ["Must be greater than 0.00."]},
        )

    if payment_amount > invoice.outstanding_amount:
        raise DomainAPIError(
            message="Payment amount exceeds the invoice outstanding balance.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details={
                "amount": [f"Cannot exceed outstanding amount of {invoice.outstanding_amount}."],
            },
        )

    payment = InvoicePayment.objects.create(
        business=business,
        invoice=invoice,
        payment_date=validated_data["payment_date"],
        amount=payment_amount,
        payment_reference=validated_data.get("payment_reference", "").strip(),
        linked_transaction=linked_tx,
        recorded_by=actor,
        notes=validated_data.get("notes", ""),
    )

    new_paid = quantize_money(invoice.amount_paid + payment_amount)
    new_outstanding = quantize_money(invoice.total_amount - new_paid)

    if new_outstanding == Decimal("0.00"):
        new_status = InvoicePaymentStatus.PAID
    elif new_paid > Decimal("0.00"):
        new_status = InvoicePaymentStatus.PARTIALLY_PAID
    else:
        new_status = invoice.payment_status

    invoice.amount_paid = new_paid
    invoice.outstanding_amount = new_outstanding
    invoice.payment_status = new_status
    invoice.save(update_fields=["amount_paid", "outstanding_amount", "payment_status", "updated_at"])

    record_audit_event(
        action="invoices.payment_recorded",
        entity_type="InvoicePayment",
        entity_id=payment.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={
            "invoice_id": str(invoice.id),
            "payment_amount": str(payment_amount),
            "outstanding_amount": str(new_outstanding),
            "payment_status": new_status,
        },
    )
    return payment, invoice
