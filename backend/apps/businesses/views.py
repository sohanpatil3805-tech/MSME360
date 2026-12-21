"""Business profile list, creation, retrieval, and update endpoints."""

from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework import status as http_status
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from apps.businesses.serializers import BusinessSerializer, BusinessWriteSerializer
from apps.businesses.services import create_business, update_business
from apps.core.responses import success_response
from apps.memberships.mixins import BusinessScopedViewMixin
from apps.memberships.models import AccessScope
from apps.memberships.services import get_accessible_businesses_queryset


class BusinessListCreateView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = BusinessSerializer

    def get_queryset(self):
        return get_accessible_businesses_queryset(self.request.user)

    @extend_schema(request=BusinessWriteSerializer, responses=BusinessSerializer)
    def post(self, request):
        serializer = BusinessWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        business = create_business(
            owner=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(
            request,
            data=BusinessSerializer(business).data,
            status_code=http_status.HTTP_201_CREATED,
        )


class BusinessDetailView(BusinessScopedViewMixin, APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses=BusinessSerializer)
    def get(self, request, business_id):
        ctx = self.get_business_context(
            required_grant_scope=AccessScope.BUSINESS_PROFILE,
            allow_lender_read=True,
        )
        return success_response(request, data=BusinessSerializer(ctx.business).data)

    @extend_schema(request=BusinessWriteSerializer, responses=BusinessSerializer)
    def patch(self, request, business_id):
        ctx = self.get_business_context(allowed_member_roles=self.MANAGEMENT_ROLES)
        serializer = BusinessWriteSerializer(
            instance=ctx.business,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated = update_business(
            business=ctx.business,
            actor=request.user,
            validated_data=serializer.validated_data,
            request=request,
        )
        return success_response(request, data=BusinessSerializer(updated).data)
