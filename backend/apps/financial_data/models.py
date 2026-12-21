"""Financial data source, transaction, inventory, and loan liability models."""

from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from apps.core.models import TimeStampedModel, UUIDModel


class DataSourceType(models.TextChoices):
    BANK_STATEMENT = "BANK_STATEMENT", "Bank Statement"
    SALES_RECORD = "SALES_RECORD", "Sales Record"
    CUSTOMER_INVOICE = "CUSTOMER_INVOICE", "Customer Invoice"
    SUPPLIER_INVOICE = "SUPPLIER_INVOICE", "Supplier Invoice"
    INVENTORY_RECORD = "INVENTORY_RECORD", "Inventory Record"
    EXPENSE_RECORD = "EXPENSE_RECORD", "Expense Record"
    LOAN_RECORD = "LOAN_RECORD", "Loan Record"
    OTHER = "OTHER", "Other Supporting Financial Document"


class ProcessingStatus(models.TextChoices):
    PENDING = "PENDING", "Pending"
    VALIDATING = "VALIDATING", "Validating"
    PROCESSED = "PROCESSED", "Processed"
    PARTIAL = "PARTIAL", "Partially Processed"
    FAILED = "FAILED", "Failed"


class TransactionType(models.TextChoices):
    SALES = "SALES", "Sales Revenue"
    PURCHASE = "PURCHASE", "Inventory / Material Purchase"
    EXPENSE = "EXPENSE", "Operating Expense"
    PAYROLL = "PAYROLL", "Salary & Payroll"
    TAX = "TAX", "Tax / GST"
    LOAN_REPAYMENT = "LOAN_REPAYMENT", "Loan EMI / Repayment"
    LOAN_DISBURSEMENT = "LOAN_DISBURSEMENT", "Loan Disbursement"
    OWNER_CONTRIBUTION = "OWNER_CONTRIBUTION", "Owner Capital Injection"
    OWNER_DRAW = "OWNER_DRAW", "Owner Withdrawal"
    BANK_TRANSFER = "BANK_TRANSFER", "Internal Bank Transfer"
    REFUND = "REFUND", "Refund"
    OTHER = "OTHER", "Other"


class TransactionDirection(models.TextChoices):
    DEBIT = "DEBIT", "Debit (Outflow)"
    CREDIT = "CREDIT", "Credit (Inflow)"


class ReconciliationStatus(models.TextChoices):
    UNRECONCILED = "UNRECONCILED", "Unreconciled"
    PARTIALLY_RECONCILED = "PARTIALLY_RECONCILED", "Partially Reconciled"
    RECONCILED = "RECONCILED", "Reconciled"
    EXCLUDED = "EXCLUDED", "Excluded"


class InventoryMovementType(models.TextChoices):
    PURCHASE = "PURCHASE", "Purchase"
    SALE = "SALE", "Sale"
    ADJUSTMENT = "ADJUSTMENT", "Adjustment"
    RETURN = "RETURN", "Return"


class LoanType(models.TextChoices):
    TERM_LOAN = "TERM_LOAN", "Term Loan"
    WORKING_CAPITAL = "WORKING_CAPITAL", "Working Capital Loan"
    OVERDRAFT_CC = "OVERDRAFT_CC", "Overdraft / Cash Credit"
    EQUIPMENT_FINANCE = "EQUIPMENT_FINANCE", "Equipment Finance"
    INVOICE_FINANCING = "INVOICE_FINANCING", "Invoice / Bill Discounting"
    UNSECURED_BUSINESS = "UNSECURED_BUSINESS", "Unsecured Business Loan"
    INFORMAL_CREDIT = "INFORMAL_CREDIT", "Informal / Trade Credit"
    CREDIT_CARD = "CREDIT_CARD", "Business Credit Card"
    OTHER = "OTHER", "Other"


class RepaymentFrequency(models.TextChoices):
    MONTHLY = "MONTHLY", "Monthly"
    WEEKLY = "WEEKLY", "Weekly"
    QUARTERLY = "QUARTERLY", "Quarterly"
    BULLET = "BULLET", "Bullet / Lump Sum"
    ON_DEMAND = "ON_DEMAND", "On Demand"
    OTHER = "OTHER", "Other"
    UNKNOWN = "UNKNOWN", "Unknown"


class LoanStatus(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    CLOSED = "CLOSED", "Closed"
    RESTRUCTURED = "RESTRUCTURED", "Restructured"
    OVERDUE = "OVERDUE", "Overdue"
    DEFAULTED = "DEFAULTED", "Defaulted"
    UNKNOWN = "UNKNOWN", "Unknown"


class FinancialDataSource(UUIDModel, TimeStampedModel):
    """Metadata for an uploaded or connected financial document/dataset."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="data_sources",
    )
    source_type = models.CharField(max_length=32, choices=DataSourceType.choices, db_index=True)
    original_filename = models.CharField(max_length=255)
    # Private object key or relative internal storage reference — never an unrestricted public URL.
    file_storage_ref = models.CharField(max_length=512)
    file_checksum_sha256 = models.CharField(max_length=64, blank=True, db_index=True)
    uploaded_at = models.DateTimeField(auto_now_add=True, db_index=True)
    processing_status = models.CharField(
        max_length=20,
        choices=ProcessingStatus.choices,
        default=ProcessingStatus.PENDING,
        db_index=True,
    )
    processing_error = models.TextField(blank=True)
    reporting_period_start = models.DateField(null=True, blank=True)
    reporting_period_end = models.DateField(null=True, blank=True)
    reporting_period_label = models.CharField(max_length=64, blank=True)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="uploaded_data_sources",
    )

    class Meta:
        db_table = "financial_data_sources"
        ordering = ["-uploaded_at"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(reporting_period_start__isnull=True)
                    | models.Q(reporting_period_end__isnull=True)
                    | models.Q(reporting_period_end__gte=models.F("reporting_period_start"))
                ),
                name="datasource_period_end_gte_start",
            )
        ]
        indexes = [
            models.Index(fields=["business", "source_type", "processing_status"], name="ds_biz_type_status_idx"),
        ]

    def clean(self):
        super().clean()
        ref_lower = (self.file_storage_ref or "").strip().lower()
        if ref_lower.startswith("http://") or ref_lower.startswith("https://"):
            raise ValidationError(
                {
                    "file_storage_ref": (
                        "Public HTTP/HTTPS URLs are not permitted. Store a private storage key/reference."
                    )
                }
            )
        if (
            self.reporting_period_start
            and self.reporting_period_end
            and self.reporting_period_end < self.reporting_period_start
        ):
            raise ValidationError(
                {"reporting_period_end": "Reporting period end date cannot precede start date."}
            )

    def __str__(self) -> str:
        return f"{self.original_filename} ({self.source_type})"


class FinancialTransaction(UUIDModel, TimeStampedModel):
    """Structured financial transaction with strict decimal precision and duplicate guards."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="transactions",
    )
    external_reference = models.CharField(max_length=128, blank=True)
    idempotency_key = models.CharField(max_length=128, null=True, blank=True)
    transaction_date = models.DateField(db_index=True)
    description = models.TextField(blank=True)
    transaction_type = models.CharField(
        max_length=24,
        choices=TransactionType.choices,
        default=TransactionType.OTHER,
        db_index=True,
    )
    category = models.CharField(max_length=64, default="UNCATEGORIZED", db_index=True)
    amount = models.DecimalField(max_digits=18, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    direction = models.CharField(max_length=10, choices=TransactionDirection.choices)
    counterparty = models.CharField(max_length=200, blank=True)
    customer = models.ForeignKey(
        "invoices.Customer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transactions",
    )
    supplier = models.ForeignKey(
        "invoices.Supplier",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transactions",
    )
    data_source = models.ForeignKey(
        FinancialDataSource,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transactions",
    )
    reconciliation_status = models.CharField(
        max_length=24,
        choices=ReconciliationStatus.choices,
        default=ReconciliationStatus.UNRECONCILED,
        db_index=True,
    )

    class Meta:
        db_table = "financial_transactions"
        ordering = ["-transaction_date", "-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=Decimal("0.00")),
                name="tx_amount_gt_zero",
            ),
            models.UniqueConstraint(
                fields=["business", "idempotency_key"],
                condition=models.Q(idempotency_key__isnull=False) & ~models.Q(idempotency_key=""),
                name="unique_biz_tx_idempotency_key",
            ),
            models.UniqueConstraint(
                fields=["business", "external_reference", "transaction_date", "amount", "direction"],
                condition=~models.Q(external_reference=""),
                name="unique_biz_tx_external_fingerprint",
            ),
        ]
        indexes = [
            models.Index(fields=["business", "-transaction_date"], name="tx_biz_date_idx"),
            models.Index(fields=["business", "transaction_type"], name="tx_biz_type_idx"),
            models.Index(fields=["business", "category"], name="tx_biz_category_idx"),
            models.Index(fields=["business", "reconciliation_status"], name="tx_biz_recon_idx"),
        ]

    def clean(self):
        super().clean()
        if self.data_source_id and self.data_source.business_id != self.business_id:
            raise ValidationError({"data_source": "Data source must belong to the same business."})
        if self.customer_id and self.customer.business_id != self.business_id:
            raise ValidationError({"customer": "Customer must belong to the same business."})
        if self.supplier_id and self.supplier.business_id != self.business_id:
            raise ValidationError({"supplier": "Supplier must belong to the same business."})

    def save(self, *args, **kwargs):
        self.external_reference = (self.external_reference or "").strip()
        if self.idempotency_key is not None:
            self.idempotency_key = self.idempotency_key.strip() or None
        self.currency = (self.currency or "INR").strip().upper()
        self.category = (self.category or "UNCATEGORIZED").strip().upper()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.transaction_date} {self.direction} {self.amount} {self.currency}"


class InventoryItem(UUIDModel, TimeStampedModel):
    """Foundational inventory SKU/item master record."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="inventory_items",
    )
    name = models.CharField(max_length=200)
    sku = models.CharField(max_length=64)
    unit_of_measurement = models.CharField(max_length=32, default="PCS")
    current_stock_quantity = models.DecimalField(
        max_digits=18,
        decimal_places=4,
        default=Decimal("0.0000"),
    )
    # Nullable prices/thresholds distinguish missing data from explicit zero.
    unit_cost = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    selling_price = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    currency = models.CharField(max_length=3, default="INR")
    reorder_threshold = models.DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "inventory_items"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["business", "sku"],
                name="unique_biz_inventory_sku",
            ),
            models.CheckConstraint(
                condition=models.Q(current_stock_quantity__gte=Decimal("0.0000")),
                name="inv_item_stock_gte_zero",
            ),
            models.CheckConstraint(
                condition=models.Q(unit_cost__isnull=True) | models.Q(unit_cost__gte=Decimal("0.0000")),
                name="inv_item_unit_cost_null_or_gte_zero",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(selling_price__isnull=True)
                    | models.Q(selling_price__gte=Decimal("0.0000"))
                ),
                name="inv_item_selling_price_null_or_gte_zero",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(reorder_threshold__isnull=True)
                    | models.Q(reorder_threshold__gte=Decimal("0.0000"))
                ),
                name="inv_item_reorder_null_or_gte_zero",
            ),
        ]
        indexes = [
            models.Index(fields=["business", "name"], name="invitem_biz_name_idx"),
        ]

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        self.sku = self.sku.strip().upper()
        self.currency = (self.currency or "INR").strip().upper()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.sku} - {self.name}"


class InventoryMovement(UUIDModel):
    """Append-only inventory stock movement history."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="inventory_movements",
    )
    item = models.ForeignKey(
        InventoryItem,
        on_delete=models.PROTECT,
        related_name="movements",
    )
    movement_type = models.CharField(max_length=16, choices=InventoryMovementType.choices, db_index=True)
    quantity_delta = models.DecimalField(max_digits=18, decimal_places=4)
    quantity_after = models.DecimalField(max_digits=18, decimal_places=4)
    unit_cost_at_movement = models.DecimalField(
        max_digits=18,
        decimal_places=4,
        null=True,
        blank=True,
    )
    reference_note = models.CharField(max_length=255, blank=True)
    data_source = models.ForeignKey(
        FinancialDataSource,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="inventory_movements",
    )
    occurred_at = models.DateTimeField(db_index=True)
    recorded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="recorded_inventory_movements",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "inventory_movements"
        ordering = ["-occurred_at", "-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=~models.Q(quantity_delta=Decimal("0.0000")),
                name="inv_move_delta_nonzero",
            ),
            models.CheckConstraint(
                condition=models.Q(quantity_after__gte=Decimal("0.0000")),
                name="inv_move_after_gte_zero",
            ),
        ]
        indexes = [
            models.Index(fields=["business", "item", "-occurred_at"], name="invmove_biz_item_dt_idx"),
        ]

    def clean(self):
        super().clean()
        if self.item_id and self.item.business_id != self.business_id:
            raise ValidationError({"item": "Inventory item must belong to the same business."})

    def __str__(self) -> str:
        return f"{self.movement_type} {self.quantity_delta} ({self.item_id})"


class LoanLiability(UUIDModel, TimeStampedModel):
    """Existing business loan or liability record allowing partial/incomplete inputs."""

    business = models.ForeignKey(
        "businesses.Business",
        on_delete=models.PROTECT,
        related_name="loans",
    )
    lender_name = models.CharField(max_length=200)
    loan_type = models.CharField(
        max_length=24,
        choices=LoanType.choices,
        default=LoanType.OTHER,
        db_index=True,
    )
    # All numeric & date fields below allow NULL to distinguish unknown/missing data from zero.
    principal_amount = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    outstanding_amount = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    interest_rate = models.DecimalField(max_digits=7, decimal_places=4, null=True, blank=True)
    emi_amount = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    repayment_frequency = models.CharField(
        max_length=16,
        choices=RepaymentFrequency.choices,
        default=RepaymentFrequency.UNKNOWN,
    )
    currency = models.CharField(max_length=3, default="INR")
    start_date = models.DateField(null=True, blank=True)
    maturity_date = models.DateField(null=True, blank=True)
    next_payment_date = models.DateField(null=True, blank=True)
    loan_status = models.CharField(
        max_length=20,
        choices=LoanStatus.choices,
        default=LoanStatus.ACTIVE,
        db_index=True,
    )
    data_source = models.ForeignKey(
        FinancialDataSource,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="loans",
    )
    notes = models.TextField(blank=True)

    class Meta:
        db_table = "loan_liabilities"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(principal_amount__isnull=True) | models.Q(principal_amount__gte=Decimal("0.00")),
                name="loan_principal_null_or_gte_zero",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(outstanding_amount__isnull=True)
                    | models.Q(outstanding_amount__gte=Decimal("0.00"))
                ),
                name="loan_outstanding_null_or_gte_zero",
            ),
            models.CheckConstraint(
                condition=models.Q(interest_rate__isnull=True) | models.Q(interest_rate__gte=Decimal("0.0000")),
                name="loan_rate_null_or_gte_zero",
            ),
            models.CheckConstraint(
                condition=models.Q(emi_amount__isnull=True) | models.Q(emi_amount__gte=Decimal("0.00")),
                name="loan_emi_null_or_gte_zero",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(start_date__isnull=True)
                    | models.Q(maturity_date__isnull=True)
                    | models.Q(maturity_date__gte=models.F("start_date"))
                ),
                name="loan_maturity_gte_start",
            ),
        ]
        indexes = [
            models.Index(fields=["business", "loan_status"], name="loan_biz_status_idx"),
        ]

    def clean(self):
        super().clean()
        if self.start_date and self.maturity_date and self.maturity_date < self.start_date:
            raise ValidationError({"maturity_date": "Maturity date cannot precede start date."})
        if self.data_source_id and self.data_source.business_id != self.business_id:
            raise ValidationError({"data_source": "Data source must belong to the same business."})

    def save(self, *args, **kwargs):
        self.lender_name = self.lender_name.strip()
        self.currency = (self.currency or "INR").strip().upper()
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.lender_name} - {self.loan_type} ({self.loan_status})"
