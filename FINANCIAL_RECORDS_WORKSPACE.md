# MSME360 — Financial Records Workspace (Phase 13)

This document describes the integrated financial records workspace built on top of the Phase 11 dashboard and Phase 12 synthetic demo scenarios.

---

## 1. Workspace Pages

| Route | Component | Summary Strip | Search & Filters | CRUD |
| --- | --- | --- | --- | --- |
| `/transactions` | `TransactionsPage` | Total records, page credits, debits, net flow | Search (desc/ref/counterparty/category), category, type, direction, reconciliation, date range | Create, View, Edit, Delete (409 guard if linked to payment) |
| `/invoices` | `InvoicesPage` | Total invoiced, paid, outstanding, overdue count | Search (invoice #/counterparty), type, payment status, customer link | Create, View (tax breakdown + payment history), Edit, Record Payment, Delete (409 guard if payments exist) |
| `/customers` | `CounterpartiesPage` | Total customers, receivables exposure, suppliers, payables exposure | Search (name/identifier/email/category) | Create, View (linked invoices), Edit, Delete (409 guard if invoices exist) |
| `/suppliers` | `CounterpartiesPage` | Shared counterparty summary strip | Search (name/identifier/email/category) | Create, View (linked invoices), Edit, Delete (409 guard if invoices exist) |
| `/inventory` | `InventoryPage` | Matching SKUs, low-stock count, page stock value (at cost) | Search (SKU/name), low-stock toggle | Create, View (movement history), Edit, Record Movement, Delete (409 guard if movements exist) |
| `/loans` | `LoansPage` | Total facilities, principal, outstanding, overdue/defaulted count | Search (lender/notes), loan status | Create, View, Edit, Delete |

---

## 2. Backend API Enhancements (No New Models / No Migrations)

All endpoints enforce JWT authentication and business-membership isolation via `BusinessScopedViewMixin` (`MANAGEMENT_ROLES` required for `DELETE` and sensitive updates):

- `GET/POST /api/v1/businesses/{id}/transactions/` — added `?search=`
- `GET/PATCH/DELETE /api/v1/businesses/{id}/transactions/{tx_id}/` — added `DELETE` (returns `409 CONFLICT` if linked to an `InvoicePayment`)
- `GET/POST /api/v1/businesses/{id}/invoices/` — added `?search=`, `?customer=`, `?supplier=`
- `GET/PATCH/DELETE /api/v1/businesses/{id}/invoices/{invoice_id}/` — added `DELETE` (returns `409 CONFLICT` if payments exist)
- `GET/POST /api/v1/businesses/{id}/customers/` — added `?search=`
- `GET/PATCH/DELETE /api/v1/businesses/{id}/customers/{customer_id}/` — added `DELETE` (returns `409 CONFLICT` if linked invoices exist)
- `GET/POST /api/v1/businesses/{id}/suppliers/` — added `?search=`
- `GET/PATCH/DELETE /api/v1/businesses/{id}/suppliers/{supplier_id}/` — added `DELETE` (returns `409 CONFLICT` if linked invoices exist)
- `GET/POST /api/v1/businesses/{id}/inventory/` — added `?search=` and `?low_stock=true`
- `GET/PATCH/DELETE /api/v1/businesses/{id}/inventory/{item_id}/` — **new detail view** (`DELETE` returns `409 CONFLICT` if stock movements exist)
- `GET/POST /api/v1/businesses/{id}/loans/` — added `?search=`, `?loan_status=`, `?loan_type=`
- `GET/PATCH/DELETE /api/v1/businesses/{id}/loans/{loan_id}/` — added `DELETE`

---

## 3. New Reusable Frontend Components

- `frontend/src/components/ui/SearchInput.tsx` — Accessible search input with clear button.
- `frontend/src/components/ui/SummaryStatStrip.tsx` — Responsive 4-column summary KPI strip.

Reuses existing `FinancialTable`, `ConfirmDialog`, `Modal`, `StatusBadge`, `CurrencyDisplay`, `EmptyState`, `ErrorState`, `LoadingSkeleton`, and `PageHeader`.

---

## 4. Testing

```bash
# Backend
cd backend
python manage.py test --settings=config.settings.test
ruff check apps/financial_data/views.py apps/financial_data/urls.py apps/invoices/views.py tests/test_phase13_crud.py

# Frontend
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
```

---

## 5. Known Limitations

- Summary strips compute totals over the **currently loaded page/window** (not full-table server-side aggregates).
- PDF invoice extraction and OCR belong to a later phase (Phase 23).
- Deleting records with linked financial history (`InvoicePayment`, `Invoice`, `InventoryMovement`) is intentionally blocked (`409 CONFLICT`) to preserve accounting integrity.
