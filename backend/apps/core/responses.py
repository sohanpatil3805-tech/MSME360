"""Standardized JSON response helpers matching API_DESIGN.md."""

from datetime import UTC, datetime
from typing import Any

from rest_framework import status as http_status
from rest_framework.response import Response


def _build_meta(request, extra_meta: dict[str, Any] | None = None) -> dict[str, Any]:
    meta: dict[str, Any] = {
        "request_id": getattr(request, "request_id", None),
        "timestamp": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    if extra_meta:
        meta.update(extra_meta)
    return meta


def success_response(
    request,
    data: Any,
    status_code: int = http_status.HTTP_200_OK,
    meta: dict[str, Any] | None = None,
) -> Response:
    """Wrap a successful API payload in the canonical envelope."""
    return Response(
        {
            "success": True,
            "data": data,
            "meta": _build_meta(request, meta),
        },
        status=status_code,
    )


def error_response(
    request,
    code: str,
    message: str,
    status_code: int = http_status.HTTP_400_BAD_REQUEST,
    details: Any = None,
) -> Response:
    """Wrap an error payload in the canonical envelope."""
    error_payload: dict[str, Any] = {
        "code": code,
        "message": message,
    }
    if details is not None:
        error_payload["details"] = details

    return Response(
        {
            "success": False,
            "error": error_payload,
            "meta": _build_meta(request),
        },
        status=status_code,
    )
