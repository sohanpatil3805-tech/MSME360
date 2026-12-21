from django.contrib import admin

from apps.financial_data.models import (
    FinancialDataSource,
    FinancialTransaction,
    InventoryItem,
    InventoryMovement,
    LoanLiability,
)


@admin.register(FinancialDataSource)
class FinancialDataSourceAdmin(admin.ModelAdmin):
    list_display = ("original_filename", "business", "source_type", "processing_status", "uploaded_at")
    list_filter = ("source_type", "processing_status")
    search_fields = ("original_filename", "business__business_name")


@admin.register(FinancialTransaction)
class FinancialTransactionAdmin(admin.ModelAdmin):
    list_display = (
        "transaction_date",
        "business",
        "transaction_type",
        "category",
        "direction",
        "amount",
        "currency",
        "reconciliation_status",
    )
    list_filter = ("transaction_type", "direction", "reconciliation_status", "currency")
    search_fields = ("description", "external_reference", "counterparty", "business__business_name")


@admin.register(InventoryItem)
class InventoryItemAdmin(admin.ModelAdmin):
    list_display = ("sku", "name", "business", "current_stock_quantity", "unit_of_measurement", "is_active")
    search_fields = ("sku", "name", "business__business_name")


@admin.register(InventoryMovement)
class InventoryMovementAdmin(admin.ModelAdmin):
    list_display = ("item", "business", "movement_type", "quantity_delta", "quantity_after", "occurred_at")
    list_filter = ("movement_type",)


@admin.register(LoanLiability)
class LoanLiabilityAdmin(admin.ModelAdmin):
    list_display = ("lender_name", "business", "loan_type", "outstanding_amount", "loan_status", "next_payment_date")
    list_filter = ("loan_type", "loan_status")
    search_fields = ("lender_name", "business__business_name")
