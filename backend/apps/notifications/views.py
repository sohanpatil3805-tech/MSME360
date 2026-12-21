"""Notification inbox and preference endpoints."""

from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.responses import success_response
from apps.notifications.models import Notification
from apps.notifications.serializers import NotificationPreferenceSerializer, NotificationSerializer
from apps.notifications.services import (
    get_or_create_notification_preference,
    mark_notification_read,
    update_notification_preferences,
)


class NotificationListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = NotificationSerializer

    def get_queryset(self):
        qs = Notification.objects.filter(user=self.request.user)
        is_read = self.request.query_params.get("is_read")
        if is_read in {"true", "false"}:
            qs = qs.filter(is_read=(is_read == "true"))
        notification_type = self.request.query_params.get("notification_type")
        if notification_type:
            qs = qs.filter(notification_type=notification_type)
        severity = self.request.query_params.get("severity")
        if severity:
            qs = qs.filter(severity=severity)
        business_id = self.request.query_params.get("business_id")
        if business_id:
            qs = qs.filter(business_id=business_id)
        return qs


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=None, responses=NotificationSerializer)
    def patch(self, request, notification_id):
        notif = mark_notification_read(user=request.user, notification_id=notification_id)
        return success_response(request, data=NotificationSerializer(notif).data)


class NotificationPreferenceView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=NotificationPreferenceSerializer)
    def get(self, request):
        pref = get_or_create_notification_preference(request.user)
        return success_response(request, data=NotificationPreferenceSerializer(pref).data)

    @extend_schema(request=NotificationPreferenceSerializer, responses=NotificationPreferenceSerializer)
    def patch(self, request):
        pref = get_or_create_notification_preference(request.user)
        serializer = NotificationPreferenceSerializer(instance=pref, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = update_notification_preferences(
            user=request.user,
            validated_data=serializer.validated_data,
        )
        return success_response(request, data=NotificationPreferenceSerializer(updated).data)
