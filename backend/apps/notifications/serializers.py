"""Serializers for notifications and channel preferences."""

from rest_framework import serializers

from apps.accounts.models import LanguageChoices
from apps.notifications.models import Notification, NotificationPreference


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = [
            "id",
            "user",
            "business",
            "notification_type",
            "title",
            "message",
            "severity",
            "is_read",
            "read_at",
            "related_object_type",
            "related_object_id",
            "delivery_channels",
            "created_at",
        ]
        read_only_fields = fields


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    preferred_language = serializers.ChoiceField(choices=LanguageChoices.choices)

    class Meta:
        model = NotificationPreference
        fields = [
            "id",
            "in_app_enabled",
            "email_enabled",
            "push_enabled",
            "financial_alerts_enabled",
            "overdue_invoice_alerts_enabled",
            "credit_readiness_alerts_enabled",
            "cashflow_risk_alerts_enabled",
            "preferred_language",
            "updated_at",
        ]
        read_only_fields = ["id", "updated_at"]
