"""Business-scoped financial data, inventory, and loan URL routes."""

from django.urls import path

from apps.financial_data.import_views import (
    ImportConfirmView,
    ImportDetailView,
    ImportHistoryListView,
    ImportMappingView,
    ImportPreviewView,
    ImportUploadView,
    ImportValidateView,
)
from apps.financial_data.quality_views import (
    QualityAnalyseView,
    QualityFindingDetailView,
    QualityFindingListView,
    QualitySummaryView,
    ReconciliationFindingListView,
    ReconciliationRunView,
    ReconciliationSummaryView,
)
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
    path(
        "data-sources/<uuid:source_id>/", DataSourceDetailView.as_view(), name="data-source-detail"
    ),
    path("imports/", ImportHistoryListView.as_view(), name="import-history-list"),
    path("imports/upload/", ImportUploadView.as_view(), name="import-upload"),
    path("imports/<uuid:import_id>/", ImportDetailView.as_view(), name="import-detail"),
    path("imports/<uuid:import_id>/mapping/", ImportMappingView.as_view(), name="import-mapping"),
    path(
        "imports/<uuid:import_id>/validate/", ImportValidateView.as_view(), name="import-validate"
    ),
    path("imports/<uuid:import_id>/preview/", ImportPreviewView.as_view(), name="import-preview"),
    path("imports/<uuid:import_id>/confirm/", ImportConfirmView.as_view(), name="import-confirm"),
    path("quality/summary/", QualitySummaryView.as_view(), name="quality-summary"),
    path("quality/analyse/", QualityAnalyseView.as_view(), name="quality-analyse"),
    path("quality/findings/", QualityFindingListView.as_view(), name="quality-findings"),
    path(
        "quality/findings/<str:finding_id>/",
        QualityFindingDetailView.as_view(),
        name="quality-finding-detail",
    ),
    path("reconciliation/summary/", ReconciliationSummaryView.as_view(), name="reconciliation-summary"),
    path("reconciliation/findings/", ReconciliationFindingListView.as_view(), name="reconciliation-findings"),
    path("reconciliation/run/", ReconciliationRunView.as_view(), name="reconciliation-run"),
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
