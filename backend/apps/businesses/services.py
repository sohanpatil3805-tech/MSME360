"""Business registration and profile management services."""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from rest_framework import status as http_status

from apps.accounts.models import User, UserRole
from apps.audit.services import record_audit_event
from apps.businesses.models import Business
from apps.businesses.security import hash_pan, mask_pan, normalize_gstin, validate_pan_format
from apps.core.exceptions import DomainAPIError
from apps.memberships.models import BusinessMembership, MembershipRole, MembershipStatus


def _apply_pan(business: Business, raw_pan: str | None) -> None:
    if raw_pan is None:
        return
    cleaned = validate_pan_format(raw_pan)
    if cleaned is None:
        business.pan_masked = ""
        business.pan_hash = ""
    else:
        business.pan_masked = mask_pan(cleaned)
        business.pan_hash = hash_pan(cleaned)


@transaction.atomic
def create_business(*, owner: User, validated_data: dict, request=None) -> Business:
    """Create a business profile and assign the creator as active OWNER."""
    if owner.role == UserRole.LENDER:
        raise DomainAPIError(
            message="Lender accounts cannot register MSME business profiles.",
            code="PERMISSION_DENIED",
            status_code=http_status.HTTP_403_FORBIDDEN,
        )

    data = dict(validated_data)
    raw_pan = data.pop("pan", None)
    if "gstin" in data:
        data["gstin"] = normalize_gstin(data["gstin"])

    business = Business(**data, created_by=owner)
    try:
        _apply_pan(business, raw_pan)
        business.full_clean()
        business.save()
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Invalid business details.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
        ) from exc
    except IntegrityError as exc:
        raise DomainAPIError(
            message="A business with this GSTIN already exists.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        ) from exc

    BusinessMembership.objects.create(
        business=business,
        user=owner,
        role=MembershipRole.OWNER,
        status=MembershipStatus.ACTIVE,
        invited_by=owner,
    )
    record_audit_event(
        action="business.created",
        entity_type="Business",
        entity_id=business.id,
        actor=owner,
        business_id=business.id,
        request=request,
        metadata={"business_code": business.business_code},
    )
    return business


@transaction.atomic
def update_business(*, business: Business, actor: User, validated_data: dict, request=None) -> Business:
    """Update mutable business profile fields while keeping business_code immutable."""
    data = dict(validated_data)
    raw_pan = data.pop("pan", None) if "pan" in data else ...
    if "gstin" in data:
        data["gstin"] = normalize_gstin(data["gstin"])

    for field, value in data.items():
        setattr(business, field, value)

    try:
        if raw_pan is not ...:
            _apply_pan(business, raw_pan)
        business.full_clean()
        business.save()
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Invalid business details.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details=exc.message_dict if hasattr(exc, "message_dict") else list(exc.messages),
        ) from exc
    except IntegrityError as exc:
        raise DomainAPIError(
            message="A business with this GSTIN already exists.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        ) from exc

    record_audit_event(
        action="business.updated",
        entity_type="Business",
        entity_id=business.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"updated_fields": sorted(validated_data.keys())},
    )
    return business
