"""Core API views including the live health check endpoint."""

import logging
from datetime import UTC, datetime

from django.conf import settings
from django.db import connections
from django.db.utils import OperationalError
from django.http import JsonResponse
from drf_spectacular.utils import extend_schema
from rest_framework import status as http_status
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from apps.core.responses import success_response

logger = logging.getLogger(__name__)


def _check_database() -> tuple[bool, str]:
    """Run a lightweight connectivity check without leaking credentials or hostnames."""
    conn = connections["default"]
    engine_label = conn.vendor  # e.g. 'postgresql', 'sqlite'
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        return True, engine_label
    except OperationalError:
        logger.warning("Health check database probe failed.", exc_info=True)
        return False, engine_label


class HealthCheckView(APIView):
    """Public readiness endpoint consumed by the frontend and monitoring probes."""

    permission_classes = [AllowAny]
    authentication_classes: list = []

    @extend_schema(responses={200: dict, 503: dict})
    def get(self, request):
        db_ok, db_engine = _check_database()
        overall_ok = db_ok
        payload = {
            "status": "ok" if overall_ok else "degraded",
            "service": settings.SERVICE_NAME,
            "api_version": settings.API_VERSION,
            "environment": settings.DJANGO_ENV,
            "database": {
                "status": "ok" if db_ok else "unavailable",
                "engine": db_engine,
            },
            "supported_languages": list(settings.SUPPORTED_LANGUAGES),
        }
        return success_response(
            request,
            data=payload,
            status_code=http_status.HTTP_200_OK if overall_ok else http_status.HTTP_503_SERVICE_UNAVAILABLE,
        )


def custom_404_view(request, exception=None):
    """Return canonical JSON 404 envelope for unmatched routes."""
    return JsonResponse(
        {
            "success": False,
            "error": {
                "code": "NOT_FOUND",
                "message": "The requested resource was not found.",
            },
            "meta": {
                "request_id": getattr(request, "request_id", None),
                "timestamp": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            },
        },
        status=404,
    )


def custom_500_view(request):
    """Return canonical JSON 500 envelope for unhandled errors."""
    return JsonResponse(
        {
            "success": False,
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "An unexpected server error occurred.",
            },
            "meta": {
                "request_id": getattr(request, "request_id", None),
                "timestamp": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            },
        },
        status=500,
    )
