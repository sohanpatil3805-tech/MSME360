"""Business routes mounted at /api/v1/businesses/."""

from django.urls import include, path

from apps.businesses.views import BusinessDetailView, BusinessListCreateView

app_name = "businesses"

urlpatterns = [
    path("", BusinessListCreateView.as_view(), name="business-list-create"),
    path("<uuid:business_id>/", BusinessDetailView.as_view(), name="business-detail"),
    path("<uuid:business_id>/", include("apps.memberships.urls")),
    path("<uuid:business_id>/", include("apps.financial_data.urls")),
    path("<uuid:business_id>/", include("apps.invoices.urls")),
]
