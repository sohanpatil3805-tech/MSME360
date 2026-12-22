"""Deterministic test settings for MSME360 backend."""

import os

from .base import *  # noqa: F401, F403
from .base import build_postgres_database_config

DEBUG = False
SECRET_KEY = os.getenv("SECRET_KEY") or "test-only-secret-key-msme360-minimum-32-bytes"
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]

# Use Neon/PostgreSQL test DB when TEST_DATABASE_URL or DB_NAME is explicitly set;
# otherwise fall back to isolated in-memory SQLite so automated tests run offline.
if os.getenv("TEST_DATABASE_URL") or os.getenv("DB_NAME"):
    DATABASES = {"default": build_postgres_database_config("test")}
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": ":memory:",
        }
    }

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.MD5PasswordHasher",
]
# tests log in many times from the same address
REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"] = {"auth": None}  # noqa: F405
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
