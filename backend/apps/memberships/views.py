"""Membership and access-grant views under /api/v1/businesses/{business_id}/."""

from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework import status as http_status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.core.responses import success_response
from apps.memberships.mixins import BusinessScopedViewMixin
from apps.memberships.models import BusinessAccessGrant, BusinessMembership
from apps.memberships.serializers import (
    BusinessAccessGrantCreateSerializer,
    BusinessAccessGrantSerializer,
    BusinessMembershipCreateSerializer,
    BusinessMembershipSerializer,
    BusinessMembershipUpdateSerializer,
)
from apps.memberships.services import (
    add_business_member,
    create_access_grant,
    revoke_access_grant,
    update_business_member,
)


class BusinessMemberListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = BusinessMembershipSerializer

    def get_queryset(self):
        ctx = self.get_business_context()
        return BusinessMembership.objects.filter(business=ctx.business).select_related("user")

    @extend_schema(request=BusinessMembershipCreateSerializer, responses=BusinessMembershipSerializer)
    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        serializer = BusinessMembershipCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        membership = add_business_member(
            business=ctx.business,
            actor_membership=ctx.membership,
            target_email=serializer.validated_data["email"],
            role=serializer.validated_data["role"],
            request=request,
        )
        return success_response(
            request,
            data=BusinessMembershipSerializer(membership).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class BusinessMemberDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=BusinessMembershipUpdateSerializer, responses=BusinessMembershipSerializer)
    def patch(self, request, business_id, member_id):
        ctx = self.get_business_context(allowed_member_roles=self.OWNER_ONLY)
        serializer = BusinessMembershipUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        membership = update_business_member(
            business=ctx.business,
            actor_membership=ctx.membership,
            member_id=member_id,
            role=serializer.validated_data.get("role"),
            status=serializer.validated_data.get("status"),
            request=request,
        )
        return success_response(request, data=BusinessMembershipSerializer(membership).data)


class BusinessAccessGrantListCreateView(BusinessScopedViewMixin, generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = BusinessAccessGrantSerializer

    def get_queryset(self):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        return BusinessAccessGrant.objects.filter(business=ctx.business).select_related("recipient")

    @extend_schema(request=BusinessAccessGrantCreateSerializer, responses=BusinessAccessGrantSerializer)
    def post(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.OWNER_ONLY)
        serializer = BusinessAccessGrantCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        grant = create_access_grant(
            business=ctx.business,
            actor=request.user,
            recipient_email=serializer.validated_data["recipient_email"],
            permission_scope=serializer.validated_data["permission_scope"],
            expires_at=serializer.validated_data["expires_at"],
            purpose=serializer.validated_data.get("purpose", ""),
            request=request,
        )
        return success_response(
            request,
            data=BusinessAccessGrantSerializer(grant).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class BusinessAccessGrantRevokeView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=None, responses=BusinessAccessGrantSerializer)
    def post(self, request, business_id, grant_id):
        ctx = self.get_business_context(allowed_member_roles=self.OWNER_ONLY)
        grant = revoke_access_grant(
            business=ctx.business,
            actor=request.user,
            grant_id=grant_id,
            request=request,
        )
        return success_response(request, data=BusinessAccessGrantSerializer(grant).data)
