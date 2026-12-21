"""Local development settings for MSME360 backend."""

import os

from .base import *  # noqa: F401, F403
from .base import BASE_DIR, env_bool

DEBUG = env_bool("DEBUG", True)
SECRET_KEY = os.getenv("SECRET_KEY") or "dev-only-insecure-secret-key-do-not-use-in-production"

# PostgreSQL is the default even in development. Developers without a local
# PostgreSQL instance may explicitly opt into SQLite for Phase 1 smoke tests.
if env_bool("USE_SQLITE_FOR_DEV", False):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

# Enable browsable API renderer only during local development.
REST_FRAMEWORK["DEFAULT_RENDERER_CLASSES"] = [  # noqa: F405
    "rest_framework.renderers.JSONRenderer",
    "rest_framework.renderers.BrowsableAPIRenderer",
]
