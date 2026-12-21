"""Business membership and explicit lender/recipient consent-grant models."""

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from apps.core.models import TimeStampedModel, UUIDModel


class MembershipRole(models.TextChoices):
    OWNER = "OWNER", "Business Owner"
    MANAGER = "MANAGER", "Business Manager"
    STAFF = "STAFF", "Authorized Staff"


class MembershipStatus(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    INVITED = "INVITED", "Invited"
    SUSPENDED = "SUSPENDED", "Suspended"
    REVOKED = "REVOKED", "Revoked"


class AccessScope(models.TextChoices):
    BUSINESS_PROFILE = "BUSINESS_PROFILE", "Business Profile"
    DATA_SOURCES = "DATA_SOURCES", "Financial Data Sources"
    FINANCIAL_TRANSACTIONS = "FINANCIAL_TRANSACTIONS", "Financial Transactions"
    INVOICES = "INVOICES", "Invoices & Counterparties"
    INVENTORY = "INVENTORY", "Inventory Records"
    LOANS = "LOANS", "Loans & Liabilities"


class AccessGrantStatus(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    EXPIRED = "EXPIRED", "Expired"
    REVOKED = "REVOKED", "Revoked"


class BusinessMembership(UUIDModel, TimeStampedModel):
    """Links authorized users to MSME businesses with granular internal roles."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="memberships",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="business_memberships",
    )
    role = models.CharField(
        max_length=16,
        choices=MembershipRole.choices,
        default=MembershipRole.STAFF,
    )
    status = models.CharField(
        max_length=16,
        choices=MembershipStatus.choices,
        default=MembershipStatus.ACTIVE,
        db_index=True,
    )
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sent_business_memberships",
    )

    class Meta:
        db_table = "business_memberships"
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "user"],
                name="unique_business_user_membership",
            )
        ]
        indexes = [
            models.Index(fields=["user", "status"], name="mem_user_status_idx"),
            models.Index(fields=["business", "role", "status"], name="mem_biz_role_status_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.user_id} -> {self.business_id} ({self.role}/{self.status})"


class BusinessAccessGrant(UUIDModel, TimeStampedModel):
    """Explicit, scoped, time-bounded consent granting external (e.g. lender) read access."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="access_grants",
    )
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="received_access_grants",
    )
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="issued_access_grants",
    )
    permission_scope = models.JSONField(default=list)
    purpose = models.TextField(blank=True)
    granted_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(db_index=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="revoked_access_grants",
    )
    status = models.CharField(
        max_length=16,
        choices=AccessGrantStatus.choices,
        default=AccessGrantStatus.ACTIVE,
        db_index=True,
    )

    class Meta:
        db_table = "business_access_grants"
        ordering = ["-granted_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(expires_at__gt=models.F("granted_at")),
                name="grant_expires_after_granted",
            )
        ]
        indexes = [
            models.Index(fields=["recipient", "business", "status"], name="grant_recip_biz_status_idx"),
        ]

    def clean(self):
        super().clean()
        if self.expires_at and self.granted_at and self.expires_at <= self.granted_at:
            raise ValidationError({"expires_at": "Expiration timestamp must be after granted timestamp."})
        valid_scopes = set(AccessScope.values)
        if not isinstance(self.permission_scope, list) or not self.permission_scope:
            raise ValidationError({"permission_scope": "At least one permission scope is required."})
        invalid = set(self.permission_scope) - valid_scopes
        if invalid:
            raise ValidationError(
                {"permission_scope": f"Invalid permission scopes: {', '.join(sorted(invalid))}."}
            )

    @property
    def effective_status(self) -> str:
        if self.revoked_at is not None or self.status == AccessGrantStatus.REVOKED:
            return AccessGrantStatus.REVOKED
        if self.expires_at <= timezone.now() or self.status == AccessGrantStatus.EXPIRED:
            return AccessGrantStatus.EXPIRED
        return AccessGrantStatus.ACTIVE

    def allows_scope(self, scope: str) -> bool:
        return (
            self.effective_status == AccessGrantStatus.ACTIVE
            and scope in (self.permission_scope or [])
        )

    def __str__(self) -> str:
        return f"Grant({self.business_id} -> {self.recipient_id}, {self.effective_status})"
