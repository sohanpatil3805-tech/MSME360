"""Customer, supplier, invoice, and payment URL routes."""

from django.urls import path

from apps.invoices.views import (
    CustomerDetailView,
    CustomerListCreateView,
    InvoiceDetailView,
    InvoiceListCreateView,
    InvoicePaymentListCreateView,
    SupplierDetailView,
    SupplierListCreateView,
)

app_name = "invoices"

urlpatterns = [
    path("customers/", CustomerListCreateView.as_view(), name="customer-list-create"),
    path("customers/<uuid:customer_id>/", CustomerDetailView.as_view(), name="customer-detail"),
    path("suppliers/", SupplierListCreateView.as_view(), name="supplier-list-create"),
    path("suppliers/<uuid:supplier_id>/", SupplierDetailView.as_view(), name="supplier-detail"),
    path("invoices/", InvoiceListCreateView.as_view(), name="invoice-list-create"),
    path("invoices/<uuid:invoice_id>/", InvoiceDetailView.as_view(), name="invoice-detail"),
    path(
        "invoices/<uuid:invoice_id>/payments/",
        InvoicePaymentListCreateView.as_view(),
        name="invoice-payment-list-create",
    ),
]
