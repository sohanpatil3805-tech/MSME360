"""Shared Django settings for MSME360 modular monolith (Neon PostgreSQL ready)."""

import os
import sys
from datetime import timedelta
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent.parent.parent

MIGRATION_COMMANDS = {
    "migrate",
    "makemigrations",
    "showmigrations",
    "sqlmigrate",
    "inspectdb",
    "dbshell",
}


def env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def env_int(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    return int(raw)


def env_list(name: str, default: list[str] | None = None) -> list[str]:
    raw = os.getenv(name)
    if not raw:
        return list(default or [])
    return [item.strip() for item in raw.split(",") if item.strip()]


def _is_migration_invocation() -> bool:
    return any(arg in MIGRATION_COMMANDS for arg in sys.argv[1:3])


def _select_postgres_url(env_profile: str) -> tuple[str, bool]:
    """Select direct URL for schema migrations or pooled URL for app traffic."""
    use_direct = env_bool("USE_DIRECT_DB", False) or _is_migration_invocation()
    direct_url = os.getenv("DIRECT_DATABASE_URL", "").strip()

    if env_profile == "production":
        primary_url = (
            os.getenv("PROD_DATABASE_URL", "").strip()
            or os.getenv("DATABASE_URL", "").strip()
        )
    elif env_profile == "test":
        primary_url = (
            os.getenv("TEST_DATABASE_URL", "").strip()
            or os.getenv("DATABASE_URL", "").strip()
        )
    else:
        primary_url = (
            os.getenv("DEV_DATABASE_URL", "").strip()
            or os.getenv("DATABASE_URL", "").strip()
        )

    if use_direct and direct_url:
        return direct_url, True
    return primary_url, False


def build_postgres_database_config(env_profile: str = "development") -> dict:
    """Build PostgreSQL DATABASES['default'] supporting Neon pooled & direct URLs."""
    database_url, using_direct = _select_postgres_url(env_profile)
    connect_timeout = env_int("DB_CONNECT_TIMEOUT", 10)
    default_sslmode = os.getenv("DB_SSLMODE", "require").strip() or "require"
    explicit_conn_max_age = os.getenv("DB_CONN_MAX_AGE", "").strip()

    if database_url:
        parsed = urlparse(database_url)
        if parsed.scheme not in {"postgres", "postgresql"}:
            raise ValueError(
                f"Unsupported DATABASE_URL scheme '{parsed.scheme}'. Expected postgresql://."
            )
        hostname = parsed.hostname or ""
        is_pooler = "-pooler" in hostname or env_bool("DB_POOLED", False)

        query_options = {k: v[0] for k, v in parse_qs(parsed.query).items() if v}
        options: dict = {"connect_timeout": connect_timeout}
        options.update(query_options)
        options.setdefault("sslmode", default_sslmode)

        sslrootcert = os.getenv("DB_SSLROOTCERT", "").strip()
        if sslrootcert:
            options.setdefault("sslrootcert", sslrootcert)

        if explicit_conn_max_age:
            conn_max_age = int(explicit_conn_max_age)
        elif using_direct or is_pooler:
            # Neon PgBouncer handles pooling; short/zero conn_max_age avoids stale pooled handles.
            conn_max_age = 0
        else:
            conn_max_age = 60

        config: dict = {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": unquote(parsed.path.lstrip("/")),
            "USER": unquote(parsed.username or ""),
            "PASSWORD": unquote(parsed.password or ""),
            "HOST": hostname or "127.0.0.1",
            "PORT": str(parsed.port or 5432),
            "CONN_MAX_AGE": conn_max_age,
            "CONN_HEALTH_CHECKS": True,
            "OPTIONS": options,
        }
        if is_pooler or env_bool("DB_DISABLE_SERVER_SIDE_CURSORS", False):
            # Required for PgBouncer transaction pooling (Neon -pooler).
            config["DISABLE_SERVER_SIDE_CURSORS"] = True
        return config

    # Discrete DB_* fallback (never hardcodes a real password)
    conn_max_age = int(explicit_conn_max_age) if explicit_conn_max_age else 60
    host = os.getenv("DB_HOST", "127.0.0.1")
    pg_options: dict = {"connect_timeout": connect_timeout}
    if host not in {"127.0.0.1", "localhost", ""}:
        pg_options["sslmode"] = default_sslmode
    elif os.getenv("DB_SSLMODE", "").strip():
        pg_options["sslmode"] = default_sslmode

    return {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": os.getenv("DB_NAME", "msme360"),
        "USER": os.getenv("DB_USER", "msme360"),
        "PASSWORD": os.getenv("DB_PASSWORD", ""),
        "HOST": host,
        "PORT": os.getenv("DB_PORT", "5432"),
        "CONN_MAX_AGE": conn_max_age,
        "CONN_HEALTH_CHECKS": True,
        "OPTIONS": pg_options,
    }


# Core metadata
SERVICE_NAME = os.getenv("SERVICE_NAME", "msme360-backend")
API_VERSION = os.getenv("API_VERSION", "v1")
DJANGO_ENV = os.getenv("DJANGO_ENV", "development").strip().lower()

# Swagger and Redoc pages (off by default in production.py)
API_DOCS_ENABLED = env_bool("API_DOCS_ENABLED", True)

# Security (overridden strictly in production.py)
SECRET_KEY = os.getenv("SECRET_KEY", "")
DEBUG = False
ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", ["localhost", "127.0.0.1"])

# Installed apps (modular monolith)
DJANGO_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
]

THIRD_PARTY_APPS = [
    "corsheaders",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "drf_spectacular",
]

LOCAL_APPS = [
    "apps.core",
    "apps.audit",
    "apps.accounts",
    "apps.businesses",
    "apps.memberships",
    "apps.financial_data",
    "apps.invoices",
    "apps.notifications",
]

INSTALLED_APPS = DJANGO_APPS + THIRD_PARTY_APPS + LOCAL_APPS

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "apps.core.middleware.RequestIdMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# Database: Neon PostgreSQL is the canonical primary database.
DATABASES = {
    "default": build_postgres_database_config(DJANGO_ENV),
}

# Custom User model locked from Phase 1
AUTH_USER_MODEL = "accounts.User"

# Strong Argon2 password hashing (with PBKDF2 fallback)
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2SHA1PasswordHasher",
    "django.contrib.auth.hashers.ScryptPasswordHasher",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Localization (English, Marathi, Hindi)
SUPPORTED_LANGUAGES = ("en", "mr", "hi")
LANGUAGES = [
    ("en", "English"),
    ("mr", "Marathi"),
    ("hi", "Hindi"),
]
LANGUAGE_CODE = os.getenv("DEFAULT_LANGUAGE", "en")
TIME_ZONE = os.getenv("TIME_ZONE", "Asia/Kolkata")
USE_I18N = True
USE_TZ = True

# Static files
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS / CSRF
CORS_ALLOWED_ORIGINS = env_list(
    "CORS_ALLOWED_ORIGINS",
    ["http://localhost:5173", "http://127.0.0.1:5173"],
)
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = env_list(
    "CSRF_TRUSTED_ORIGINS",
    ["http://localhost:5173", "http://127.0.0.1:5173"],
)
CORS_ALLOW_HEADERS = [
    "accept",
    "accept-language",
    "authorization",
    "content-type",
    "idempotency-key",
    "x-client-platform",
    "x-csrftoken",
    "x-request-id",
]
CORS_EXPOSE_HEADERS = ["x-request-id"]

# Django REST Framework — deny-by-default; public endpoints opt in explicitly.
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "apps.core.exceptions.api_exception_handler",
    "DEFAULT_PAGINATION_CLASS": "apps.core.pagination.StandardPageNumberPagination",
    "PAGE_SIZE": 25,
    # login and register, counted per client address
    "DEFAULT_THROTTLE_RATES": {"auth": os.getenv("AUTH_THROTTLE_RATE", "20/min")},
    "COERCE_DECIMAL_TO_STRING": True,
    # keeps the real offset, a fixed "Z" would label India time as UTC
    "DATETIME_FORMAT": "iso-8601",
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=env_int("JWT_ACCESS_TOKEN_MINUTES", 15)),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=env_int("JWT_REFRESH_TOKEN_DAYS", 7)),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    "ALGORITHM": "HS256",
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "user_id",
}

SPECTACULAR_SETTINGS = {
    "TITLE": "MSME360 API",
    "DESCRIPTION": (
        "Versioned REST API for MSME360 financial intelligence, business governance, "
        "consent-based access control, ledger/invoice ingestion, and notifications."
    ),
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SERVE_PERMISSIONS": ["rest_framework.permissions.AllowAny"],
    "COMPONENT_SPLIT_REQUEST": True,
    "SCHEMA_PATH_PREFIX": r"/api/v1",
    "ENUM_NAME_OVERRIDES": {
        "UserRoleEnum": "apps.accounts.models.UserRole",
        "MembershipRoleEnum": "apps.memberships.models.MembershipRole",
    },
}

# Email baseline
EMAIL_BACKEND = os.getenv("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "noreply@msme360.local")

# Structured logging
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "standard": {
            "format": "%(asctime)s %(levelname)s %(name)s %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "standard",
        },
    },
    "root": {
        "handlers": ["console"],
        "level": LOG_LEVEL,
    },
}
