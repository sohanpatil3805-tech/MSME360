"""Custom user model with email authentication, role, status & language preference."""

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models

from apps.core.models import TimeStampedModel, UUIDModel


class UserRole(models.TextChoices):
    MSME_OWNER = "MSME_OWNER", "MSME Business Owner"
    LENDER = "LENDER", "Lender / Financial Investigator"
    ADMIN = "ADMIN", "Platform Administrator"


class LanguageChoices(models.TextChoices):
    ENGLISH = "en", "English"
    MARATHI = "mr", "Marathi"
    HINDI = "hi", "Hindi"


class AccountStatus(models.TextChoices):
    ACTIVE = "ACTIVE", "Active"
    PENDING_VERIFICATION = "PENDING_VERIFICATION", "Pending Verification"
    SUSPENDED = "SUSPENDED", "Suspended"
    DEACTIVATED = "DEACTIVATED", "Deactivated"


class UserManager(BaseUserManager):
    """Manager for email-authenticated MSME360 users."""

    def create_user(
        self,
        email: str,
        password: str | None = None,
        first_name: str = "",
        last_name: str = "",
        full_name: str = "",
        role: str = UserRole.MSME_OWNER,
        preferred_language: str = LanguageChoices.ENGLISH,
        **extra_fields,
    ):
        if not email:
            raise ValueError("Email address is required.")

        # Support legacy full_name kwarg cleanly by splitting into first/last if needed.
        if full_name and not (first_name or last_name):
            parts = full_name.strip().split(None, 1)
            first_name = parts[0]
            last_name = parts[1] if len(parts) > 1 else ""

        normalized_email = self.normalize_email(email).strip().lower()
        phone_number = extra_fields.pop("phone_number", None)
        if phone_number is not None:
            phone_number = phone_number.strip() or None

        user = self.model(
            email=normalized_email,
            first_name=first_name.strip(),
            last_name=last_name.strip(),
            phone_number=phone_number,
            role=role,
            preferred_language=preferred_language,
            **extra_fields,
        )
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email: str, password: str, **extra_fields):
        extra_fields.setdefault("role", UserRole.ADMIN)
        extra_fields.setdefault("account_status", AccountStatus.ACTIVE)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")
        return self.create_user(email=email, password=password, **extra_fields)


class User(UUIDModel, TimeStampedModel, AbstractBaseUser, PermissionsMixin):
    """Primary identity model supporting email login, status, role & DB-stored locale."""

    email = models.EmailField(unique=True, max_length=254)
    first_name = models.CharField(max_length=75, blank=True)
    last_name = models.CharField(max_length=75, blank=True)
    phone_number = models.CharField(max_length=20, null=True, blank=True)
    role = models.CharField(
        max_length=20,
        choices=UserRole.choices,
        default=UserRole.MSME_OWNER,
        db_index=True,
    )
    preferred_language = models.CharField(
        max_length=5,
        choices=LanguageChoices.choices,
        default=LanguageChoices.ENGLISH,
    )
    account_status = models.CharField(
        max_length=24,
        choices=AccountStatus.choices,
        default=AccountStatus.ACTIVE,
        db_index=True,
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    mfa_enabled = models.BooleanField(default=False)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: list[str] = ["first_name", "last_name"]

    class Meta:
        db_table = "users"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["phone_number"],
                condition=models.Q(phone_number__isnull=False) & ~models.Q(phone_number=""),
                name="unique_non_empty_user_phone",
            )
        ]

    @property
    def full_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()

    def save(self, *args, **kwargs):
        if self.email:
            self.email = self.email.strip().lower()
        if self.phone_number is not None:
            self.phone_number = self.phone_number.strip() or None
        if self.account_status in {AccountStatus.SUSPENDED, AccountStatus.DEACTIVATED}:
            self.is_active = False
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.email} ({self.role})"
