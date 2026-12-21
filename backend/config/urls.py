"""Root URL configuration for MSME360 API."""

from django.contrib import admin
from django.urls import include, path

from apps.core.views import custom_404_view, custom_500_view

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("apps.core.urls")),
    # Planned feature routers mounted under /api/v1/ in subsequent phases:
    # path("api/v1/auth/", include("apps.accounts.urls")),
    # path("api/v1/businesses/", include("apps.businesses.urls")),
    # path("api/v1/notifications/", include("apps.notifications.urls")),
    # path("api/v1/lender/", include("apps.lender.urls")),
]

handler404 = custom_404_view
handler500 = custom_500_view
