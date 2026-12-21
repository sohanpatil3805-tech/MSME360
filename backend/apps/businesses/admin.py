from django.contrib import admin

from apps.businesses.models import Business


@admin.register(Business)
class BusinessAdmin(admin.ModelAdmin):
    list_display = (
        "business_name",
        "business_code",
        "business_type",
        "industry",
        "city",
        "state",
        "preferred_currency",
        "is_active",
        "created_at",
    )
    list_filter = ("business_type", "industry", "registration_type", "is_active", "state")
    search_fields = ("business_name", "business_code", "gstin", "city")
    readonly_fields = ("id", "business_code", "pan_masked", "pan_hash", "created_at", "updated_at")
