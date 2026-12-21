"""Custom DRF exception classes and centralized exception envelope handler."""

import logging
from typing import Any

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.http import Http404
from rest_framework import status as http_status
from rest_framework.exceptions import APIException, AuthenticationFailed, NotAuthenticated
from rest_framework.exceptions import PermissionDenied as DrfPermissionDenied
from rest_framework.exceptions import Throttled, ValidationError
from rest_framework.views import exception_handler as drf_exception_handler

from apps.core.responses import error_response

logger = logging.getLogger(__name__)


class DomainAPIError(APIException):
    """Base exception for explicit business/domain error codes."""

    status_code = http_status.HTTP_400_BAD_REQUEST
    default_code = "DOMAIN_ERROR"
    default_detail = "The request could not be completed."

    def __init__(
        self,
        message: str | None = None,
        code: str | None = None,
        status_code: int | None = None,
        details: Any = None,
    ) -> None:
        self.error_code = code or self.default_code
        self.error_message = message or str(self.default_detail)
        self.error_details = details
        if status_code is not None:
            self.status_code = status_code
        super().__init__(detail=self.error_message, code=self.error_code)


def _map_status_to_code(exc: Exception, status_code: int) -> str:
    if isinstance(exc, ValidationError):
        return "VALIDATION_ERROR"
    if isinstance(exc, (NotAuthenticated, AuthenticationFailed)):
        return "AUTHENTICATION_REQUIRED"
    if isinstance(exc, (DrfPermissionDenied, DjangoPermissionDenied)):
        return "PERMISSION_DENIED"
    if isinstance(exc, Http404) or status_code == http_status.HTTP_404_NOT_FOUND:
        return "NOT_FOUND"
    if isinstance(exc, Throttled):
        return "RATE_LIMITED"
    if status_code == http_status.HTTP_409_CONFLICT:
        return "CONFLICT"
    if status_code == http_status.HTTP_413_REQUEST_ENTITY_TOO_LARGE:
        return "PAYLOAD_TOO_LARGE"
    if status_code == http_status.HTTP_415_UNSUPPORTED_MEDIA_TYPE:
        return "UNSUPPORTED_MEDIA_TYPE"
    if status_code == http_status.HTTP_503_SERVICE_UNAVAILABLE:
        return "SERVICE_UNAVAILABLE"
    return "API_ERROR"


def api_exception_handler(exc: Exception, context: dict[str, Any]):
    """Convert DRF and unexpected exceptions into the canonical error envelope."""
    request = context.get("request")

    if isinstance(exc, DomainAPIError):
        return error_response(
            request,
            code=exc.error_code,
            message=exc.error_message,
            status_code=exc.status_code,
            details=exc.error_details,
        )

    response = drf_exception_handler(exc, context)
    if response is None:
        logger.exception("Unhandled API exception", exc_info=exc)
        return error_response(
            request,
            code="INTERNAL_ERROR",
            message="An unexpected server error occurred.",
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    code = _map_status_to_code(exc, response.status_code)
    details = None
    if isinstance(exc, ValidationError):
        message = "One or more fields are invalid."
        details = response.data
    elif isinstance(response.data, dict) and "detail" in response.data:
        message = str(response.data["detail"])
    else:
        message = "Request could not be processed."
        details = response.data

    return error_response(
        request,
        code=code,
        message=message,
        status_code=response.status_code,
        details=details,
    )
