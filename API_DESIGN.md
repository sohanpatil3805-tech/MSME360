# MSME360 — API Design & Communication Strategy

> **Phase 1 deliverable** · Base path: `/api/v1/` · Style: REST over HTTPS with JSON payloads
> Designed to serve the responsive React web app **and** future Android/iOS apps with zero backend rewrites.

---

## 1. Versioning Strategy

- **URL path versioning**: All public endpoints sit under `/api/v1/...`.
- **Additive changes within `v1`**: New optional fields, new endpoints, and new enum values (documented as non-breaking) stay inside `v1`.
- **Breaking changes**: Require `/api/v2/...` with a documented deprecation window (minimum 90 days for external/mobile clients) using `Deprecation` and `Sunset` HTTP response headers.
- **OpenAPI contract**: Schema generation via `drf-spectacular` (added in Phase 2 when domain endpoints expand) will serve as the single contract for frontend TypeScript codegen and future mobile SDKs.

---

## 2. Standard Response & Error Envelopes

### 2.1 Success envelope (single object)
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "msme360-backend",
    "api_version": "v1"
  },
  "meta": {
    "request_id": "req_7a9e3b2c1d4f4f8e",
    "timestamp": "2026-12-21T14:50:00Z"
  }
}
```

### 2.2 Success envelope (paginated list)
```json
{
  "success": true,
  "data": [],
  "meta": {
    "request_id": "req_...",
    "timestamp": "2026-12-21T14:50:00Z",
    "pagination": {
      "count": 142,
      "page": 1,
      "page_size": 25,
      "total_pages": 6,
      "next": "/api/v1/businesses/{id}/invoices/?page=2&page_size=25",
      "previous": null
    }
  }
}
```
> High-velocity feeds (`bank_transactions`, `notifications`, `audit_logs`) will support **cursor pagination** for stable mobile infinite scrolling.

### 2.3 Standard error envelope
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "One or more fields are invalid.",
    "details": {
      "total_amount": ["Must be greater than or equal to 0.00."]
    }
  },
  "meta": {
    "request_id": "req_...",
    "timestamp": "2026-12-21T14:50:00Z"
  }
}
```

### 2.4 Canonical error codes
| HTTP Status | `error.code` | Meaning |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Invalid request body, query params, or decimal/date format |
| `400` | `INSUFFICIENT_DATA` | Requested assessment/simulation lacks minimum verified records |
| `401` | `AUTHENTICATION_REQUIRED` | Missing, expired, or invalid credentials |
| `403` | `PERMISSION_DENIED` | Role lacks capability for the endpoint |
| `403` | `CONSENT_SCOPE_REQUIRED` | Lender grant lacks required scope or has expired/been revoked |
| `404` | `NOT_FOUND` | Resource missing or outside caller's tenant boundary (avoids ID leakage) |
| `409` | `CONFLICT` | Duplicate upload checksum, duplicate invoice number, or stale state transition |
| `413` | `PAYLOAD_TOO_LARGE` | Uploaded file exceeds configured limit |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | Disallowed file MIME/extension |
| `429` | `RATE_LIMITED` | Too many requests (auth, upload, OCR triggers) |
| `500` | `INTERNAL_ERROR` | Unexpected error (no stack trace leaked to client) |
| `503` | `SERVICE_UNAVAILABLE` | Database or upstream dependency unavailable (e.g., degraded readiness) |

---

## 3. Data Serialization Conventions

- **Money**: **Always JSON strings** with exact scale — e.g., `"125430.50"`, never JavaScript floats (`125430.5`). Pair with `currency: "INR"` where ambiguous.
- **Ratios / percentages**: Decimal strings (`"0.4250"` or `"18.50"`) with unambiguous field suffix (`_ratio`, `_pct`, `_days`).
- **Dates & timestamps**: ISO-8601 UTC (`"2026-12-21T14:50:00Z"`) for timestamps; `"YYYY-MM-DD"` for calendar/invoice/accounting dates.
- **IDs**: UUIDv4 strings.
- **Idempotency**: State-changing ingestion/trigger endpoints (`uploads`, `reconciliation/runs`, `credit-passports/generate`) accept an optional `Idempotency-Key` header to survive mobile/flaky network retries.
- **Async jobs**: Long-running tasks return `202 Accepted` with `{ "job_id": "...", "status": "PENDING", "poll_url": "..." }`.

---

## 4. Authentication & Headers

| Header | Purpose |
| --- | --- |
| `Authorization: Bearer <access_token>` | Primary auth header for web in-memory token and future mobile apps |
| `Accept-Language: en \| mr \| hi` | Fallback locale when unauthenticated; authenticated user's DB `preferred_language` takes precedence unless explicitly overridden |
| `X-Request-ID` | Client-supplied or server-generated correlation ID echoed on every response |
| `Idempotency-Key` | Optional dedupe token for retried mutations |

Web refresh tokens are issued in an `HttpOnly; Secure; SameSite=Lax` cookie scoped to `/api/v1/auth/refresh/`, while mobile clients use the refresh payload securely inside OS Keystore/Keychain (controlled via `X-Client-Platform: web | android | ios`).

---

## 5. Phase 1 Implemented Endpoint

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health/` | Public (`AllowAny`) | Reports API service status, version, environment label, timestamp, and PostgreSQL/database connectivity status. Returns `200` when healthy, `503` when DB check fails. |

Example `200 OK` response:
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "msme360-backend",
    "api_version": "v1",
    "environment": "development",
    "database": {
      "status": "ok",
      "engine": "postgresql"
    },
    "supported_languages": ["en", "mr", "hi"]
  },
  "meta": {
    "request_id": "req_...",
    "timestamp": "2026-12-21T14:50:00Z"
  }
}
```
*(No database hostnames, credentials, secret keys, or stack traces are exposed in `/health/`.)*

---

## 6. Planned Endpoint Map (`/api/v1/`)

All routes below are **planned** (not implemented in Phase 1).

### 6.1 Auth & User Preferences (`apps.accounts`) — Phase 2
- `POST /api/v1/auth/register/` — Register MSME Owner (Lender/Admin accounts provisioned or verified separately)
- `POST /api/v1/auth/login/` — Obtain access token + refresh cookie/token
- `POST /api/v1/auth/refresh/` — Rotate refresh token
- `POST /api/v1/auth/logout/` — Revoke current refresh session
- `GET /api/v1/auth/me/` — Current user profile, role, active business/lender memberships, `preferred_language`
- `PATCH /api/v1/users/me/preferences/` — Update `preferred_language` (`en`/`mr`/`hi`), timezone, display preferences

### 6.2 Businesses & Consent (`apps.businesses`) — Phase 2
- `GET, POST /api/v1/businesses/` — List caller's businesses / create business profile
- `GET, PATCH /api/v1/businesses/{business_id}/` — Business profile details
- `GET, POST /api/v1/businesses/{business_id}/members/` — Team membership management (Owner)
- `GET, POST /api/v1/businesses/{business_id}/access-grants/` — List / grant lender access with scopes & expiry (Owner)
- `POST /api/v1/businesses/{business_id}/access-grants/{grant_id}/revoke/` — Immediate revocation (Owner)

### 6.3 Financial Data Uploads & Ledger (`apps.financials`) — Phase 2
- `POST /api/v1/businesses/{business_id}/uploads/` — Upload statement/invoice batch (`multipart/form-data`)
- `GET /api/v1/businesses/{business_id}/uploads/` — Upload history & validation statuses
- `GET /api/v1/businesses/{business_id}/bank-accounts/` — Bank account metadata
- `GET /api/v1/businesses/{business_id}/transactions/` — Filterable ledger (cursor paginated)
- `GET, POST /api/v1/businesses/{business_id}/statements/` — Period financial statements

### 6.4 Invoices, OCR & Counterparties (`apps.invoices`) — Phase 3
- `GET, POST /api/v1/businesses/{business_id}/counterparties/`
- `GET, POST /api/v1/businesses/{business_id}/invoices/`
- `GET, PATCH /api/v1/businesses/{business_id}/invoices/{invoice_id}/`
- `POST /api/v1/businesses/{business_id}/invoices/{invoice_id}/extract/` — Trigger OCR (`202 Accepted`)
- `POST /api/v1/businesses/{business_id}/invoices/{invoice_id}/verify/` — Human review sign-off

### 6.5 Reconciliation (`apps.reconciliation`) — Phase 3
- `POST /api/v1/businesses/{business_id}/reconciliation/runs/` — Start run (`202 Accepted`)
- `GET /api/v1/businesses/{business_id}/reconciliation/runs/{run_id}/`
- `GET /api/v1/businesses/{business_id}/reconciliation/matches/`
- `POST /api/v1/businesses/{business_id}/reconciliation/matches/{match_id}/review/` — Confirm/reject match
- `GET /api/v1/businesses/{business_id}/reconciliation/discrepancies/`

### 6.6 Financial Analytics, Working Capital, Stress & Inventory (`apps.analytics`) — Phase 4–5
- `POST /api/v1/businesses/{business_id}/health-assessments/compute/`
- `GET /api/v1/businesses/{business_id}/health-assessments/` (history) & `/latest/`
- `GET /api/v1/businesses/{business_id}/working-capital/latest/` & `/history/`
- `GET /api/v1/businesses/{business_id}/cash-flow/analytics/`
- `POST, GET /api/v1/businesses/{business_id}/cash-flow/forecasts/` (`horizon_days=30|60|90|180`)
- `GET /api/v1/businesses/{business_id}/counterparty-risk/`
- `GET /api/v1/businesses/{business_id}/inventory/insights/`
- `GET /api/v1/businesses/{business_id}/stress-radar/signals/`
- `POST /api/v1/businesses/{business_id}/stress-radar/signals/{id}/acknowledge/`

### 6.7 Explainable Credit Passport, Risk, Roadmap & Advisor (`apps.credit`) — Phase 5–6
- `POST /api/v1/businesses/{business_id}/credit-passports/generate/`
- `GET /api/v1/businesses/{business_id}/credit-passports/` (history) & `/latest/` (includes `factors` + `evidence_refs`)
- `GET /api/v1/businesses/{business_id}/risk-indicators/`
- `GET, PATCH /api/v1/businesses/{business_id}/roadmap/`
- `GET /api/v1/businesses/{business_id}/growth-advisories/`

### 6.8 Digital Twin, What-if Simulator & Rescue (`apps.simulations`) — Phase 6
- `POST, GET /api/v1/businesses/{business_id}/digital-twin/snapshots/`
- `POST, GET /api/v1/businesses/{business_id}/simulations/`
- `GET /api/v1/businesses/{business_id}/simulations/{sim_id}/`
- `POST, GET /api/v1/businesses/{business_id}/rescue-plans/`

### 6.9 Lender Investigation (`apps.lender`) — Phase 7 *(Role: `LENDER`)*
- `GET /api/v1/lender/cases/` — Only consented businesses linked to caller's `lender_org_id`
- `GET /api/v1/lender/cases/{case_id}/dossier/` — Aggregated authorized view (health, passport, factors, reconciliation summary)
- `GET, POST /api/v1/lender/cases/{case_id}/notes/` — Internal lender notes (never exposed to MSME Owner)
- `GET, POST /api/v1/lender/cases/{case_id}/evidence-requests/`
- `POST /api/v1/lender/cases/{case_id}/decision/`

### 6.10 Notifications (`apps.notifications`) — Phase 2+
- `GET /api/v1/notifications/` (cursor paginated, unread filter)
- `GET /api/v1/notifications/unread-count/`
- `POST /api/v1/notifications/{id}/read/` & `/read-all/`
- `GET, PUT /api/v1/notifications/preferences/`

### 6.11 Platform Administration (`apps.core` / `apps.accounts`) — Phase 2+ *(Role: `ADMIN`)*
- `GET /api/v1/admin/users/` & `PATCH /api/v1/admin/users/{id}/status/`
- `GET /api/v1/admin/audit-logs/` (cursor paginated, filter by business/actor/action/date)
- `GET /api/v1/admin/system/metrics/` (platform activity aggregates, no raw financial payload leak)
- `GET, PATCH /api/v1/admin/config/` (feature flags, thresholds, maintenance banners)

---

## 7. Security & Testing Requirements for Every New Endpoint

1. Explicit `permission_classes` (deny-by-default via `IsAuthenticated` in `REST_FRAMEWORK.DEFAULT_PERMISSION_CLASSES`; `/health/` explicitly overrides with `AllowAny`).
2. Tenant/consent isolation test asserting Business A cannot read/mutate Business B (`404` or `403`).
3. Role boundary test asserting `MSME_OWNER` cannot call `/lender/*` or `/admin/*`, and `LENDER` cannot mutate MSME ledger data or access revoked grants.
4. Decimal serialization test confirming money values serialize as strings without floating-point drift.
5. Rate limiting (`DRF ScopedRateThrottle`) on auth, file uploads, OCR extraction, and simulation triggers.
