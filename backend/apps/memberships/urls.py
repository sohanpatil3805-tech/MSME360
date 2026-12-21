"""Membership and access-grant URL routes."""

from django.urls import path

from apps.memberships.views import (
    BusinessAccessGrantListCreateView,
    BusinessAccessGrantRevokeView,
    BusinessMemberDetailView,
    BusinessMemberListCreateView,
)

app_name = "memberships"

urlpatterns = [
    path("members/", BusinessMemberListCreateView.as_view(), name="member-list-create"),
    path("members/<uuid:member_id>/", BusinessMemberDetailView.as_view(), name="member-detail"),
    path("access-grants/", BusinessAccessGrantListCreateView.as_view(), name="grant-list-create"),
    path("access-grants/<uuid:grant_id>/revoke/", BusinessAccessGrantRevokeView.as_view(), name="grant-revoke"),
]
