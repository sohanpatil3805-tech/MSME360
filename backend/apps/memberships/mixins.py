"""Reusable view mixin for enforcing business-level tenant & consent isolation."""

from apps.memberships.models import MembershipRole
from apps.memberships.services import BusinessAccessContext, resolve_business_access


class BusinessScopedViewMixin:
    """Resolves and authorizes access to `business_id` from URL kwargs."""

    WRITE_ROLES = (MembershipRole.OWNER, MembershipRole.MANAGER, MembershipRole.STAFF)
    MANAGEMENT_ROLES = (MembershipRole.OWNER, MembershipRole.MANAGER)
    OWNER_ONLY = (MembershipRole.OWNER,)

    def get_business_context(
        self,
        *,
        allowed_member_roles: tuple[str, ...] | None = None,
        required_grant_scope: str | None = None,
        allow_lender_read: bool = False,
    ) -> BusinessAccessContext:
        business_id = self.kwargs["business_id"]
        return resolve_business_access(
            user=self.request.user,
            business_id=business_id,
            allowed_member_roles=allowed_member_roles,
            required_grant_scope=required_grant_scope,
            allow_lender_read=allow_lender_read,
        )
