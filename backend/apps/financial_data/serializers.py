"""Serializers for financial data sources, transactions, inventory, and loans."""

from decimal import Decimal

from rest_framework import serializers

from apps.financial_data.models import (
    FinancialDataSource,
    FinancialTransaction,
    InventoryItem,
    InventoryMovement,
    LoanLiability,
)


class FinancialDataSourceSerializer(serializers.ModelSerializer):
    class Meta:
        model = FinancialDataSource
        fields = [
            "id",
            "business",
            "source_type",
            "original_filename",
            "file_storage_ref",
            "file_checksum_sha256",
            "uploaded_at",
            "processing_status",
            "processing_error",
            "reporting_period_start",
            "reporting_period_end",
            "reporting_period_label",
            "uploaded_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "business",
            "uploaded_at",
            "uploaded_by",
            "created_at",
            "updated_at",
        ]
        extra_kwargs = {
            "file_checksum_sha256": {"required": False, "default": "", "allow_blank": True},
            "processing_error": {"required": False, "default": "", "allow_blank": True},
            "reporting_period_label": {"required": False, "default": "", "allow_blank": True},
        }

    def validate_file_storage_ref(self, value: str) -> str:
        cleaned = value.strip()
        lowered = cleaned.lower()
        if lowered.startswith("http://") or lowered.startswith("https://"):
            raise serializers.ValidationError(
                "Public HTTP/HTTPS URLs are not permitted. Provide a private storage key/reference."
            )
        return cleaned

    def validate(self, attrs):
        start = attrs.get("reporting_period_start", getattr(self.instance, "reporting_period_start", None))
        end = attrs.get("reporting_period_end", getattr(self.instance, "reporting_period_end", None))
        if start and end and end < start:
            raise serializers.ValidationError(
                {"reporting_period_end": "Reporting period end date cannot precede start date."}
            )
        return attrs


class FinancialTransactionSerializer(serializers.ModelSerializer):
    amount = serializers.DecimalField(max_digits=18, decimal_places=2, min_value=Decimal("0.01"))

    class Meta:
        model = FinancialTransaction
        fields = [
            "id",
            "business",
            "external_reference",
            "idempotency_key",
            "transaction_date",
            "description",
            "transaction_type",
            "category",
            "amount",
            "currency",
            "direction",
            "counterparty",
            "customer",
            "supplier",
            "data_source",
            "reconciliation_status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "business", "created_at", "updated_at"]
        extra_kwargs = {
            "external_reference": {"required": False, "default": "", "allow_blank": True},
            "description": {"required": False, "default": "", "allow_blank": True},
            "counterparty": {"required": False, "default": "", "allow_blank": True},
        }


class InventoryItemSerializer(serializers.ModelSerializer):
    current_stock_quantity = serializers.DecimalField(
        max_digits=18,
        decimal_places=4,
        min_value=Decimal("0.0000"),
        required=False,
    )
    unit_cost = serializers.DecimalField(
        max_digits=18,
        decimal_places=4,
        min_value=Decimal("0.0000"),
        required=False,
        allow_null=True,
    )
    selling_price = serializers.DecimalField(
        max_digits=18,
        decimal_places=4,
        min_value=Decimal("0.0000"),
        required=False,
        allow_null=True,
    )
    reorder_threshold = serializers.DecimalField(
        max_digits=18,
        decimal_places=4,
        min_value=Decimal("0.0000"),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = InventoryItem
        fields = [
            "id",
            "business",
            "name",
            "sku",
            "unit_of_measurement",
            "current_stock_quantity",
            "unit_cost",
            "selling_price",
            "currency",
            "reorder_threshold",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "business", "created_at", "updated_at"]


class InventoryMovementSerializer(serializers.ModelSerializer):
    class Meta:
        model = InventoryMovement
        fields = [
            "id",
            "business",
            "item",
            "movement_type",
            "quantity_delta",
            "quantity_after",
            "unit_cost_at_movement",
            "reference_note",
            "data_source",
            "occurred_at",
            "recorded_by",
            "created_at",
        ]
        read_only_fields = ["id", "business", "item", "quantity_after", "recorded_by", "created_at"]
        extra_kwargs = {
            "reference_note": {"required": False, "default": "", "allow_blank": True},
        }


class LoanLiabilitySerializer(serializers.ModelSerializer):
    principal_amount = serializers.DecimalField(
        max_digits=18, decimal_places=2, min_value=Decimal("0.00"), required=False, allow_null=True
    )
    outstanding_amount = serializers.DecimalField(
        max_digits=18, decimal_places=2, min_value=Decimal("0.00"), required=False, allow_null=True
    )
    interest_rate = serializers.DecimalField(
        max_digits=7, decimal_places=4, min_value=Decimal("0.0000"), required=False, allow_null=True
    )
    emi_amount = serializers.DecimalField(
        max_digits=18, decimal_places=2, min_value=Decimal("0.00"), required=False, allow_null=True
    )

    class Meta:
        model = LoanLiability
        fields = [
            "id",
            "business",
            "lender_name",
            "loan_type",
            "principal_amount",
            "outstanding_amount",
            "interest_rate",
            "emi_amount",
            "repayment_frequency",
            "currency",
            "start_date",
            "maturity_date",
            "next_payment_date",
            "loan_status",
            "data_source",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "business", "created_at", "updated_at"]
        extra_kwargs = {
            "notes": {"required": False, "default": "", "allow_blank": True},
        }

    def validate(self, attrs):
        start = attrs.get("start_date", getattr(self.instance, "start_date", None))
        maturity = attrs.get("maturity_date", getattr(self.instance, "maturity_date", None))
        if start and maturity and maturity < start:
            raise serializers.ValidationError(
                {"maturity_date": "Maturity date cannot precede start date."}
            )
        return attrs
