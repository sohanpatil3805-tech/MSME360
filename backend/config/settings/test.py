"""Deterministic test settings for MSME360 backend."""

import os

from .base import *  # noqa: F401, F403
from .base import build_postgres_database_config

DEBUG = False
SECRET_KEY = os.getenv("SECRET_KEY") or "test-only-secret-key-msme360"
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]

# Use PostgreSQL in CI/local when DATABASE_URL or DB_NAME is explicitly provided;
# otherwise fall back to fast isolated in-memory SQLite so unit tests always run.
if os.getenv("DATABASE_URL") or os.getenv("DB_NAME"):
    DATABASES = {"default": build_postgres_database_config()}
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
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
