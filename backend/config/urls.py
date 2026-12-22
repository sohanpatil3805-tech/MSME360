"""Root URL configuration for MSME360 API (/api/v1/)."""

from django.conf import settings
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)

from apps.core.views import custom_404_view, custom_500_view

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("apps.core.urls")),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/businesses/", include("apps.businesses.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
]

if settings.API_DOCS_ENABLED:
    urlpatterns += [
        # OpenAPI schema and interactive API documentation
        path("api/v1/schema/", SpectacularAPIView.as_view(), name="openapi-schema"),
        path(
            "api/v1/docs/",
            SpectacularSwaggerView.as_view(url_name="openapi-schema"),
            name="swagger-ui",
        ),
        path(
            "api/v1/redoc/",
            SpectacularRedocView.as_view(url_name="openapi-schema"),
            name="redoc",
        ),
    ]

handler404 = custom_404_view
handler500 = custom_500_view
