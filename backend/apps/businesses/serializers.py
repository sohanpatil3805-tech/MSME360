"""Serializers for MSME business profiles."""

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.businesses.models import (
    Business,
    BusinessType,
    EmployeeCountRange,
    IndustrySector,
    RegistrationType,
    TurnoverRange,
)
from apps.businesses.security import PINCODE_REGEX, validate_gstin_format, validate_pan_format


class BusinessSerializer(serializers.ModelSerializer):
    has_pan = serializers.SerializerMethodField()

    class Meta:
        model = Business
        fields = [
            "id",
            "business_name",
            "business_code",
            "business_type",
            "industry",
            "registration_type",
            "gstin",
            "pan_masked",
            "has_pan",
            "address",
            "city",
            "state",
            "pincode",
            "country",
            "establishment_date",
            "annual_turnover_range",
            "employee_count_range",
            "preferred_currency",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_has_pan(self, obj: Business) -> bool:
        return bool(obj.pan_hash)


class BusinessWriteSerializer(serializers.Serializer):
    business_name = serializers.CharField(max_length=200)
    business_type = serializers.ChoiceField(
        choices=BusinessType.choices,
        required=False,
        default=BusinessType.SOLE_PROPRIETORSHIP,
    )
    industry = serializers.ChoiceField(
        choices=IndustrySector.choices,
        required=False,
        default=IndustrySector.OTHER,
    )
    registration_type = serializers.ChoiceField(
        choices=RegistrationType.choices,
        required=False,
        default=RegistrationType.UNREGISTERED,
    )
    gstin = serializers.CharField(max_length=15, required=False, allow_null=True, allow_blank=True)
    pan = serializers.CharField(
        max_length=10,
        required=False,
        allow_null=True,
        allow_blank=True,
        write_only=True,
    )
    address = serializers.CharField(required=False, allow_blank=True, default="")
    city = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    state = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    pincode = serializers.CharField(max_length=10, required=False, allow_blank=True, default="")
    country = serializers.CharField(max_length=64, required=False, default="India")
    establishment_date = serializers.DateField(required=False, allow_null=True)
    annual_turnover_range = serializers.ChoiceField(
        choices=TurnoverRange.choices,
        required=False,
        default=TurnoverRange.UNDISCLOSED,
    )
    employee_count_range = serializers.ChoiceField(
        choices=EmployeeCountRange.choices,
        required=False,
        default=EmployeeCountRange.UNDISCLOSED,
    )
    preferred_currency = serializers.CharField(max_length=3, required=False, default="INR")

    def validate_gstin(self, value):
        try:
            return validate_gstin_format(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc

    def validate_pan(self, value):
        try:
            return validate_pan_format(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc

    def validate_preferred_currency(self, value: str) -> str:
        cleaned = value.strip().upper()
        if len(cleaned) != 3 or not cleaned.isalpha():
            raise serializers.ValidationError("Currency must be a 3-letter ISO code (e.g. INR).")
        return cleaned

    def validate(self, attrs):
        country = attrs.get("country", getattr(self.instance, "country", "India"))
        pincode = attrs.get("pincode", getattr(self.instance, "pincode", ""))
        if pincode and country.strip().lower() == "india" and not PINCODE_REGEX.match(pincode.strip()):
            raise serializers.ValidationError({"pincode": "Indian pincode must be 6 digits."})
        return attrs
