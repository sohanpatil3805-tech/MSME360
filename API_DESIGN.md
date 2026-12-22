# MSME360 — API Design & Endpoint Reference

> **Phase 2 deliverable** · Base path: `/api/v1/` · Style: REST over HTTPS with JSON payloads
> OpenAPI 3 schema & interactive docs: `GET /api/v1/schema/`, `GET /api/v1/docs/`, `GET /api/v1/redoc/`

---

## 1. Versioning, Envelopes & Serialization

- **Path versioning**: All endpoints live under `/api/v1/`. Breaking changes require `/api/v2/`.
- **Success envelope**:
  ```json
  {
    "success": true,
    "data": {},
    "meta": {
      "request_id": "req_7a9e3b2c1d4f4f8e",
      "timestamp": "2026-12-21T15:00:00Z"
    }
  }
  ```
- **Paginated envelope**: Adds `meta.pagination` (`count`, `page`, `page_size`, `total_pages`, `next`, `previous`).
- **Error envelope**:
  ```json
  {
    "success": false,
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "One or more fields are invalid.",
      "details": {}
    },
    "meta": {
      "request_id": "req_7a9e3b2c1d4f4f8e",
      "timestamp": "2026-12-21T15:00:00Z"
    }
  }
  ```
- **Decimal precision**: All monetary amounts (`amount`, `total_amount`, `outstanding_amount`, `emi_amount`, etc.) serialize as **exact decimal strings** (e.g., `"125430.75"`), never floats.
- **Tenant & consent isolation**:
  - Every `/businesses/{business_id}/...` endpoint checks active `BusinessMembership` (or active, unexpired, non-revoked `BusinessAccessGrant` with required scope for `LENDER` read access).
  - Unrelated or unauthorized `business_id`s return `404 NOT_FOUND` (preventing business UUID enumeration); insufficient member roles or missing consent scopes return `403 PERMISSION_DENIED` / `403 CONSENT_SCOPE_REQUIRED`.

---

## 2. Authentication (`Authorization: Bearer <access_token>`)

- **Access token lifetime**: `15 minutes` (`JWT_ACCESS_TOKEN_MINUTES`)
- **Refresh token lifetime**: `7 days` (`JWT_REFRESH_TOKEN_DAYS`), rotating (`ROTATE_REFRESH_TOKENS=True`, `BLACKLIST_AFTER_ROTATION=True`)
- **Mobile & Web compatibility**: Standard Bearer header + JSON refresh/logout payloads support both the React SPA and future Android/iOS apps identically.

---

## 3. Implemented Endpoints (Phase 1 + Phase 2)

### 3.1 Health & OpenAPI Documentation
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health/` | Public | Service status, API version, DB engine & connectivity check (`200` / `503`) |
| `GET` | `/api/v1/schema/` | Public | OpenAPI 3 JSON/YAML schema |
| `GET` | `/api/v1/docs/` | Public | Swagger UI |
| `GET` | `/api/v1/redoc/` | Public | ReDoc UI |

### 3.2 Authentication & Profile (`apps.accounts`)
| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register/` | Public | Register `MSME_OWNER` or `LENDER` (`ADMIN` blocked); returns user + JWT pair |
| `POST` | `/api/v1/auth/login/` | Public | Email + password login; returns user + JWT pair |
| `POST` | `/api/v1/auth/token/refresh/` | Public | Rotate refresh token and issue new access + refresh tokens |
| `POST` | `/api/v1/auth/logout/` | Bearer | Blacklist refresh token |
| `GET, PATCH` | `/api/v1/auth/me/` | Bearer | Retrieve or update `first_name`, `last_name`, `phone_number`, `preferred_language` |

**Example — Login (`POST /api/v1/auth/login/`)**
```json
// Request
{
  "email": "asha.kulkarni@example.com",
  "password": "StrongPassword!2026"
}

// Response 200 OK
{
  "success": true,
  "data": {
    "user": {
      "id": "b19d...",
      "email": "asha.kulkarni@example.com",
      "first_name": "Asha",
      "last_name": "Kulkarni",
      "full_name": "Asha Kulkarni",
      "phone_number": "+919800000001",
      "preferred_language": "mr",
      "role": "MSME_OWNER",
      "account_status": "ACTIVE"
    },
    "tokens": {
      "access": "<jwt>",
      "refresh": "<jwt>"
    }
  },
  "meta": { "request_id": "req_...", "timestamp": "2026-12-21T15:00:00Z" }
}
```

### 3.3 Businesses, Memberships & Consent Grants (`apps.businesses`, `apps.memberships`)
| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/businesses/` | Authenticated | List businesses via active membership or valid lender consent grant |
| `POST` | `/api/v1/businesses/` | Non-Lender | Create business (`gstin`, `pan`, `establishment_date` optional) & assign `OWNER` |
| `GET` | `/api/v1/businesses/{id}/` | Member or Grant (`BUSINESS_PROFILE`) | Retrieve business profile (`pan_masked` only, never plaintext PAN) |
| `PATCH` | `/api/v1/businesses/{id}/` | `OWNER` / `MANAGER` | Update mutable profile fields (`business_code` immutable) |
| `GET, POST` | `/api/v1/businesses/{id}/members/` | Member (GET) / `OWNER`,`MANAGER` (POST) | List or add/reactivate members (`MANAGER` can only assign `STAFF`) |
| `PATCH` | `/api/v1/businesses/{id}/members/{member_id}/` | `OWNER` | Change role/status (prevents removing last active `OWNER`) |
| `GET, POST` | `/api/v1/businesses/{id}/access-grants/` | `OWNER`,`MANAGER` (GET) / `OWNER` (POST) | List or create explicit scoped, time-bounded consent grants |
| `POST` | `/api/v1/businesses/{id}/access-grants/{grant_id}/revoke/` | `OWNER` | Immediately revoke consent grant |

### 3.4 Financial Data, Inventory & Loans (`apps.financial_data`)
| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET, POST` | `/api/v1/businesses/{id}/data-sources/` | Member / Grant (`DATA_SOURCES`) | List or register private financial data source metadata (no public HTTP URLs) |
| `GET, PATCH` | `/api/v1/businesses/{id}/data-sources/{source_id}/` | Member / `OWNER`,`MANAGER` (PATCH) | View or update data source status/period |
| `GET, POST` | `/api/v1/businesses/{id}/transactions/` | Member / Grant (`FINANCIAL_TRANSACTIONS`) | List (filterable by type, category, direction, status, date) or record transaction with idempotency |
| `GET, PATCH` | `/api/v1/businesses/{id}/transactions/{tx_id}/` | Member / `OWNER`,`MANAGER` (PATCH) | View or update transaction |
| `GET, POST` | `/api/v1/businesses/{id}/inventory/` | Member / Grant (`INVENTORY`) | List or create inventory SKUs |
| `GET, POST` | `/api/v1/businesses/{id}/inventory/{item_id}/movements/` | Member / Write Member | View movement history or record atomic purchase/sale/adjustment/return |
| `GET, POST` | `/api/v1/businesses/{id}/loans/` | Member / Grant (`LOANS`) | List or create loan/liability records (supports incomplete fields) |
| `GET, PATCH` | `/api/v1/businesses/{id}/loans/{loan_id}/` | Member / `OWNER`,`MANAGER` (PATCH) | View or update loan record |

### 3.5 Customers, Suppliers, Invoices & Payments (`apps.invoices`)
| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET, POST` | `/api/v1/businesses/{id}/customers/` | Member / Grant (`INVOICES`) | List (contact info omitted) or create customer |
| `GET, PATCH` | `/api/v1/businesses/{id}/customers/{customer_id}/` | Member / Write Member | Detail (lender grant receives summary without personal contact info) |
| `GET, POST` | `/api/v1/businesses/{id}/suppliers/` | Member / Grant (`INVOICES`) | List (contact info omitted) or create supplier |
| `GET, PATCH` | `/api/v1/businesses/{id}/suppliers/{supplier_id}/` | Member / Write Member | Detail (lender grant receives summary without personal contact info) |
| `GET, POST` | `/api/v1/businesses/{id}/invoices/` | Member / Grant (`INVOICES`) | List or create customer/supplier invoice (prevents duplicates per business & type) |
| `GET, PATCH` | `/api/v1/businesses/{id}/invoices/{invoice_id}/` | Member / `OWNER`,`MANAGER` (PATCH) | View or update due date/status/notes |
| `GET, POST` | `/api/v1/businesses/{id}/invoices/{invoice_id}/payments/` | Member / Write Member | List payments or apply partial/full payment atomically |

**Example — Partial Invoice Payment (`POST /api/v1/businesses/{id}/invoices/{invoice_id}/payments/`)**
```json
// Request
{
  "payment_date": "2026-11-10",
  "amount": "400.25",
  "payment_reference": "NEFT-01"
}

// Response 201 Created
{
  "success": true,
  "data": {
    "payment": {
      "id": "...",
      "payment_date": "2026-11-10",
      "amount": "400.25",
      "payment_reference": "NEFT-01"
    },
    "invoice": {
      "id": "...",
      "invoice_number": "INV-2026-001",
      "total_amount": "1000.00",
      "amount_paid": "400.25",
      "outstanding_amount": "599.75",
      "payment_status": "PARTIALLY_PAID"
    }
  },
  "meta": { "request_id": "req_...", "timestamp": "2026-12-21T15:00:00Z" }
}
```

### 3.6 Notifications & Preferences (`apps.notifications`)
| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/notifications/` | Bearer | Caller's notifications (filterable by `is_read`, `severity`, `notification_type`, `business_id`) |
| `PATCH` | `/api/v1/notifications/{id}/read/` | Bearer | Mark caller's notification read (`404` for other users' notifications) |
| `GET, PATCH` | `/api/v1/notifications/preferences/` | Bearer | Retrieve or update in-app, email, push, financial alert toggles & `preferred_language` |

### 3.7 Financial Health (`apps.financial_data`)
| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/businesses/{id}/analytics/financial-health/` | Member, or lender with transactions, invoices and loans scopes | Explainable score, see [FINANCIAL_HEALTH_SCORING.md](./FINANCIAL_HEALTH_SCORING.md) |

### 3.8 Credit Passport (`apps.financial_data`)
| Method | Path | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/businesses/{id}/credit-passport/` | Members only | Business profile, totals, evidence and the Phase 18 assessment, see [CREDIT_PASSPORT.md](./CREDIT_PASSPORT.md) |

### 3.9 Cashflow Rescue and Stress Radar (`apps.financial_data`)
| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/businesses/{id}/cashflow-rescue/` | Members only | Checks and recommendations. Also `recommendations/` and `recommendations/{recommendation_id}/` |
| `GET` | `/api/v1/businesses/{id}/stress-radar/` | Members only | Stress score and indicators. Also `indicators/` and `indicators/{key}/` |

Details are in [CASHFLOW_RESCUE_AND_STRESS_RADAR.md](./docs/CASHFLOW_RESCUE_AND_STRESS_RADAR.md).

### 3.10 Digital Twin and Growth Advisor (`apps.financial_data`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/businesses/{id}/digital-twin/baseline/` | Members only | Recorded averages, balances and the baseline forecast |
| `POST` | `/api/v1/businesses/{id}/digital-twin/simulate/` | Members only | Compares a scenario with the baseline. Nothing is saved |
| `GET` | `/api/v1/businesses/{id}/growth-advisor/` | Members only | Growth opportunities and warnings |

Details are in [BUSINESS_DIGITAL_TWIN_AND_GROWTH_ADVISOR.md](./docs/BUSINESS_DIGITAL_TWIN_AND_GROWTH_ADVISOR.md).

---

## 4. Planned Future Endpoints (Phases 3–8)

OCR extraction jobs, reconciliation matching runs, working capital analytics, cash-flow forecasting, and Lender Investigation Dashboard endpoints are documented in [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) and deferred to Phases 3–8.
