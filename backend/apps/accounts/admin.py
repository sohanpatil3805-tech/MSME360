from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from apps.accounts.models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ("-created_at",)
    list_display = ("email", "full_name", "role", "preferred_language", "is_active", "is_staff")
    list_filter = ("role", "preferred_language", "is_active", "is_staff")
    search_fields = ("email", "full_name", "phone_number")
    readonly_fields = ("id", "created_at", "updated_at", "last_login")

    fieldsets = (
        (None, {"fields": ("id", "email", "password")}),
        ("Profile & Localization", {"fields": ("full_name", "phone_number", "preferred_language")}),
        ("Role & Permissions", {"fields": ("role", "is_active", "is_staff", "is_superuser", "mfa_enabled", "groups", "user_permissions")}),
        ("Timestamps", {"fields": ("email_verified_at", "last_login", "created_at", "updated_at")}),
    )
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": ("email", "full_name", "role", "preferred_language", "password1", "password2"),
            },
        ),
    )
