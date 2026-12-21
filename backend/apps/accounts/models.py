"""Custom user model locked in from Phase 1 with role & language preference."""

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


class UserManager(BaseUserManager):
    """Manager for email-authenticated MSME360 users."""

    def create_user(
        self,
        email: str,
        password: str | None = None,
        full_name: str = "",
        role: str = UserRole.MSME_OWNER,
        preferred_language: str = LanguageChoices.ENGLISH,
        **extra_fields,
    ):
        if not email:
            raise ValueError("Email address is required.")
        normalized_email = self.normalize_email(email).strip().lower()
        user = self.model(
            email=normalized_email,
            full_name=full_name.strip(),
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
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")
        return self.create_user(email=email, password=password, **extra_fields)


class User(UUIDModel, TimeStampedModel, AbstractBaseUser, PermissionsMixin):
    """Primary identity model supporting role-based access and DB-stored locale."""

    email = models.EmailField(unique=True, max_length=254)
    phone_number = models.CharField(max_length=20, null=True, blank=True)
    full_name = models.CharField(max_length=150, blank=True)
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
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    mfa_enabled = models.BooleanField(default=False)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: list[str] = ["full_name"]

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

    def __str__(self) -> str:
        return f"{self.email} ({self.role})"
