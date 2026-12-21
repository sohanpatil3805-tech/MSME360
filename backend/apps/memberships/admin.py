from django.contrib import admin

from apps.memberships.models import BusinessAccessGrant, BusinessMembership


@admin.register(BusinessMembership)
class BusinessMembershipAdmin(admin.ModelAdmin):
    list_display = ("business", "user", "role", "status", "created_at")
    list_filter = ("role", "status")
    search_fields = ("business__business_name", "user__email")


@admin.register(BusinessAccessGrant)
class BusinessAccessGrantAdmin(admin.ModelAdmin):
    list_display = ("business", "recipient", "status", "granted_at", "expires_at", "revoked_at")
    list_filter = ("status",)
    search_fields = ("business__business_name", "recipient__email")
