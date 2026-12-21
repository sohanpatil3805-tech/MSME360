"""Business authorization, tenant isolation, membership, and consent-grant services."""

from dataclasses import dataclass
from uuid import UUID

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status as http_status

from apps.accounts.models import AccountStatus, User, UserRole
from apps.audit.services import record_audit_event
from apps.businesses.models import Business
from apps.core.exceptions import DomainAPIError
from apps.memberships.models import (
    AccessGrantStatus,
    BusinessAccessGrant,
    BusinessMembership,
    MembershipRole,
    MembershipStatus,
)
from apps.notifications.models import NotificationSeverity, NotificationType
from apps.notifications.services import create_notification


@dataclass(frozen=True)
class BusinessAccessContext:
    business: Business
    membership: BusinessMembership | None
    access_grant: BusinessAccessGrant | None

    @property
    def is_read_only_grant(self) -> bool:
        return self.membership is None and self.access_grant is not None


def get_accessible_businesses_queryset(user: User):
    """Return businesses accessible via active membership OR active, unexpired consent grant."""
    now = timezone.now()
    base = Business.objects.filter(is_active=True)

    member_filter = Q(
        memberships__user=user,
        memberships__status=MembershipStatus.ACTIVE,
    )
    if user.role == UserRole.LENDER:
        grant_filter = Q(
            access_grants__recipient=user,
            access_grants__status=AccessGrantStatus.ACTIVE,
            access_grants__revoked_at__isnull=True,
            access_grants__expires_at__gt=now,
        )
        return base.filter(member_filter | grant_filter).distinct()

    return base.filter(member_filter).distinct()


def resolve_business_access(
    *,
    user: User,
    business_id: str | UUID,
    allowed_member_roles: tuple[str, ...] | None = None,
    required_grant_scope: str | None = None,
    allow_lender_read: bool = False,
) -> BusinessAccessContext:
    """Enforce business-level isolation and explicit lender consent on every business API."""
    if not user or not user.is_authenticated or not user.is_active or user.account_status != AccountStatus.ACTIVE:
        raise DomainAPIError(
            message="Authentication is required.",
            code="AUTHENTICATION_REQUIRED",
            status_code=http_status.HTTP_401_UNAUTHORIZED,
        )

    try:
        parsed_id = UUID(str(business_id))
    except ValueError as exc:
        raise DomainAPIError(
            message="Business not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        ) from exc

    business = Business.objects.filter(id=parsed_id, is_active=True).first()
    if business is None:
        raise DomainAPIError(
            message="Business not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )

    membership = BusinessMembership.objects.filter(
        business=business,
        user=user,
        status=MembershipStatus.ACTIVE,
    ).first()

    if membership is not None:
        if allowed_member_roles is not None and membership.role not in allowed_member_roles:
            raise DomainAPIError(
                message="You do not have permission to perform this action for this business.",
                code="PERMISSION_DENIED",
                status_code=http_status.HTTP_403_FORBIDDEN,
            )
        return BusinessAccessContext(business=business, membership=membership, access_grant=None)

    # Non-members may only read via explicit, active, non-expired consent grants.
    if allow_lender_read and user.role == UserRole.LENDER:
        grant = (
            BusinessAccessGrant.objects.filter(business=business, recipient=user)
            .order_by("-granted_at")
            .first()
        )
        if grant is None:
            raise DomainAPIError(
                message="Business not found.",
                code="NOT_FOUND",
                status_code=http_status.HTTP_404_NOT_FOUND,
            )
        if grant.effective_status != AccessGrantStatus.ACTIVE:
            raise DomainAPIError(
                message="Consent grant is expired or revoked.",
                code="CONSENT_SCOPE_REQUIRED",
                status_code=http_status.HTTP_403_FORBIDDEN,
            )
        if required_grant_scope and not grant.allows_scope(required_grant_scope):
            raise DomainAPIError(
                message=f"Consent grant does not include required scope '{required_grant_scope}'.",
                code="CONSENT_SCOPE_REQUIRED",
                status_code=http_status.HTTP_403_FORBIDDEN,
            )
        return BusinessAccessContext(business=business, membership=None, access_grant=grant)

    # Return 404 to prevent enumerating other tenants' business IDs.
    raise DomainAPIError(
        message="Business not found.",
        code="NOT_FOUND",
        status_code=http_status.HTTP_404_NOT_FOUND,
    )


@transaction.atomic
def add_business_member(
    *,
    business: Business,
    actor_membership: BusinessMembership,
    target_email: str,
    role: str,
    request=None,
) -> BusinessMembership:
    """Add or reactivate a user membership under strict owner/manager rules."""
    if actor_membership.role == MembershipRole.STAFF:
        raise DomainAPIError(
            message="Authorized staff cannot manage business memberships.",
            code="PERMISSION_DENIED",
            status_code=http_status.HTTP_403_FORBIDDEN,
        )
    if actor_membership.role == MembershipRole.MANAGER and role != MembershipRole.STAFF:
        raise DomainAPIError(
            message="Managers can only assign the STAFF role.",
            code="PERMISSION_DENIED",
            status_code=http_status.HTTP_403_FORBIDDEN,
        )

    target_user = User.objects.filter(email=target_email.strip().lower()).first()
    if target_user is None:
        raise DomainAPIError(
            message="No registered user found with the specified email.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )
    if target_user.role == UserRole.LENDER:
        raise DomainAPIError(
            message="Lender accounts must receive explicit access grants rather than internal membership.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    existing = BusinessMembership.objects.filter(business=business, user=target_user).first()
    if existing and existing.status == MembershipStatus.ACTIVE:
        raise DomainAPIError(
            message="User is already an active member of this business.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        )

    if existing:
        existing.role = role
        existing.status = MembershipStatus.ACTIVE
        existing.invited_by = actor_membership.user
        existing.save(update_fields=["role", "status", "invited_by", "updated_at"])
        membership = existing
    else:
        membership = BusinessMembership.objects.create(
            business=business,
            user=target_user,
            role=role,
            status=MembershipStatus.ACTIVE,
            invited_by=actor_membership.user,
        )

    record_audit_event(
        action="membership.added",
        entity_type="BusinessMembership",
        entity_id=membership.id,
        actor=actor_membership.user,
        business_id=business.id,
        request=request,
        metadata={"target_user_id": str(target_user.id), "role": role},
    )
    if target_user.id != actor_membership.user_id:
        create_notification(
            user=target_user,
            business=business,
            notification_type=NotificationType.MEMBERSHIP,
            title="Added to business workspace",
            message=f"You have been granted {role} access to {business.business_name}.",
            severity=NotificationSeverity.INFO,
            related_object_type="BusinessMembership",
            related_object_id=str(membership.id),
        )
    return membership


@transaction.atomic
def update_business_member(
    *,
    business: Business,
    actor_membership: BusinessMembership,
    member_id: UUID,
    role: str | None = None,
    status: str | None = None,
    request=None,
) -> BusinessMembership:
    """Update a member's role or status while preserving at least one active Owner."""
    if actor_membership.role != MembershipRole.OWNER:
        raise DomainAPIError(
            message="Only business owners can modify memberships.",
            code="PERMISSION_DENIED",
            status_code=http_status.HTTP_403_FORBIDDEN,
        )

    membership = (
        BusinessMembership.objects.select_for_update()
        .filter(id=member_id, business=business)
        .first()
    )
    if membership is None:
        raise DomainAPIError(
            message="Membership not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )

    new_role = role or membership.role
    new_status = status or membership.status
    losing_owner = (
        membership.role == MembershipRole.OWNER
        and membership.status == MembershipStatus.ACTIVE
        and (new_role != MembershipRole.OWNER or new_status != MembershipStatus.ACTIVE)
    )
    if losing_owner:
        other_active_owners = BusinessMembership.objects.filter(
            business=business,
            role=MembershipRole.OWNER,
            status=MembershipStatus.ACTIVE,
        ).exclude(id=membership.id)
        if not other_active_owners.exists():
            raise DomainAPIError(
                message="A business must retain at least one active owner.",
                code="CONFLICT",
                status_code=http_status.HTTP_409_CONFLICT,
            )

    membership.role = new_role
    membership.status = new_status
    membership.save(update_fields=["role", "status", "updated_at"])

    record_audit_event(
        action="membership.updated",
        entity_type="BusinessMembership",
        entity_id=membership.id,
        actor=actor_membership.user,
        business_id=business.id,
        request=request,
        metadata={"role": new_role, "status": new_status},
    )
    return membership


@transaction.atomic
def create_access_grant(
    *,
    business: Business,
    actor: User,
    recipient_email: str,
    permission_scope: list[str],
    expires_at,
    purpose: str = "",
    request=None,
) -> BusinessAccessGrant:
    """Issue explicit time-bounded consent for an authorized recipient (e.g. Lender)."""
    recipient = User.objects.filter(email=recipient_email.strip().lower(), is_active=True).first()
    if recipient is None:
        raise DomainAPIError(
            message="Recipient user not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )
    if recipient.id == actor.id:
        raise DomainAPIError(
            message="Cannot issue an access grant to yourself.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    now = timezone.now()
    if expires_at <= now:
        raise DomainAPIError(
            message="Expiration timestamp must be in the future.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        )

    grant = BusinessAccessGrant(
        business=business,
        recipient=recipient,
        granted_by=actor,
        permission_scope=sorted(set(permission_scope)),
        purpose=purpose.strip(),
        granted_at=now,
        expires_at=expires_at,
        status=AccessGrantStatus.ACTIVE,
    )
    grant.full_clean()
    grant.save()

    record_audit_event(
        action="consent.granted",
        entity_type="BusinessAccessGrant",
        entity_id=grant.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={
            "recipient_id": str(recipient.id),
            "scopes": grant.permission_scope,
            "expires_at": grant.expires_at.isoformat(),
        },
    )
    create_notification(
        user=recipient,
        business=business,
        notification_type=NotificationType.ACCESS_GRANT,
        title="Business data access granted",
        message=f"You have been granted scoped read access to {business.business_name}.",
        severity=NotificationSeverity.INFO,
        related_object_type="BusinessAccessGrant",
        related_object_id=str(grant.id),
    )
    return grant


@transaction.atomic
def revoke_access_grant(
    *,
    business: Business,
    actor: User,
    grant_id: UUID,
    request=None,
) -> BusinessAccessGrant:
    """Immediately revoke an active consent grant."""
    grant = (
        BusinessAccessGrant.objects.select_for_update()
        .filter(id=grant_id, business=business)
        .first()
    )
    if grant is None:
        raise DomainAPIError(
            message="Access grant not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )
    if grant.status == AccessGrantStatus.REVOKED:
        return grant

    grant.status = AccessGrantStatus.REVOKED
    grant.revoked_at = timezone.now()
    grant.revoked_by = actor
    grant.save(update_fields=["status", "revoked_at", "revoked_by", "updated_at"])

    record_audit_event(
        action="consent.revoked",
        entity_type="BusinessAccessGrant",
        entity_id=grant.id,
        actor=actor,
        business_id=business.id,
        request=request,
        metadata={"recipient_id": str(grant.recipient_id)},
    )
    create_notification(
        user=grant.recipient,
        business=business,
        notification_type=NotificationType.ACCESS_GRANT,
        title="Business data access revoked",
        message=f"Your access grant for {business.business_name} has been revoked.",
        severity=NotificationSeverity.WARNING,
        related_object_type="BusinessAccessGrant",
        related_object_id=str(grant.id),
    )
    return grant
