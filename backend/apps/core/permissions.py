"""Role-based access control (RBAC) permission primitives."""

from rest_framework.permissions import BasePermission

from apps.accounts.models import AccountStatus, UserRole


class _HasRole(BasePermission):
    allowed_roles: tuple[str, ...] = ()

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and getattr(user, "account_status", AccountStatus.ACTIVE) == AccountStatus.ACTIVE
            and getattr(user, "role", None) in self.allowed_roles
        )


class IsMsmeOwner(_HasRole):
    """Grants access only to active MSME Business Owner accounts."""

    allowed_roles = (UserRole.MSME_OWNER,)


class IsLender(_HasRole):
    """Grants access only to active Lender / Financial Investigator accounts."""

    allowed_roles = (UserRole.LENDER,)


class IsPlatformAdmin(_HasRole):
    """Grants access only to active Platform Administrator accounts."""

    allowed_roles = (UserRole.ADMIN,)


class IsMsmeOwnerOrLender(_HasRole):
    """Grants access to owners or lenders (views must still enforce tenant/consent scope)."""

    allowed_roles = (UserRole.MSME_OWNER, UserRole.LENDER)
