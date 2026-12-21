"""MSME business profile model with optional registration & secure PAN handling."""

import secrets

from django.conf import settings
from django.db import models

from apps.businesses.security import PINCODE_REGEX, validate_gstin_format
from apps.core.models import TimeStampedModel, UUIDModel


class BusinessType(models.TextChoices):
    SOLE_PROPRIETORSHIP = "SOLE_PROPRIETORSHIP", "Sole Proprietorship"
    PARTNERSHIP = "PARTNERSHIP", "Partnership Firm"
    LLP = "LLP", "Limited Liability Partnership (LLP)"
    PRIVATE_LIMITED = "PRIVATE_LIMITED", "Private Limited Company"
    PUBLIC_LIMITED = "PUBLIC_LIMITED", "Public Limited Company"
    OPC = "OPC", "One Person Company (OPC)"
    HUF = "HUF", "Hindu Undivided Family (HUF)"
    COOPERATIVE = "COOPERATIVE", "Co-operative Society"
    UNREGISTERED = "UNREGISTERED", "Unregistered / Informal Micro Enterprise"
    OTHER = "OTHER", "Other"


class IndustrySector(models.TextChoices):
    MANUFACTURING = "MANUFACTURING", "Manufacturing"
    RETAIL_TRADE = "RETAIL_TRADE", "Retail Trade"
    WHOLESALE_TRADE = "WHOLESALE_TRADE", "Wholesale & Distribution"
    SERVICES = "SERVICES", "Professional & Business Services"
    LOGISTICS = "LOGISTICS", "Transport & Logistics"
    AGRI_FOOD = "AGRI_FOOD", "Agriculture & Food Processing"
    TEXTILES = "TEXTILES", "Textiles & Apparel"
    TECH_IT = "TECH_IT", "Technology & IT Services"
    CONSTRUCTION = "CONSTRUCTION", "Construction & Allied"
    HEALTHCARE = "HEALTHCARE", "Healthcare & Pharmacy"
    OTHER = "OTHER", "Other"


class RegistrationType(models.TextChoices):
    UDYAM = "UDYAM", "Udyam / MSME Registered"
    GST_REGISTERED = "GST_REGISTERED", "GST Registered"
    SHOPS_AND_ESTABLISHMENT = "SHOPS_AND_ESTABLISHMENT", "Shops & Establishment Act"
    MCA_REGISTERED = "MCA_REGISTERED", "MCA Registered"
    UNREGISTERED = "UNREGISTERED", "Unregistered / No Formal Registration"
    OTHER = "OTHER", "Other"


class TurnoverRange(models.TextChoices):
    BELOW_25L = "BELOW_25L", "Below 25 Lakhs"
    FROM_25L_TO_1CR = "25L_TO_1CR", "25 Lakhs - 1 Crore"
    FROM_1CR_TO_5CR = "1CR_TO_5CR", "1 Crore - 5 Crore"
    FROM_5CR_TO_25CR = "5CR_TO_25CR", "5 Crore - 25 Crore"
    FROM_25CR_TO_100CR = "25CR_TO_100CR", "25 Crore - 100 Crore"
    ABOVE_100CR = "ABOVE_100CR", "Above 100 Crore"
    UNDISCLOSED = "UNDISCLOSED", "Not Disclosed"


class EmployeeCountRange(models.TextChoices):
    FROM_1_TO_5 = "1_TO_5", "1 - 5"
    FROM_6_TO_20 = "6_TO_20", "6 - 20"
    FROM_21_TO_50 = "21_TO_50", "21 - 50"
    FROM_51_TO_250 = "51_TO_250", "51 - 250"
    ABOVE_250 = "ABOVE_250", "Above 250"
    UNDISCLOSED = "UNDISCLOSED", "Not Disclosed"


def generate_business_code() -> str:
    return f"MSME-{secrets.token_hex(5).upper()}"


class Business(UUIDModel, TimeStampedModel):
    """Independent MSME profile. GSTIN, PAN, and establishment date remain optional."""

    business_name = models.CharField(max_length=200)
    business_code = models.CharField(
        max_length=32,
        unique=True,
        default=generate_business_code,
        editable=False,
    )
    business_type = models.CharField(
        max_length=32,
        choices=BusinessType.choices,
        default=BusinessType.SOLE_PROPRIETORSHIP,
    )
    industry = models.CharField(
        max_length=32,
        choices=IndustrySector.choices,
        default=IndustrySector.OTHER,
    )
    registration_type = models.CharField(
        max_length=32,
        choices=RegistrationType.choices,
        default=RegistrationType.UNREGISTERED,
    )
    gstin = models.CharField(max_length=15, null=True, blank=True)
    # Never store plaintext PAN: keep masked display value + keyed HMAC digest only.
    pan_masked = models.CharField(max_length=10, blank=True)
    pan_hash = models.CharField(max_length=64, blank=True, db_index=True)

    address = models.TextField(blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    pincode = models.CharField(max_length=10, blank=True)
    country = models.CharField(max_length=64, default="India")

    establishment_date = models.DateField(null=True, blank=True)
    annual_turnover_range = models.CharField(
        max_length=24,
        choices=TurnoverRange.choices,
        default=TurnoverRange.UNDISCLOSED,
    )
    employee_count_range = models.CharField(
        max_length=20,
        choices=EmployeeCountRange.choices,
        default=EmployeeCountRange.UNDISCLOSED,
    )
    preferred_currency = models.CharField(max_length=3, default="INR")
    is_active = models.BooleanField(default=True, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_businesses",
    )

    class Meta:
        db_table = "businesses"
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["gstin"],
                condition=models.Q(gstin__isnull=False) & ~models.Q(gstin=""),
                name="unique_non_empty_business_gstin",
            )
        ]
        indexes = [
            models.Index(fields=["business_name"], name="biz_name_idx"),
            models.Index(fields=["industry", "state"], name="biz_industry_state_idx"),
        ]

    def clean(self):
        super().clean()
        if self.gstin:
            self.gstin = validate_gstin_format(self.gstin)
        else:
            self.gstin = None
        if self.pincode and self.country.lower() == "india":
            if not PINCODE_REGEX.match(self.pincode.strip()):
                from django.core.exceptions import ValidationError

                raise ValidationError({"pincode": "Indian pincode must be 6 digits."})

    def save(self, *args, **kwargs):
        self.business_name = self.business_name.strip()
        self.preferred_currency = (self.preferred_currency or "INR").strip().upper()
        if self.gstin:
            self.gstin = self.gstin.strip().upper() or None
        else:
            self.gstin = None
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f"{self.business_name} ({self.business_code})"
