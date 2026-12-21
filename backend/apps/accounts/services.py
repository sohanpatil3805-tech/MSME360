"""Account lifecycle, JWT authentication, and profile services."""

from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import status as http_status
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import AccountStatus, User, UserRole
from apps.audit.services import record_audit_event
from apps.core.exceptions import DomainAPIError
from apps.notifications.models import NotificationPreference


def issue_jwt_tokens_for_user(user: User) -> dict[str, str]:
    refresh = RefreshToken.for_user(user)
    refresh["role"] = user.role
    refresh["preferred_language"] = user.preferred_language
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
    }


@transaction.atomic
def register_user(
    *,
    email: str,
    password: str,
    first_name: str,
    last_name: str,
    phone_number: str | None = None,
    preferred_language: str = "en",
    role: str = UserRole.MSME_OWNER,
    request=None,
) -> tuple[User, dict[str, str]]:
    """Register a new MSME Owner or Lender user with hashed password & notification defaults."""
    if role == UserRole.ADMIN:
        raise DomainAPIError(
            message="Administrator accounts cannot be self-registered.",
            code="PERMISSION_DENIED",
            status_code=http_status.HTTP_403_FORBIDDEN,
        )

    normalized_email = User.objects.normalize_email(email).strip().lower()
    if User.objects.filter(email=normalized_email).exists():
        raise DomainAPIError(
            message="An account with this email already exists.",
            code="CONFLICT",
            status_code=http_status.HTTP_409_CONFLICT,
        )

    temp_user = User(
        email=normalized_email,
        first_name=first_name.strip(),
        last_name=last_name.strip(),
        role=role,
        preferred_language=preferred_language,
    )
    try:
        validate_password(password, user=temp_user)
    except DjangoValidationError as exc:
        raise DomainAPIError(
            message="Password does not meet security requirements.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
            details={"password": list(exc.messages)},
        ) from exc

    user = User.objects.create_user(
        email=normalized_email,
        password=password,
        first_name=first_name,
        last_name=last_name,
        phone_number=phone_number,
        preferred_language=preferred_language,
        role=role,
        account_status=AccountStatus.ACTIVE,
    )
    NotificationPreference.objects.create(
        user=user,
        preferred_language=user.preferred_language,
    )
    tokens = issue_jwt_tokens_for_user(user)
    record_audit_event(
        action="auth.registered",
        entity_type="User",
        entity_id=user.id,
        actor=user,
        request=request,
        metadata={"role": user.role, "preferred_language": user.preferred_language},
    )
    return user, tokens


def authenticate_user(*, email: str, password: str, request=None) -> tuple[User, dict[str, str]]:
    """Authenticate an active user with email & password and issue JWT pair."""
    normalized_email = (email or "").strip().lower()
    user = authenticate(request=request, username=normalized_email, password=password)
    if user is None:
        raise DomainAPIError(
            message="Invalid email or password.",
            code="AUTHENTICATION_REQUIRED",
            status_code=http_status.HTTP_401_UNAUTHORIZED,
        )
    if not user.is_active or user.account_status != AccountStatus.ACTIVE:
        raise DomainAPIError(
            message="Account is not active.",
            code="PERMISSION_DENIED",
            status_code=http_status.HTTP_403_FORBIDDEN,
        )

    user.last_login = timezone.now()
    user.save(update_fields=["last_login", "updated_at"])
    tokens = issue_jwt_tokens_for_user(user)
    record_audit_event(
        action="auth.login",
        entity_type="User",
        entity_id=user.id,
        actor=user,
        request=request,
    )
    return user, tokens


def logout_user(*, refresh_token: str, user: User, request=None) -> None:
    """Invalidate the caller's refresh token using SimpleJWT's blacklist."""
    try:
        token = RefreshToken(refresh_token)
        token.blacklist()
    except TokenError as exc:
        raise DomainAPIError(
            message="Invalid or expired refresh token.",
            code="VALIDATION_ERROR",
            status_code=http_status.HTTP_400_BAD_REQUEST,
        ) from exc

    record_audit_event(
        action="auth.logout",
        entity_type="User",
        entity_id=user.id,
        actor=user,
        request=request,
    )


@transaction.atomic
def update_user_profile(*, user: User, data: dict, request=None) -> User:
    """Update allowed self-service profile fields and sync language preference."""
    updated_fields: list[str] = []
    for field in ("first_name", "last_name", "phone_number", "preferred_language"):
        if field in data:
            setattr(user, field, data[field])
            updated_fields.append(field)

    if updated_fields:
        user.save()
        if "preferred_language" in updated_fields:
            NotificationPreference.objects.update_or_create(
                user=user,
                defaults={"preferred_language": user.preferred_language},
            )
        record_audit_event(
            action="accounts.profile_updated",
            entity_type="User",
            entity_id=user.id,
            actor=user,
            request=request,
            metadata={"updated_fields": updated_fields},
        )
    return user
