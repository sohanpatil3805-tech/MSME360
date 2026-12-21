"""Serializers for business memberships and consent access grants."""

from rest_framework import serializers

from apps.memberships.models import (
    AccessScope,
    BusinessAccessGrant,
    BusinessMembership,
    MembershipRole,
    MembershipStatus,
)


class BusinessMembershipSerializer(serializers.ModelSerializer):
    user_email = serializers.EmailField(source="user.email", read_only=True)
    user_first_name = serializers.CharField(source="user.first_name", read_only=True)
    user_last_name = serializers.CharField(source="user.last_name", read_only=True)

    class Meta:
        model = BusinessMembership
        fields = [
            "id",
            "business",
            "user",
            "user_email",
            "user_first_name",
            "user_last_name",
            "role",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class BusinessMembershipCreateSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    role = serializers.ChoiceField(choices=MembershipRole.choices, default=MembershipRole.STAFF)


class BusinessMembershipUpdateSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=MembershipRole.choices, required=False)
    status = serializers.ChoiceField(
        choices=[
            (MembershipStatus.ACTIVE, "Active"),
            (MembershipStatus.SUSPENDED, "Suspended"),
            (MembershipStatus.REVOKED, "Revoked"),
        ],
        required=False,
    )


class BusinessAccessGrantSerializer(serializers.ModelSerializer):
    recipient_email = serializers.EmailField(source="recipient.email", read_only=True)
    effective_status = serializers.CharField(read_only=True)

    class Meta:
        model = BusinessAccessGrant
        fields = [
            "id",
            "business",
            "recipient",
            "recipient_email",
            "permission_scope",
            "purpose",
            "status",
            "effective_status",
            "granted_at",
            "expires_at",
            "revoked_at",
        ]
        read_only_fields = fields


class BusinessAccessGrantCreateSerializer(serializers.Serializer):
    recipient_email = serializers.EmailField(max_length=254)
    permission_scope = serializers.ListField(
        child=serializers.ChoiceField(choices=AccessScope.choices),
        allow_empty=False,
    )
    expires_at = serializers.DateTimeField()
    purpose = serializers.CharField(required=False, allow_blank=True, default="")
