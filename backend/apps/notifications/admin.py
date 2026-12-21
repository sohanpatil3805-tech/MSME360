from django.contrib import admin

from apps.notifications.models import Notification, NotificationPreference, PushDeviceToken


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("title", "user", "notification_type", "severity", "is_read", "created_at")
    list_filter = ("notification_type", "severity", "is_read")
    search_fields = ("title", "message", "user__email")


@admin.register(NotificationPreference)
class NotificationPreferenceAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "in_app_enabled",
        "email_enabled",
        "push_enabled",
        "financial_alerts_enabled",
        "preferred_language",
    )


@admin.register(PushDeviceToken)
class PushDeviceTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "is_active", "created_at")
