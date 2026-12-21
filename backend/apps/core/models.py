"""Shared abstract base models for MSME360."""

import uuid

from django.db import models


class UUIDModel(models.Model):
    """Abstract base model using UUIDv4 primary keys to prevent ID enumeration."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    class Meta:
        abstract = True


class TimeStampedModel(models.Model):
    """Abstract base model maintaining creation and last-modification timestamps."""

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True
