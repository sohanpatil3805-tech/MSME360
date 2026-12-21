"""Notification creation, preference sync, and read-tracking services."""

from uuid import UUID

from django.db import transaction
from django.utils import timezone
from rest_framework import status as http_status

from apps.accounts.models import User
from apps.core.exceptions import DomainAPIError
from apps.notifications.models import (
    Notification,
    NotificationPreference,
    NotificationSeverity,
    NotificationType,
)


def get_or_create_notification_preference(user: User) -> NotificationPreference:
    pref, _ = NotificationPreference.objects.get_or_create(
        user=user,
        defaults={"preferred_language": user.preferred_language},
    )
    return pref


def create_notification(
    *,
    user: User,
    title: str,
    message: str,
    notification_type: str = NotificationType.SYSTEM,
    severity: str = NotificationSeverity.INFO,
    business=None,
    related_object_type: str = "",
    related_object_id: str = "",
) -> Notification:
    """Create an in-app notification record respecting channel preference metadata."""
    pref = get_or_create_notification_preference(user)
    channels: list[str] = []
    if pref.in_app_enabled:
        channels.append("IN_APP")
    if pref.email_enabled:
        channels.append("EMAIL")
    if pref.push_enabled:
        channels.append("PUSH")

    return Notification.objects.create(
        user=user,
        business=business,
        notification_type=notification_type,
        title=title.strip()[:200],
        message=message.strip(),
        severity=severity,
        related_object_type=related_object_type,
        related_object_id=related_object_id,
        delivery_channels=channels,
    )


@transaction.atomic
def mark_notification_read(*, user: User, notification_id: UUID) -> Notification:
    """Mark caller's notification as read; return 404 for other users' IDs."""
    notif = Notification.objects.select_for_update().filter(id=notification_id, user=user).first()
    if notif is None:
        raise DomainAPIError(
            message="Notification not found.",
            code="NOT_FOUND",
            status_code=http_status.HTTP_404_NOT_FOUND,
        )
    if not notif.is_read:
        notif.is_read = True
        notif.read_at = timezone.now()
        notif.save(update_fields=["is_read", "read_at"])
    return notif


@transaction.atomic
def update_notification_preferences(*, user: User, validated_data: dict) -> NotificationPreference:
    pref = get_or_create_notification_preference(user)
    for field, value in validated_data.items():
        setattr(pref, field, value)
    pref.save()
    if "preferred_language" in validated_data and user.preferred_language != pref.preferred_language:
        user.preferred_language = pref.preferred_language
        user.save(update_fields=["preferred_language", "updated_at"])
    return pref
