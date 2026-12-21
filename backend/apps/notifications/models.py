"""Notification, preference, and future push-device registration models."""

from django.conf import settings
from django.db import models

from apps.accounts.models import LanguageChoices
from apps.core.models import TimeStampedModel, UUIDModel


class NotificationType(models.TextChoices):
    FINANCIAL_ALERT = "FINANCIAL_ALERT", "Financial Alert"
    OVERDUE_INVOICE = "OVERDUE_INVOICE", "Overdue Invoice Reminder"
    CASHFLOW_RISK = "CASHFLOW_RISK", "Cashflow Risk Warning"
    CREDIT_READINESS = "CREDIT_READINESS", "Credit Readiness Update"
    MEMBERSHIP = "MEMBERSHIP", "Business Membership"
    ACCESS_GRANT = "ACCESS_GRANT", "Consent & Access Grant"
    SYSTEM = "SYSTEM", "System Notice"


class NotificationSeverity(models.TextChoices):
    INFO = "INFO", "Info"
    WARNING = "WARNING", "Warning"
    CRITICAL = "CRITICAL", "Critical"


class PushPlatform(models.TextChoices):
    ANDROID = "ANDROID", "Android (FCM)"
    IOS = "IOS", "iOS (APNs)"
    WEB = "WEB", "Web Push"


class Notification(UUIDModel):
    """User-targeted notification record with optional business and entity context."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )
    notification_type = models.CharField(
        max_length=32,
        choices=NotificationType.choices,
        default=NotificationType.SYSTEM,
        db_index=True,
    )
    title = models.CharField(max_length=200)
    message = models.TextField()
    severity = models.CharField(
        max_length=16,
        choices=NotificationSeverity.choices,
        default=NotificationSeverity.INFO,
        db_index=True,
    )
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    related_object_type = models.CharField(max_length=100, blank=True)
    related_object_id = models.CharField(max_length=64, blank=True)
    # Prepared for future multi-channel dispatch (in-app, email, push) without external SDK coupling.
    delivery_channels = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "notifications"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "is_read", "-created_at"], name="notif_user_read_idx"),
            models.Index(fields=["user", "notification_type"], name="notif_user_type_idx"),
        ]

    def __str__(self) -> str:
        return f"[{self.severity}] {self.title} ({self.user_id})"


class NotificationPreference(UUIDModel, TimeStampedModel):
    """Per-user channel, alert-category, and language preferences."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notification_preference",
    )
    in_app_enabled = models.BooleanField(default=True)
    email_enabled = models.BooleanField(default=True)
    push_enabled = models.BooleanField(default=False)
    financial_alerts_enabled = models.BooleanField(default=True)
    overdue_invoice_alerts_enabled = models.BooleanField(default=True)
    credit_readiness_alerts_enabled = models.BooleanField(default=True)
    cashflow_risk_alerts_enabled = models.BooleanField(default=True)
    preferred_language = models.CharField(
        max_length=5,
        choices=LanguageChoices.choices,
        default=LanguageChoices.ENGLISH,
    )

    class Meta:
        db_table = "notification_preferences"

    def __str__(self) -> str:
        return f"NotificationPreference({self.user_id})"


class PushDeviceToken(UUIDModel, TimeStampedModel):
    """Future-ready device registration table for Android/iOS push notifications."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="push_device_tokens",
    )
    platform = models.CharField(max_length=16, choices=PushPlatform.choices)
    device_token = models.CharField(max_length=512)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "push_device_tokens"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "platform", "device_token"],
                name="unique_user_platform_push_token",
            )
        ]
