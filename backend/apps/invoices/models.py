"""Customer, Supplier, Invoice, and InvoicePayment models."""

from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from apps.core.models import TimeStampedModel, UUIDModel


class InvoiceType(models.TextChoices):
    CUSTOMER_INVOICE = "CUSTOMER_INVOICE", "Customer Invoice (Receivable)"
    SUPPLIER_INVOICE = "SUPPLIER_INVOICE", "Supplier Invoice (Payable)"


class InvoicePaymentStatus(models.TextChoices):
    UNPAID = "UNPAID", "Unpaid"
    PARTIALLY_PAID = "PARTIALLY_PAID", "Partially Paid"
    PAID = "PAID", "Paid"
    OVERDUE = "OVERDUE", "Overdue"
    CANCELLED = "CANCELLED", "Cancelled"
    DISPUTED = "DISPUTED", "Disputed"


class Customer(UUIDModel, TimeStampedModel):
    """Business-scoped customer master record."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="customers",
    )
    name = models.CharField(max_length=200)
    customer_identifier = models.CharField(max_length=64, blank=True)
    contact_email = models.EmailField(max_length=254, blank=True)
    contact_phone = models.CharField(max_length=20, blank=True)
    industry_or_category = models.CharField(max_length=100, blank=True)
    notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "customers"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "customer_identifier"],
                condition=~models.Q(customer_identifier=""),
                name="unique_biz_customer_identifier",
            )
        ]
        indexes = [
            models.Index(fields=["business", "name"], name="cust_biz_name_idx"),
        ]

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        self.customer_identifier = self.customer_identifier.strip()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.name} ({self.business_id})"


class Supplier(UUIDModel, TimeStampedModel):
    """Business-scoped supplier/vendor master record."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="suppliers",
    )
    name = models.CharField(max_length=200)
    supplier_identifier = models.CharField(max_length=64, blank=True)
    contact_email = models.EmailField(max_length=254, blank=True)
    contact_phone = models.CharField(max_length=20, blank=True)
    category = models.CharField(max_length=100, blank=True)
    notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "suppliers"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "supplier_identifier"],
                condition=~models.Q(supplier_identifier=""),
                name="unique_biz_supplier_identifier",
            )
        ]
        indexes = [
            models.Index(fields=["business", "name"], name="supp_biz_name_idx"),
        ]

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        self.supplier_identifier = self.supplier_identifier.strip()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.name} ({self.business_id})"


class Invoice(UUIDModel, TimeStampedModel):
    """Customer or supplier invoice with strict decimal totals and partial-payment tracking."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="invoices",
    )
    invoice_number = models.CharField(max_length=64)
    invoice_type = models.CharField(
        max_length=24,
        choices=InvoiceType.choices,
        db_index=True,
    )
    customer = models.ForeignKey(
        Customer,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="invoices",
    )
    supplier = models.ForeignKey(
        Supplier,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="invoices",
    )
    issue_date = models.DateField(db_index=True)
    due_date = models.DateField(db_index=True)
    total_amount = models.DecimalField(max_digits=18, decimal_places=2)
    amount_paid = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal("0.00"))
    outstanding_amount = models.DecimalField(max_digits=18, decimal_places=2)
    tax_amount = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    currency = models.CharField(max_length=3, default="INR")
    payment_status = models.CharField(
        max_length=20,
        choices=InvoicePaymentStatus.choices,
        default=InvoicePaymentStatus.UNPAID,
        db_index=True,
    )
    data_source = models.ForeignKey(
        "financial_data.FinancialDataSource",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="invoices",
    )
    notes = models.TextField(blank=True)

    class Meta:
        db_table = "invoices"
        ordering = ["-issue_date", "-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "invoice_type", "invoice_number"],
                name="unique_biz_invoice_type_number",
            ),
            models.CheckConstraint(
                condition=models.Q(due_date__gte=models.F("issue_date")),
                name="invoice_due_gte_issue",
            ),
            models.CheckConstraint(
                condition=models.Q(total_amount__gt=Decimal("0.00")),
                name="invoice_total_gt_zero",
            ),
            models.CheckConstraint(
                condition=models.Q(amount_paid__gte=Decimal("0.00")),
                name="invoice_paid_gte_zero",
            ),
            models.CheckConstraint(
                condition=models.Q(outstanding_amount__gte=Decimal("0.00")),
                name="invoice_outstanding_gte_zero",
            ),
            models.CheckConstraint(
                condition=models.Q(amount_paid__lte=models.F("total_amount")),
                name="invoice_paid_lte_total",
            ),
            models.CheckConstraint(
                condition=models.Q(tax_amount__isnull=True) | models.Q(tax_amount__gte=Decimal("0.00")),
                name="invoice_tax_null_or_gte_zero",
            ),
        ]
        indexes = [
            models.Index(fields=["business", "invoice_type", "payment_status"], name="inv_biz_type_status_idx"),
            models.Index(fields=["business", "due_date"], name="inv_biz_due_idx"),
        ]

    def clean(self):
        super().clean()
        if self.due_date and self.issue_date and self.due_date < self.issue_date:
            raise ValidationError({"due_date": "Due date cannot be earlier than issue date."})
        if self.invoice_type == InvoiceType.CUSTOMER_INVOICE and self.supplier_id is not None:
            raise ValidationError({"supplier": "Customer invoices cannot link to a supplier."})
        if self.invoice_type == InvoiceType.SUPPLIER_INVOICE and self.customer_id is not None:
            raise ValidationError({"customer": "Supplier invoices cannot link to a customer."})
        if self.customer_id and self.customer.business_id != self.business_id:
            raise ValidationError({"customer": "Customer must belong to the same business."})
        if self.supplier_id and self.supplier.business_id != self.business_id:
            raise ValidationError({"supplier": "Supplier must belong to the same business."})
        if self.data_source_id and self.data_source.business_id != self.business_id:
            raise ValidationError({"data_source": "Data source must belong to the same business."})
        if self.tax_amount is not None and self.total_amount is not None and self.tax_amount > self.total_amount:
            raise ValidationError({"tax_amount": "Tax amount cannot exceed total invoice amount."})

    def save(self, *args, **kwargs):
        self.invoice_number = self.invoice_number.strip()
        self.currency = (self.currency or "INR").strip().upper()
        if self.outstanding_amount is None and self.total_amount is not None:
            self.outstanding_amount = self.total_amount - (self.amount_paid or Decimal("0.00"))
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.invoice_number} ({self.invoice_type})"


class InvoicePayment(UUIDModel):
    """Individual partial or full payment applied to an Invoice."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="invoice_payments",
    )
    invoice = models.ForeignKey(
        Invoice,
        on_delete=models.PROTECT,
        related_name="payments",
    )
    payment_date = models.DateField(db_index=True)
    amount = models.DecimalField(max_digits=18, decimal_places=2)
    payment_reference = models.CharField(max_length=128, blank=True)
    linked_transaction = models.ForeignKey(
        "financial_data.FinancialTransaction",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="invoice_payments",
    )
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="recorded_invoice_payments",
    )
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "invoice_payments"
        ordering = ["-payment_date", "-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=Decimal("0.00")),
                name="invoice_payment_amount_gt_zero",
            )
        ]
        indexes = [
            models.Index(fields=["business", "invoice"], name="invpay_biz_inv_idx"),
        ]

    def clean(self):
        super().clean()
        if self.invoice_id and self.invoice.business_id != self.business_id:
            raise ValidationError({"invoice": "Invoice must belong to the same business."})
        if self.linked_transaction_id and self.linked_transaction.business_id != self.business_id:
            raise ValidationError(
                {"linked_transaction": "Linked transaction must belong to the same business."}
            )

    def __str__(self) -> str:
        return f"Payment {self.amount} for {self.invoice_id}"
