"""Notification URL routes mounted at /api/v1/notifications/."""

from django.urls import path

from apps.notifications.views import (
    NotificationListView,
    NotificationMarkReadView,
    NotificationPreferenceView,
)

app_name = "notifications"

urlpatterns = [
    path("", NotificationListView.as_view(), name="notification-list"),
    path("preferences/", NotificationPreferenceView.as_view(), name="notification-preferences"),
    path("<uuid:notification_id>/read/", NotificationMarkReadView.as_view(), name="notification-mark-read"),
]
