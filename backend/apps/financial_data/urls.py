"""Business-scoped financial data, inventory, and loan URL routes."""

from django.urls import path

from apps.financial_data.views import (
    DataSourceDetailView,
    DataSourceListCreateView,
    InventoryItemDetailView,
    InventoryItemListCreateView,
    InventoryMovementListCreateView,
    LoanLiabilityDetailView,
    LoanLiabilityListCreateView,
    TransactionDetailView,
    TransactionListCreateView,
)

app_name = "financial_data"

urlpatterns = [
    path("data-sources/", DataSourceListCreateView.as_view(), name="data-source-list-create"),
    path("data-sources/<uuid:source_id>/", DataSourceDetailView.as_view(), name="data-source-detail"),
    path("transactions/", TransactionListCreateView.as_view(), name="transaction-list-create"),
    path("transactions/<uuid:tx_id>/", TransactionDetailView.as_view(), name="transaction-detail"),
    path("inventory/", InventoryItemListCreateView.as_view(), name="inventory-list-create"),
    path("inventory/<uuid:item_id>/", InventoryItemDetailView.as_view(), name="inventory-detail"),
    path(
        "inventory/<uuid:item_id>/movements/",
        InventoryMovementListCreateView.as_view(),
        name="inventory-movement-list-create",
    ),
    path("loans/", LoanLiabilityListCreateView.as_view(), name="loan-list-create"),
    path("loans/<uuid:loan_id>/", LoanLiabilityDetailView.as_view(), name="loan-detail"),
]
