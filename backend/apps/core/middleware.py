"""Middleware attaching a correlation ID to every request and response."""

import uuid

REQUEST_ID_HEADER = "HTTP_X_REQUEST_ID"
RESPONSE_HEADER = "X-Request-ID"


class RequestIdMiddleware:
    """Propagates client-supplied X-Request-ID (bounded) or generates a new ID."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        incoming = request.META.get(REQUEST_ID_HEADER, "").strip()
        # Restrict length & characters to prevent log injection.
        if incoming and len(incoming) <= 64 and incoming.replace("-", "").replace("_", "").isalnum():
            request_id = incoming
        else:
            request_id = f"req_{uuid.uuid4().hex[:16]}"

        request.request_id = request_id
        response = self.get_response(request)
        response[RESPONSE_HEADER] = request_id
        return response
