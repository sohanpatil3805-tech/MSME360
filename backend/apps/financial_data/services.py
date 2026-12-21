"""Business-scoped financial data ingestion, transaction, inventory, and loan services."""

from decimal import Decimal
from uuid import UUID

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status as http_status

from apps.accounts.models import User
from apps.audit.services import record_audit_event
from apps.businesses.models import Business
from apps.core.exceptions import DomainAPIError
from apps.financial_data.models import (
    FinancialDataSource,
    FinancialTransaction,
    InventoryItem,
    InventoryMovement,
    InventoryMovementType,
    LoanLiability,
    ProcessingStatus,
)
from apps.invoices.models import Customer, Supplier
from domain.money import quantize_money


def _validate_same_business(obj, business: Business, field_name: str) -> None:
    if obj is not None and obj.business_id != business.id:
        raise DomainAPIError(
            message=f"{field_name} does not belong to this business.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details={field_name: ["Cross-business reference is not permitted."]},
        )


@transaction.atomic
def create_data_source(
    *,
    business: Business,
    actor: User,
    validated_data: dict,
    request=None,
) -> FinancialDataSource:
    checksum = (validated_data.get("file_checksum_sha256") or "").strip().lower()
    if checksum:
        duplicate = (
            FinancialDataSource.objects.filter(
                business=business,
                source_type=validated_data["source_type"],
                file_checksum_sha256=checksum,
            )
            .exclude(processing_status=ProcessingStatus.FAILED)
            .exists()
        )
        if duplicate:
            raise DomainAPIError(
                message="An identical file checksum has already been registered for this business.",
                code="CONFLICT",
                status_code=http_status.HTTP_409_CONFLICT,
            )

    source = FinancialDataSource(
        business=business,
        uploaded_by=actor,
        **{**validated_data, "file_checksum_sha256": checksum},
    )
    try:
        source.full_clean()
        source.save()
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Invalid financial data source metadata.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
        ) from exc

    record_audit_event(
        action="financial_data.source_created",
        entity_type="FinancialDataSource",
        entity_id=source.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"source_type": source.source_type, "filename": source.original_filename},
    )
    return source


@transaction.atomic
def create_transaction(
    *,
    business: Business,
    actor: User,
    validated_data: dict,
    request=None,
) -> FinancialTransaction:
    data = dict(validated_data)
    data_source: FinancialDataSource | None = data.get("data_source")
    customer: Customer | None = data.get("customer")
    supplier: Supplier | None = data.get("supplier")

    _validate_same_business(data_source, business, "data_source")
    _validate_same_business(customer, business, "customer")
    _validate_same_business(supplier, business, "supplier")

    data["amount"] = quantize_money(data["amount"])
    if data["amount"] <= Decimal("0.00"):
        raise DomainAPIError(
            message="Transaction amount must be greater than 0.00.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details={"amount": ["Must be greater than 0.00."]},
        )

    if data.get("idempotency_key"):
        if FinancialTransaction.objects.filter(
            business=business, idempotency_key=data["idempotency_key"].strip()
        ).exists():
            raise DomainAPIError(
                message="Duplicate financial transaction detected (matching idempotency key).",
                code="CONFLICT",
                status_code=http_status.HTTP_409_CONFLICT,
            )

    ext_ref = (data.get("external_reference") or "").strip()
    if ext_ref and FinancialTransaction.objects.filter(
        business=business,
        external_reference=ext_ref,
        transaction_date=data["transaction_date"],
        amount=data["amount"],
        direction=data["direction"],
    ).exists():
        raise DomainAPIError(
            message="Duplicate financial transaction detected (matching external reference).",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        )

    tx = FinancialTransaction(business=business, **data)
    try:
        tx.full_clean(validate_unique=False, validate_constraints=False)
        tx.save()
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Invalid financial transaction.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
        ) from exc
    except IntegrityError as exc:
        raise DomainAPIError(
            message="Duplicate financial transaction detected (matching idempotency key or external reference).",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        ) from exc

    record_audit_event(
        action="financial_data.transaction_created",
        entity_type="FinancialTransaction",
        entity_id=tx.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={
            "direction": tx.direction,
            "transaction_type": tx.transaction_type,
            "amount": str(tx.amount),
            "currency": tx.currency,
        },
    )
    return tx


@transaction.atomic
def create_inventory_item(
    *,
    business: Business,
    actor: User,
    validated_data: dict,
    request=None,
) -> InventoryItem:
    item = InventoryItem(business=business, **validated_data)
    try:
        item.full_clean()
        item.save()
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Invalid inventory item.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
        ) from exc
    except IntegrityError as exc:
        raise DomainAPIError(
            message="An inventory item with this SKU already exists in this business.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        ) from exc

    record_audit_event(
        action="financial_data.inventory_item_created",
        entity_type="InventoryItem",
        entity_id=item.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"sku": item.sku},
    )
    return item


@transaction.atomic
def record_inventory_movement(
    *,
    business: Business,
    item_id: UUID,
    actor: User,
    validated_data: dict,
    request=None,
) -> InventoryMovement:
    """Atomically apply a stock movement and persist historical quantity_after."""
    item = InventoryItem.objects.select_for_update().filter(id=item_id, business=business).first()
    if item is None:
        raise DomainAPIError(
            message="Inventory item not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )

    data_source = validated_data.get("data_source")
    _validate_same_business(data_source, business, "data_source")

    movement_type = validated_data["movement_type"]
    raw_delta: Decimal = validated_data["quantity_delta"]

    if movement_type == InventoryMovementType.PURCHASE and raw_delta <= Decimal("0"):
        raise DomainAPIError(
            message="Purchase movement quantity_delta must be positive.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )
    if movement_type == InventoryMovementType.SALE:
        # Accept negative delta directly or positive magnitude converted to stock outflow.
        delta = -abs(raw_delta)
    else:
        delta = raw_delta

    if delta == Decimal("0"):
        raise DomainAPIError(
            message="Movement quantity_delta cannot be zero.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    new_qty = item.current_stock_quantity + delta
    if new_qty < Decimal("0"):
        raise DomainAPIError(
            message="Insufficient stock quantity for this movement.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
            details={"current_stock_quantity": str(item.current_stock_quantity)},
        )

    item.current_stock_quantity = new_qty
    item.save(update_fields=["current_stock_quantity", "updated_at"])

    movement = InventoryMovement.objects.create(
        business=business,
        item=item,
        movement_type=movement_type,
        quantity_delta=delta,
        quantity_after=new_qty,
        unit_cost_at_movement=validated_data.get("unit_cost_at_movement"),
        reference_note=validated_data.get("reference_note", ""),
        data_source=data_source,
        occurred_at=validated_data.get("occurred_at") or timezone.now(),
        recorded_by=actor,
    )

    record_audit_event(
        action="financial_data.inventory_movement_recorded",
        entity_type="InventoryMovement",
        entity_id=movement.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"sku": item.sku, "movement_type": movement_type, "delta": str(delta)},
    )
    return movement


@transaction.atomic
def create_loan_liability(
    *,
    business: Business,
    actor: User,
    validated_data: dict,
    request=None,
) -> LoanLiability:
    _validate_same_business(validated_data.get("data_source"), business, "data_source")
    loan = LoanLiability(business=business, **validated_data)
    try:
        loan.full_clean()
        loan.save()
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Invalid loan or liability record.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
        ) from exc

    record_audit_event(
        action="financial_data.loan_created",
        entity_type="LoanLiability",
        entity_id=loan.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"lender_name": loan.lender_name, "loan_type": loan.loan_type},
    )
    return loan
