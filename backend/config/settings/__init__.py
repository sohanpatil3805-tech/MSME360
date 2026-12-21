"""Environment-driven settings selector for MSME360 backend."""

import os

_ENV = os.getenv("DJANGO_ENV", "development").strip().lower()

if _ENV == "production":
    from .production import *  # noqa: F401, F403
elif _ENV == "test":
    from .test import *  # noqa: F401, F403
else:
    from .development import *  # noqa: F401, F403
