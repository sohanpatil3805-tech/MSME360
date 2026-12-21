"""Serializers for customers, suppliers, invoices, and payments."""

from decimal import Decimal

from rest_framework import serializers

from apps.invoices.models import Customer, Invoice, InvoicePayment, InvoicePaymentStatus, Supplier


class CustomerSummarySerializer(serializers.ModelSerializer):
    """Minimal customer payload omitting personal contact info unless requested."""

    class Meta:
        model = Customer
        fields = [
            "id",
            "business",
            "name",
            "customer_identifier",
            "industry_or_category",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class CustomerDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = [
            "id",
            "business",
            "name",
            "customer_identifier",
            "contact_email",
            "contact_phone",
            "industry_or_category",
            "notes",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "business", "created_at", "updated_at"]
        extra_kwargs = {
            "customer_identifier": {"required": False, "default": "", "allow_blank": True},
            "contact_email": {"required": False, "default": "", "allow_blank": True},
            "contact_phone": {"required": False, "default": "", "allow_blank": True},
            "industry_or_category": {"required": False, "default": "", "allow_blank": True},
            "notes": {"required": False, "default": "", "allow_blank": True},
        }


class SupplierSummarySerializer(serializers.ModelSerializer):
    """Minimal supplier payload omitting personal contact info unless requested."""

    class Meta:
        model = Supplier
        fields = [
            "id",
            "business",
            "name",
            "supplier_identifier",
            "category",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class SupplierDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = Supplier
        fields = [
            "id",
            "business",
            "name",
            "supplier_identifier",
            "contact_email",
            "contact_phone",
            "category",
            "notes",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "business", "created_at", "updated_at"]
        extra_kwargs = {
            "supplier_identifier": {"required": False, "default": "", "allow_blank": True},
            "contact_email": {"required": False, "default": "", "allow_blank": True},
            "contact_phone": {"required": False, "default": "", "allow_blank": True},
            "category": {"required": False, "default": "", "allow_blank": True},
            "notes": {"required": False, "default": "", "allow_blank": True},
        }


class InvoicePaymentSerializer(serializers.ModelSerializer):
    amount = serializers.DecimalField(max_digits=18, decimal_places=2, min_value=Decimal("0.01"))

    class Meta:
        model = InvoicePayment
        fields = [
            "id",
            "business",
            "invoice",
            "payment_date",
            "amount",
            "payment_reference",
            "linked_transaction",
            "recorded_by",
            "notes",
            "created_at",
        ]
        read_only_fields = ["id", "business", "invoice", "recorded_by", "created_at"]
        extra_kwargs = {
            "payment_reference": {"required": False, "default": "", "allow_blank": True},
            "notes": {"required": False, "default": "", "allow_blank": True},
        }


class InvoiceSerializer(serializers.ModelSerializer):
    total_amount = serializers.DecimalField(max_digits=18, decimal_places=2, min_value=Decimal("0.01"))
    tax_amount = serializers.DecimalField(
        max_digits=18,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        allow_null=True,
    )
    payments = InvoicePaymentSerializer(many=True, read_only=True)

    class Meta:
        model = Invoice
        fields = [
            "id",
            "business",
            "invoice_number",
            "invoice_type",
            "customer",
            "supplier",
            "issue_date",
            "due_date",
            "total_amount",
            "amount_paid",
            "outstanding_amount",
            "tax_amount",
            "currency",
            "payment_status",
            "data_source",
            "notes",
            "payments",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "business",
            "amount_paid",
            "outstanding_amount",
            "payments",
            "created_at",
            "updated_at",
        ]
        extra_kwargs = {
            "notes": {"required": False, "default": "", "allow_blank": True},
        }

    def validate(self, attrs):
        issue = attrs.get("issue_date", getattr(self.instance, "issue_date", None))
        due = attrs.get("due_date", getattr(self.instance, "due_date", None))
        if issue and due and due < issue:
            raise serializers.ValidationError({"due_date": "Due date cannot be earlier than issue date."})
        total = attrs.get("total_amount", getattr(self.instance, "total_amount", None))
        tax = attrs.get("tax_amount", getattr(self.instance, "tax_amount", None))
        if tax is not None and total is not None and tax > total:
            raise serializers.ValidationError({"tax_amount": "Tax amount cannot exceed total amount."})
        return attrs


class InvoicePatchSerializer(serializers.ModelSerializer):
    payment_status = serializers.ChoiceField(
        choices=[
            (InvoicePaymentStatus.UNPAID, "Unpaid"),
            (InvoicePaymentStatus.OVERDUE, "Overdue"),
            (InvoicePaymentStatus.DISPUTED, "Disputed"),
            (InvoicePaymentStatus.CANCELLED, "Cancelled"),
        ],
        required=False,
    )

    class Meta:
        model = Invoice
        fields = ["due_date", "payment_status", "notes"]
