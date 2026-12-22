"""Strict production settings for MSME360 backend (Neon PostgreSQL + SSL required)."""

import os

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F401, F403
from .base import (
    MIDDLEWARE,
    REST_FRAMEWORK,
    build_postgres_database_config,
    env_bool,
    env_int,
    env_list,
)

DEBUG = False

SECRET_KEY = os.getenv("SECRET_KEY", "").strip()
if not SECRET_KEY:
    raise ImproperlyConfigured("SECRET_KEY environment variable is required in production.")

if len(SECRET_KEY) < 50 or SECRET_KEY.startswith(("replace-with", "dev-only", "django-insecure")):
    raise ImproperlyConfigured("SECRET_KEY must be a random value of at least 50 characters.")

# no localhost defaults here, a missing value has to stop the start
ALLOWED_HOSTS = env_list("ALLOWED_HOSTS")
if not ALLOWED_HOSTS:
    raise ImproperlyConfigured("ALLOWED_HOSTS environment variable is required in production.")

if not (
    os.getenv("PROD_DATABASE_URL")
    or os.getenv("DATABASE_URL")
    or (os.getenv("DB_NAME") and os.getenv("DB_PASSWORD") and os.getenv("DB_HOST"))
):
    raise ImproperlyConfigured(
        "Neon/PostgreSQL credentials (PROD_DATABASE_URL or DATABASE_URL, or DB_NAME+DB_PASSWORD+DB_HOST) "
        "are required in production."
    )

DATABASES = {
    "default": build_postgres_database_config("production"),
}

sslmode = DATABASES["default"].get("OPTIONS", {}).get("sslmode", "")
if sslmode not in {"require", "verify-ca", "verify-full"}:
    raise ImproperlyConfigured(
        "Production PostgreSQL connections must enforce SSL (sslmode=require, verify-ca, or verify-full)."
    )

CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")
if not CORS_ALLOWED_ORIGINS:
    raise ImproperlyConfigured(
        "CORS_ALLOWED_ORIGINS must contain the address of the frontend in production."
    )

API_DOCS_ENABLED = env_bool("API_DOCS_ENABLED", False)

# number of proxies in front of the app, so the rate limit sees the real client address
REST_FRAMEWORK["NUM_PROXIES"] = env_int("NUM_PROXIES", 1)

# WhiteNoise serves the admin files, right after SecurityMiddleware
MIDDLEWARE = [MIDDLEWARE[0], "whitenoise.middleware.WhiteNoiseMiddleware", *MIDDLEWARE[1:]]
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

# Transport & browser security headers
SECURE_SSL_REDIRECT = True
# the hosting platform checks this address over plain HTTP
SECURE_REDIRECT_EXEMPT = [r"^api/v1/health/$"]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = 31536000
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
