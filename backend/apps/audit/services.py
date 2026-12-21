"""Audit logging helper with PII/secret redaction."""

from typing import Any

from apps.audit.models import AuditLog

REDACTED_KEYS = frozenset(
    {
        "password",
        "token",
        "access",
        "refresh",
        "secret",
        "pan",
        "authorization",
    }
)


def _sanitize_metadata(data: dict[str, Any] | None) -> dict[str, Any]:
    if not data:
        return {}
    cleaned: dict[str, Any] = {}
    for key, value in data.items():
        if key.lower() in REDACTED_KEYS:
            cleaned[key] = "[REDACTED]"
        elif isinstance(value, dict):
            cleaned[key] = _sanitize_metadata(value)
        else:
            cleaned[key] = value
    return cleaned


def _extract_client_ip(request) -> str | None:
    if request is None:
        return None
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        return forwarded.split(",")[0].strip()[:45]
    return request.META.get("REMOTE_ADDR")


def record_audit_event(
    *,
    action: str,
    entity_type: str,
    entity_id: Any = "",
    actor=None,
    business_id=None,
    request=None,
    metadata: dict[str, Any] | None = None,
) -> AuditLog:
    """Create an immutable audit log entry safely."""
    resolved_actor = actor
    if resolved_actor is None and request is not None:
        user = getattr(request, "user", None)
        if user is not None and getattr(user, "is_authenticated", False):
            resolved_actor = user

    actor_role = getattr(resolved_actor, "role", "") if resolved_actor else ""
    request_id = getattr(request, "request_id", "") or ""
    user_agent = ""
    if request is not None:
        user_agent = str(request.META.get("HTTP_USER_AGENT", ""))[:255]

    return AuditLog.objects.create(
        actor=resolved_actor,
        actor_role=actor_role,
        business_id=business_id,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else "",
        request_id=request_id,
        ip_address=_extract_client_ip(request),
        user_agent=user_agent,
        metadata=_sanitize_metadata(metadata),
    )
