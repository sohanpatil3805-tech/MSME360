"""Business-scoped financial data, inventory, and loan URL routes."""

from django.urls import path

from apps.financial_data.analytics_views import (
    AnalyticsCustomersView,
    AnalyticsExpensesView,
    AnalyticsOverviewView,
    AnalyticsRevenueView,
    AnalyticsSuppliersView,
    CashflowForecastView,
    ForecastAccuracyView,
    RevenueForecastView,
)
from apps.financial_data.cashflow_views import (
    CashflowCategoriesView,
    CashflowIndicatorsView,
    CashflowSummaryView,
    CashflowTrendsView,
    PayablesAgeingView,
    PayablesSummaryView,
    ReceivablesAgeingView,
    ReceivablesSummaryView,
    WorkingCapitalSummaryView,
)
from apps.financial_data.health_views import FinancialHealthView
from apps.financial_data.import_views import (
    ImportConfirmView,
    ImportDetailView,
    ImportHistoryListView,
    ImportMappingView,
    ImportPreviewView,
    ImportUploadView,
    ImportValidateView,
)
from apps.financial_data.passport_views import CreditPassportView
from apps.financial_data.quality_views import (
    QualityAnalyseView,
    QualityFindingDetailView,
    QualityFindingListView,
    QualitySummaryView,
    ReconciliationFindingListView,
    ReconciliationRunView,
    ReconciliationSummaryView,
)
from apps.financial_data.stress_views import (
    BusinessStressView,
    CashflowRescueView,
    RescueRecommendationDetailView,
    RescueRecommendationListView,
    StressIndicatorDetailView,
    StressIndicatorListView,
)
from apps.financial_data.twin_views import (
    DigitalTwinBaselineView,
    DigitalTwinSimulateView,
    GrowthAdvisorView,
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
    path("cashflow/summary/", CashflowSummaryView.as_view(), name="cashflow-summary"),
    path("cashflow/trends/", CashflowTrendsView.as_view(), name="cashflow-trends"),
    path("cashflow/categories/", CashflowCategoriesView.as_view(), name="cashflow-categories"),
    path("cashflow/indicators/", CashflowIndicatorsView.as_view(), name="cashflow-indicators"),
    path("working-capital/summary/", WorkingCapitalSummaryView.as_view(), name="working-capital-summary"),
    path("receivables/summary/", ReceivablesSummaryView.as_view(), name="receivables-summary"),
    path("receivables/ageing/", ReceivablesAgeingView.as_view(), name="receivables-ageing"),
    path("payables/summary/", PayablesSummaryView.as_view(), name="payables-summary"),
    path("payables/ageing/", PayablesAgeingView.as_view(), name="payables-ageing"),
    path("analytics/overview/", AnalyticsOverviewView.as_view(), name="analytics-overview"),
    path("analytics/revenue/", AnalyticsRevenueView.as_view(), name="analytics-revenue"),
    path("analytics/expenses/", AnalyticsExpensesView.as_view(), name="analytics-expenses"),
    path("analytics/customers/", AnalyticsCustomersView.as_view(), name="analytics-customers"),
    path("analytics/suppliers/", AnalyticsSuppliersView.as_view(), name="analytics-suppliers"),
    path("analytics/forecast/revenue/", RevenueForecastView.as_view(), name="analytics-forecast-revenue"),
    path("analytics/forecast/cashflow/", CashflowForecastView.as_view(), name="analytics-forecast-cashflow"),
    path("analytics/forecast/accuracy/", ForecastAccuracyView.as_view(), name="analytics-forecast-accuracy"),
    path(
        "analytics/financial-health/",
        FinancialHealthView.as_view(),
        name="analytics-financial-health",
    ),
    path("credit-passport/", CreditPassportView.as_view(), name="credit-passport"),
    path("cashflow-rescue/", CashflowRescueView.as_view(), name="cashflow-rescue"),
    path(
        "cashflow-rescue/recommendations/",
        RescueRecommendationListView.as_view(),
        name="rescue-recommendation-list",
    ),
    path(
        "cashflow-rescue/recommendations/<str:recommendation_id>/",
        RescueRecommendationDetailView.as_view(),
        name="rescue-recommendation-detail",
    ),
    path("stress-radar/", BusinessStressView.as_view(), name="stress-radar"),
    path(
        "stress-radar/indicators/",
        StressIndicatorListView.as_view(),
        name="stress-indicator-list",
    ),
    path(
        "stress-radar/indicators/<str:indicator_key>/",
        StressIndicatorDetailView.as_view(),
        name="stress-indicator-detail",
    ),
    path(
        "digital-twin/baseline/",
        DigitalTwinBaselineView.as_view(),
        name="digital-twin-baseline",
    ),
    path(
        "digital-twin/simulate/",
        DigitalTwinSimulateView.as_view(),
        name="digital-twin-simulate",
    ),
    path("growth-advisor/", GrowthAdvisorView.as_view(), name="growth-advisor"),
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
