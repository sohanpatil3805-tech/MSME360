# MSME360 — Frontend API Integration & Phase 4–5 Backend Gap List

> **Phase 3 deliverable** · Envelope contract: `{ success: true|false, data|error, meta }`

---

## 1. Integrated Phase 1 & Phase 2 Endpoints

| Domain | Endpoints Integrated in Frontend (`src/api/`) | TanStack Query Key Pattern |
| --- | --- | --- |
| Health | `GET /api/v1/health/` | `['system', 'health']` |
| Auth & Profile | `POST /auth/register/`, `POST /auth/login/`, `POST /auth/token/refresh/`, `POST /auth/logout/`, `GET, PATCH /auth/me/` | `AuthProvider` state |
| Businesses & Members | `GET, POST /businesses/`, `GET, PATCH /businesses/{id}/`, `GET, POST /businesses/{id}/members/` | `['businesses', userId, mode]`, `['business', id, 'members']` |
| Transactions | `GET, POST /businesses/{id}/transactions/`, `PATCH /businesses/{id}/transactions/{txId}/` | `['business', id, 'transactions', filters, mode]` |
| Invoices & Payments | `GET, POST /businesses/{id}/invoices/`, `PATCH /businesses/{id}/invoices/{invId}/`, `POST /businesses/{id}/invoices/{invId}/payments/` | `['business', id, 'invoices', filters, mode]` |
| Customers & Suppliers | `GET, POST /businesses/{id}/customers/`, `GET, PATCH /.../customers/{cid}/`, `GET, POST /.../suppliers/`, `GET, PATCH /.../suppliers/{sid}/` | `['business', id, 'customers'|'suppliers', mode]` |
| Inventory | `GET, POST /businesses/{id}/inventory/`, `GET, POST /businesses/{id}/inventory/{itemId}/movements/` | `['business', id, 'inventory', ...]` |
| Loans | `GET, POST /businesses/{id}/loans/`, `PATCH /businesses/{id}/loans/{loanId}/` | `['business', id, 'loans', page, mode]` |
| Data Sources | `GET, POST /businesses/{id}/data-sources/` | `['business', id, 'data-sources', page, mode]` |
| Notifications | `GET /notifications/`, `PATCH /notifications/{id}/read/`, `GET, PATCH /notifications/preferences/` | `['notifications', ...]` |

---

## 2. Centralized API Client, Error Normalization & Cancellation (Phase 6)

- `src/api/endpoints.ts` defines the centralized `/api/v1/` path map (`API_ENDPOINTS`, with `encodeURIComponent` for dynamic IDs) and `NON_REFRESHABLE_ENDPOINTS`.
- `src/api/client.ts` provides safe env resolution (`resolveApiBaseUrl`, `resolveApiTimeoutMs`), bounded `X-Request-ID` correlation headers matching Django's `RequestIdMiddleware`, optional `Idempotency-Key` support, `cleanQueryParams`, canonical envelope validation (`unwrapSuccessEnvelope` → `INVALID_RESPONSE` on malformed 200 payloads), `buildPaginatedResult`, and typed `requestEnvelope` / `requestData` / `requestPaginated` helpers.
- `src/api/types.ts` defines `NormalizedApiError` with retry/auth/cancellation flags (`isCancelled`, `isNetworkError`, `isTimeoutError`, `isAuthError`, `isRetryable`), `getFieldErrors()` for DRF validation details, and the `isNormalizedApiError` type guard.
- `src/api/index.ts` re-exports the centralized client, endpoints, types, and domain API modules while preserving direct module imports.
- `AbortSignal` from TanStack Query (`queryFn: ({ signal }) => ...`) is passed to Axios for automatic cancellation on navigation or business switch.
- On `401`, `apiClient` checks the normalized pathname against `NON_REFRESHABLE_ENDPOINTS`, executes a single shared `POST /auth/token/refresh/` call across concurrent requests, and retries each request once before triggering session expiry logout.
- Interceptor, envelope, cancellation, idempotency, and single-flight refresh behaviors are covered in `frontend/src/test/phase6.test.ts`.

---

## 3. Missing Backend Endpoints Needed for Phases 4 & 5

The following backend capabilities do **not** exist in Phase 2 and are required before removing Phase 3's client-side ledger-page grouping or activating intelligence modules:

### Phase 4 — Financial Ingestion, Aggregates & Core Intelligence
1. **Multipart File Upload & Ingestion Job**: `POST /api/v1/businesses/{id}/data-sources/upload/` (`multipart/form-data`, S3/object storage, CSV/XLSX parser, async job status polling).
2. **Server-Side Dashboard & Cash-Flow Summary**: done. The dashboard uses the Phase 16 `/cashflow/` endpoints, query key `['business', id, 'transactions', 'totals', period]`. The 100-row limit no longer affects totals.
3. **Bank Opening Balance & Cash Balance Series**: `GET /api/v1/businesses/{id}/analytics/cash-balance-trend/` (verifiable opening balance + daily/monthly closing balance series without assuming `0`).
4. **Receivables Ageing & Customer Exposure Aggregate**: done in Phase 16 as `/receivables/summary/` and `/payables/summary/`, query key `['business', id, 'invoices', 'totals']`.
5. **Financial Health Assessment**: done in Phase 18 as `GET /api/v1/businesses/{id}/analytics/financial-health/`, query key `['business', id, 'financial-health']`.
6. **Working Capital Estimation**: `GET /api/v1/businesses/{id}/working-capital/latest/` (DSO, DPO, DIO, CCC, trapped capital, working capital requirement).
7. **Cash Flow Forecasting**: `POST, GET /api/v1/businesses/{id}/cash-flow/forecasts/` (historical + 30/60/90/180-day forecast + uncertainty range for `ForecastScenarioChart`).

### Phase 5 — Operational Risk, Stress & OCR/Reconciliation
8. **Invoice OCR & Reconciliation**: `POST /businesses/{id}/invoices/{invId}/extract/` and `/reconciliation/runs/`.
9. **Business Stress Radar**: done in Phase 20 as `GET /api/v1/businesses/{id}/stress-radar/`, query key `['business', id, 'stress-radar']`. Acknowledging alerts is not built.
10. **Customer & Supplier Risk + Inventory Intelligence**: `GET /api/v1/businesses/{id}/counterparty-risk/` and `/inventory/insights/`.
11. **Automated Alert Generation**: Backend triggers generating `OVERDUE_INVOICE`, `CASHFLOW_RISK`, and `CREDIT_READINESS` notifications on real data events.

The credit passport was added in Phase 19 as `GET /api/v1/businesses/{id}/credit-passport/`, query key `['business', id, 'credit-passport']`.

Cashflow Rescue was added in Phase 20 as `GET /api/v1/businesses/{id}/cashflow-rescue/`, query key `['business', id, 'cashflow-rescue']`.

The Digital Twin and Growth Advisor were added in Phase 21 as `GET .../digital-twin/baseline/` (query key `['business', id, 'digital-twin', horizon]`), `POST .../digital-twin/simulate/` (a mutation without cache changes, because nothing is saved) and `GET .../growth-advisor/` (query key `['business', id, 'growth-advisor']`).

There is no lender endpoint and no lender page.
