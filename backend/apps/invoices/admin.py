from django.contrib import admin

from apps.invoices.models import Customer, Invoice, InvoicePayment, Supplier


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ("name", "business", "customer_identifier", "industry_or_category", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name", "customer_identifier", "business__business_name")


@admin.register(Supplier)
class SupplierAdmin(admin.ModelAdmin):
    list_display = ("name", "business", "supplier_identifier", "category", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name", "supplier_identifier", "business__business_name")


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = (
        "invoice_number",
        "business",
        "invoice_type",
        "total_amount",
        "amount_paid",
        "outstanding_amount",
        "payment_status",
        "due_date",
    )
    list_filter = ("invoice_type", "payment_status", "currency")
    search_fields = ("invoice_number", "business__business_name")


@admin.register(InvoicePayment)
class InvoicePaymentAdmin(admin.ModelAdmin):
    list_display = ("invoice", "business", "payment_date", "amount", "payment_reference", "created_at")
    search_fields = ("invoice__invoice_number", "payment_reference")
