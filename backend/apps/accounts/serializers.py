"""Serializers for authentication and user profiles."""

from rest_framework import serializers

from apps.accounts.models import LanguageChoices, User, UserRole


class UserProfileSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "first_name",
            "last_name",
            "full_name",
            "phone_number",
            "preferred_language",
            "role",
            "account_status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class RegisterRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, min_length=10, max_length=128)
    first_name = serializers.CharField(max_length=75)
    last_name = serializers.CharField(max_length=75, required=False, allow_blank=True, default="")
    phone_number = serializers.CharField(max_length=20, required=False, allow_null=True, allow_blank=True)
    preferred_language = serializers.ChoiceField(
        choices=LanguageChoices.choices,
        default=LanguageChoices.ENGLISH,
    )
    role = serializers.ChoiceField(
        choices=[
            (UserRole.MSME_OWNER, "MSME Business Owner"),
            (UserRole.LENDER, "Lender / Financial Investigator"),
        ],
        default=UserRole.MSME_OWNER,
    )


class LoginRequestSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True)


class LogoutRequestSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class UserProfileUpdateSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=75, required=False)
    last_name = serializers.CharField(max_length=75, required=False, allow_blank=True)
    phone_number = serializers.CharField(max_length=20, required=False, allow_null=True, allow_blank=True)
    preferred_language = serializers.ChoiceField(choices=LanguageChoices.choices, required=False)
