"""Validation and secure handling helpers for tax/business identifiers."""

import hashlib
import hmac
import os
import re

from django.conf import settings
from django.core.exceptions import ValidationError

GSTIN_REGEX = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$")
PAN_REGEX = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]{1}$")
PINCODE_REGEX = re.compile(r"^[0-9]{6}$")


def normalize_gstin(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip().upper()
    return cleaned or None


def validate_gstin_format(value: str | None) -> str | None:
    cleaned = normalize_gstin(value)
    if cleaned is None:
        return None
    if not GSTIN_REGEX.match(cleaned):
        raise ValidationError("GSTIN must be a valid 15-character Indian GSTIN.")
    return cleaned


def validate_pan_format(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip().upper()
    if not cleaned:
        return None
    if not PAN_REGEX.match(cleaned):
        raise ValidationError("PAN must be a valid 10-character Indian PAN (e.g. ABCDE1234F).")
    return cleaned


def mask_pan(pan: str) -> str:
    """Mask PAN so plaintext is never exposed in responses (e.g. ******234F)."""
    cleaned = pan.strip().upper()
    if len(cleaned) != 10:
        return "**********"
    return f"******{cleaned[6:]}"


def hash_pan(pan: str) -> str:
    """Compute a keyed HMAC-SHA256 digest of PAN for secure deduplication without plaintext storage."""
    cleaned = pan.strip().upper()
    key = (os.getenv("DATA_HASH_KEY") or settings.SECRET_KEY or "msme360-pan-hmac").encode("utf-8")
    return hmac.new(key, cleaned.encode("utf-8"), hashlib.sha256).hexdigest()
