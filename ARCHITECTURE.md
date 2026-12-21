# MSME360 — System Architecture

> **Phase 1 deliverable** · Status: Architecture & Foundation
> Architectural style: **Modular Monolith** (Django + DRF backend, React + Vite + TypeScript frontend, PostgreSQL primary database)

---

## 1. Architectural Goals & Principles

MSME360 is a financial intelligence, working-capital diagnostics, risk assessment, and lender-investigation platform for Micro, Small, and Medium Enterprises (MSMEs). It is **not** a chatbot or a static loan-eligibility calculator.

### Non-negotiable engineering principles

1. **Backend-only financial computation**: No financial formulas, ratios, risk scores, cash-flow projections, or eligibility calculations live in the React frontend. The frontend strictly renders backend-computed results and handles locale-aware display formatting.
2. **Strict layer separation**:
   - **API layer (`backend/apps/*/views.py`, `serializers.py`)**: Authentication, authorization, input validation, pagination, response serialization, and audit triggers.
   - **Application service layer (`backend/apps/*/services.py`)**: Orchestrates database reads/writes, domain engine calls, transactions, historical snapshot persistence, and notification events.
   - **Financial calculation engine (`backend/domain/`)**: Pure Python functions/dataclasses using `decimal.Decimal` exclusively. Zero imports from Django REST Framework, HTTP request objects, or UI code.
   - **AI/ML & OCR intelligence layer (`backend/intelligence/`)**: Pluggable adapter contracts for OCR extraction, anomaly detection, forecasting, and explainability. Keeps model versioning, confidence scores, and fallback behavior isolated from deterministic accounting calculations.
3. **Monetary precision**: Every monetary value uses `DECIMAL` / `NUMERIC(18, 2)` in PostgreSQL (and `NUMERIC(18, 4)` for unit prices/rates where fractional precision matters) and Python `decimal.Decimal` with explicit quantization (`ROUND_HALF_UP`). Floating-point types (`float`) are prohibited for currency.
4. **Historical immutability & auditability**: Assessments, credit passports, forecasts, and simulation runs are stored as **versioned snapshots**, never silently overwritten. Every state-changing action records timestamps (`created_at`, `updated_at`), actor identity, and structured entries in an append-only `AuditLog`.
5. **Strict multi-tenant data isolation**: Every business-scoped record carries a `business_id` foreign key and is filtered server-side by tenant membership or explicit, time-bounded, revocable lender consent (`LenderAccessGrant`).
6. **Modular monolith first**: No premature microservices, distributed transactions, or service meshes. Domain boundaries are enforced via Django app layout and import rules so a future module (e.g., OCR worker or ML inference service) can be extracted only if operational scale demands it.
7. **API-first, mobile-ready**: Every capability is exposed through versioned REST APIs (`/api/v1/`) with standard JSON envelopes, cursor/page pagination, and JWT-ready authentication (plus web cookie support options) so future Android/iOS clients reuse the exact same backend without rework.
8. **No fake intelligence**: Modules without real ingested data or trained models return explicit empty/insufficient-data states rather than synthetic scores or hardcoded metrics.

---

## 2. High-Level System Context

```mermaid
flowchart TB
    subgraph Clients["Client Layer (Website-First, Mobile-Ready)"]
        WEB["React + Vite + TS Web App<br/>(Desktop / Tablet / Mobile Browser)"]
        MOB["Future Android / iOS App<br/>(Planned — reuses /api/v1/)"]
    end

    subgraph Backend["MSME360 Backend (Django Modular Monolith)"]
        API["REST API Gateway Layer<br/>DRF + /api/v1/ + OpenAPI Schema"]
        AUTH["Auth & RBAC Middleware<br/>Owner / Lender / Admin + Tenant Isolation"]
        SVC["App Service Layer<br/>apps/*/services.py"]
        DOM["Pure Financial Calculation Layer<br/>backend/domain/ (Decimal-only)"]
        INT["AI/ML & OCR Adapter Layer<br/>backend/intelligence/ (Versioned Contracts)"]
        EVT["Domain Event / Notification Dispatcher<br/>(Sync now -> Celery/Redis async later)"]
    end

    subgraph Data["Data & External Services"]
        PG["PostgreSQL 16<br/>Relational Store + JSONB Evidence + Audit"]
        OBJ["Object Storage (Planned)<br/>S3-compatible encrypted documents"]
        OCR["OCR / Document AI Provider (Planned)<br/>Pluggable behind intelligence.contracts"]
        MAIL["Email / Push Providers (Planned)<br/>SMTP/SES + FCM/APNs"]
    end

    WEB -->|"HTTPS / JSON / REST"| API
    MOB -.->|"HTTPS / JSON / REST (Future)"| API
    API --> AUTH --> SVC
    SVC --> DOM
    SVC --> INT
    SVC --> EVT
    SVC --> PG
    INT -.-> OBJ
    INT -.-> OCR
    EVT -.-> MAIL
```

---

## 3. Repository & Module Structure

### Top-level structure

```text
MSME360/
├── ARCHITECTURE.md            # System architecture & boundaries
├── DATABASE_DESIGN.md         # Entity relationships, constraints, indexing
├── API_DESIGN.md              # Versioning, envelopes, RBAC, error contracts
├── DEVELOPMENT_ROADMAP.md     # Phased delivery plan, dependencies, risks
├── docker-compose.yml         # Local PostgreSQL 16 database service
├── .env.example               # Top-level env overview
├── backend/                   # Django + DRF modular monolith
└── frontend/                  # React + Vite + TypeScript SPA
```

### 3.1 Backend Django Modular Monolith (`backend/`)

```text
backend/
├── config/
│   ├── settings/
│   │   ├── base.py            # Shared settings, installed apps, DRF, i18n, env parsing
│   │   ├── development.py     # Local DX, CORS for Vite, console email, optional SQLite fallback for smoke checks
│   │   ├── test.py            # Deterministic fast test configuration
│   │   └── production.py      # Strict TLS/security headers, mandatory PostgreSQL & SECRET_KEY
│   ├── urls.py                # /api/v1/ mounting, /admin/ (restricted)
│   ├── asgi.py
│   └── wsgi.py
├── apps/
│   ├── core/                  # [ACTIVE - Phase 1] Base UUID/timestamp models, AuditLog, RBAC permissions, exceptions, pagination, health API
│   ├── accounts/              # [ACTIVE - Phase 1] Custom User (UUID PK, role, preferred_language), UserPreference, auth lifecycle
│   ├── businesses/            # [PLANNED - Phase 2] Business profile, BusinessMembership, LenderAccessGrant (consent)
│   ├── financials/            # [PLANNED - Phase 2] FinancialDataUpload, BankTransaction, FinancialStatement, FinancialPeriodSummary
│   ├── invoices/              # [PLANNED - Phase 3] Invoice, InvoiceLineItem, OcrExtractionJob, verification status
│   ├── reconciliation/        # [PLANNED - Phase 3] ReconciliationRun, ReconciliationMatch, Discrepancy
│   ├── analytics/             # [PLANNED - Phase 4–5] HealthAssessment, CashFlowForecast, WorkingCapitalSnapshot, CounterpartyRisk, InventoryInsight, StressSignal
│   ├── credit/                # [PLANNED - Phase 5–6] CreditPassport, CreditFactor, RiskIndicator, ImprovementRoadmapItem, GrowthAdvisory
│   ├── simulations/           # [PLANNED - Phase 6] DigitalTwinSnapshot, ScenarioSimulation, RescueActionPlan
│   ├── lender/                # [PLANNED - Phase 7] LenderCase, InvestigationNote, EvidenceRequest, ReviewDecision
│   └── notifications/         # [PLANNED - Phase 2+] Notification, NotificationPreference, DeliveryAttempt, localized templates
├── domain/                    # Pure Python calculation layer (ZERO DRF/HTTP imports)
│   ├── money.py               # [ACTIVE - Phase 1] Decimal quantization, INR helpers, safe division
│   └── engines/               # [PLANNED] health, working_capital, cashflow, credit_scoring, stress_radar, rescue, digital_twin, simulation
├── intelligence/              # Pluggable AI/ML & OCR abstraction layer
│   └── contracts.py           # [ACTIVE - Phase 1] Protocols/dataclasses for OCR, forecasting, anomaly detection, model provenance
└── tests/                     # Cross-cutting & API integration tests
```

#### Dependency rules between backend layers

| From | Allowed imports | Forbidden imports |
| --- | --- | --- |
| `apps/*/views.py` | `serializers`, `services`, `core.permissions`, `core.pagination` | Direct financial math, `intelligence` SDK clients |
| `apps/*/services.py` | `models`, `domain/*`, `intelligence/contracts`, `notifications` publisher, `core.audit` | `request`/`Response` DRF objects |
| `domain/*` | Python stdlib (`decimal`, `dataclasses`, `datetime`, `typing`) | Django ORM, DRF, HTTP clients, ML vendor SDKs |
| `intelligence/*` | Contracts, ML/OCR adapters, `domain` value objects | DRF views, direct mutation of ledger/accounting tables |
| `apps/core` | Standard Django/DRF utilities | Any feature app (`businesses`, `invoices`, `credit`, etc.) |

### 3.2 Mapping of the 20 Product Modules to Django Apps

| # | Product Module | Primary Backend App | Domain / Intelligence Component |
| --- | --- | --- | --- |
| 1 | Business Registration & Profile Management | `apps.businesses`, `apps.accounts` | Validation rules (GSTIN/PAN/Udyam format checks) |
| 2 | Financial Data Upload & Management | `apps.financials` | CSV/XLSX/PDF ingestion & schema validation |
| 3 | Invoice Intelligence & OCR | `apps.invoices` | `intelligence.contracts.OcrExtractor` |
| 4 | Financial Data Reconciliation | `apps.reconciliation` | `domain.engines.reconciliation` (deterministic matching) |
| 5 | Business Financial Health Assessment | `apps.analytics` | `domain.engines.health` |
| 6 | Cash Flow Analytics & Forecasting | `apps.analytics` | `domain.engines.cashflow` + `intelligence.contracts.CashFlowForecaster` |
| 7 | Working Capital Estimation | `apps.analytics` | `domain.engines.working_capital` (CCC, DSO, DPO, DIO) |
| 8 | Explainable Credit Passport | `apps.credit` | `domain.engines.credit_scoring` (weighted factors + evidence refs) |
| 9 | Default Risk Indicators | `apps.credit` | `domain.engines.risk` + `intelligence.contracts.RiskModel` |
| 10 | Cashflow Rescue Engine | `apps.simulations` | `domain.engines.rescue` (prioritized recovery actions) |
| 11 | Customer & Supplier Risk Analysis | `apps.analytics` | `domain.engines.counterparty` (concentration, ageing, delay stats) |
| 12 | Inventory Intelligence | `apps.analytics` | `domain.engines.inventory` (turnover, dead-stock proxy) |
| 13 | Business Stress Radar | `apps.analytics` | `domain.engines.stress_radar` (rule thresholds + drift signals) |
| 14 | Business Digital Twin | `apps.simulations` | `domain.engines.digital_twin` (parameterized financial state model) |
| 15 | What-if Scenario Simulator | `apps.simulations` | `domain.engines.simulation` (deterministic delta projections) |
| 16 | Credit Improvement Roadmap | `apps.credit` | `domain.engines.roadmap` (factor-gap -> action mapping) |
| 17 | Growth Advisor | `apps.credit` | Deterministic opportunity rules + grounded advisory templates |
| 18 | Notifications & Alerts | `apps.notifications` | Event router + channel adapters (in-app, email, future push) |
| 19 | Multilingual Interface | `apps.accounts` + `frontend/src/i18n/` | DB-stored `preferred_language` (`en`, `mr`, `hi`) + localized alerts |
| 20 | Lender Investigation Dashboard | `apps.lender` | Read-only consented views across `analytics`, `credit`, `reconciliation` |

### 3.3 Frontend React Architecture (`frontend/`)

```text
frontend/src/
├── app/
│   ├── router.tsx             # React Router v7 routes; role-scoped navigation tree
│   └── providers.tsx          # i18n context (and future Auth/Query/Notification providers)
├── api/
│   ├── client.ts              # Axios client, base URL, interceptors, normalized ApiError
│   ├── types.ts               # Envelope, pagination, error, and health check types
│   └── health.ts              # Typed API caller for GET /api/v1/health/
├── components/
│   ├── layout/                # Responsive AppShell (desktop sidebar, mobile drawer, top bar)
│   └── ui/                    # Reusable design-system primitives (Card, Button, Badge, etc.)
├── features/                  # Feature-sliced pages (co-located hooks/components as modules grow)
│   ├── overview/              # Phase 1 foundation status, live health probe, module map
│   ├── modules/               # Planned module blueprint pages (zero fake metrics)
│   └── settings/              # Language switcher (EN/MR/HI), role matrix preview, diagnostics
├── i18n/
│   ├── index.ts               # Typed translation provider & `useI18n()` hook
│   └── locales/               # Separated translation bundles: en.json, mr.json, hi.json
├── hooks/                     # Shared React hooks (e.g., useHealthCheck)
├── lib/                       # Pure display utilities (cn, locale-aware Intl formatters)
└── types/                     # Roles, module registry, shared domain view types
```

#### Website-first responsive strategy
- **Desktop (`>= 1024px`)**: Persistent collapsible left navigation sidebar, multi-column analytical grid optimized for Recharts dashboards and side-by-side comparison tables.
- **Tablet (`768px–1023px`)**: Adaptive 2-column grid with condensed header and slide-over navigation drawer.
- **Mobile (`< 768px`)**: Single-column vertical stack, drawer navigation, horizontal-scroll safeguards on financial tables, touch-friendly controls (`>= 40px` tap targets).
- **Recharts usage**: Charts consume **only** backend-supplied series (`Recharts` is installed in Phase 1 and reserved for Phase 2+ real ingested time-series; no dummy chart data is fabricated in Phase 1).

---

## 4. Authentication, Authorization & Tenant Isolation

### 4.1 Primary roles

| Role (`accounts.UserRole`) | Scope & Access |
| --- | --- |
| `MSME_OWNER` | Full read/write within businesses where they have active `BusinessMembership`. Grants/revokes lender access. Cannot see other businesses or internal lender investigation notes. |
| `LENDER` | Read-only access to **consented** businesses via active, unexpired, non-revoked `LenderAccessGrant` scoped to allowed datasets (e.g., `financial_summary`, `credit_passport`, `invoices_evidence`). Read/write on own institution's `LenderCase`, `InvestigationNote`, and `EvidenceRequest`. |
| `ADMIN` | Platform configuration, user lifecycle, role verification, audit log inspection, system health monitoring. Access to raw tenant financial records is restricted by policy, dual-reason audit logging, and break-glass controls. |

### 4.2 Authentication strategy (Phase 2 implementation target)
- **Web & mobile unified auth**: Short-lived JWT access tokens (`15 min`) + rotating refresh tokens (`7–14 days`) with server-side revocation (`token_blacklist` / refresh session table).
  - For **future mobile apps**: access/refresh tokens via `Authorization: Bearer <token>` and OS secure keystore.
  - For **web SPA**: access token in memory + refresh token in `HttpOnly; Secure; SameSite=Lax` cookie (eliminates persistent `localStorage` XSS risk) with CSRF protection on the refresh endpoint.
- **Password hashing**: Django Argon2 (`argon2-cffi`) in production.
- **MFA readiness**: Schema slot (`mfa_enabled`) planned for Lenders and Admins prior to production rollout.
- **Authorization enforcement**: Every DRF view enforces **both** a role permission class (`IsMsmeOwner`, `IsLender`, `IsPlatformAdmin`) **and** a queryset-level tenant/consent filter (`TenantScopedQuerySetMixin`). Object-level checks prevent IDOR (`404` or `403` without leaking existence of other businesses' IDs).

### 4.3 Multi-tenant & lender consent boundary
```text
Request (user, business_id)
  -> Authenticated? (else 401)
  -> Active user & role permitted for endpoint? (else 403)
  -> If MSME_OWNER: BusinessMembership(user, business_id, is_active=True) exists?
  -> If LENDER:     LenderAccessGrant(lender_org, business_id, status='ACTIVE', expires_at > now)
                    AND requested dataset scope in grant.scopes?
  -> If ADMIN:      Endpoint allowed for platform admin? (Financial read writes AuditLog reason!)
  -> Filter all ORM queries explicitly by business_id
```

---

## 5. Asynchronous Processing & Background Jobs (Deferred Growth Path)

Phase 1 runs synchronously with zero broker dependency (only Django + PostgreSQL) to stay lean. As Phase 3–5 introduce slow or external I/O operations, add **Celery + Redis** (or Dramatiq) strictly for:
- OCR document parsing & invoice extraction retries.
- Large CSV/XLSX bank statement ingestion and batch reconciliation.
- Scheduled daily checks (overdue invoices, cash-flow stress alerts, credit passport refresh).
- Email / push notification delivery with exponential backoff.

API endpoints triggering async jobs will return `202 Accepted` with a trackable job resource (`status`: `PENDING | RUNNING | SUCCEEDED | FAILED`).

---

## 6. Notifications Architecture

The notification subsystem separates **domain event emission**, **localization**, **user preferences**, and **channel delivery**:

1. **Event emission**: Services emit typed domain events (e.g., `invoice.overdue`, `credit_passport.score_changed`, `cashflow.stress_warning`, `lender.evidence_requested`) inside `transaction.on_commit(...)` hooks so rolled-back transactions never fire alerts.
2. **Preference evaluation**: Respect per-user, per-category, per-channel settings (`in_app`, `email`, future `push`) and quiet hours. Critical security/compliance alerts bypass optional muting.
3. **Localization**: Store a structured `template_key` and JSON `template_params` (e.g., amount, invoice number, due date) instead of only a pre-rendered English string. Resolve text into `en`, `mr`, or `hi` using the recipient's `preferred_language`.
4. **Delivery tracking**: Each outbound channel writes a `DeliveryAttempt` (`QUEUED`, `SENT`, `DELIVERED`, `FAILED`, provider message ID, retry count).
5. **Channel roadmap**:
   - In-app feed & badge count (Phase 2)
   - Email via SMTP / SES / SendGrid adapter (Phase 2–3)
   - Future push notifications via FCM / APNs token registry (Mobile phase)

---

## 7. Multilingual Architecture (`en`, `mr`, `hi`)

- **Supported locales**: English (`en`, default), Marathi (`mr`), Hindi (`hi`).
- **Source of truth**: `accounts.User.preferred_language` (indexed char enum in PostgreSQL), returned in `/api/v1/auth/me/` and updatable via `PATCH /api/v1/users/me/preferences/`.
- **Frontend separation**: Static UI copy lives strictly in `frontend/src/i18n/locales/{en,mr,hi}.json`. Zero UI strings hardcoded inside domain/API logic. Type-checked translation keys (`en.json` defines the canonical key schema) prevent drift.
- **Backend localization**:
  - `Accept-Language` header fallback order: authenticated user's DB `preferred_language` → `Accept-Language` header → `en`.
  - API error responses return **stable machine-readable `code` identifiers** (e.g., `VALIDATION_ERROR`, `TENANT_ACCESS_DENIED`) plus a localized `message` field, allowing frontends/mobile clients to override copy cleanly.
  - Numeric/currency/date rendering uses locale-aware formatting (`en-IN`, `mr-IN`, `hi-IN`) with `₹` / INR defaults in the presentation layer only.
  - Devanagari typography (`Noto Sans Devanagari` fallback stack) planned in CSS so Marathi and Hindi glyphs render crisply without clipping.

---

## 8. File Storage, Security & Compliance Baseline

- **Secrets & config**: Environment variables only (`.env` gitignored; `.env.example` committed). Production fails fast if `SECRET_KEY`, `DATABASE_URL`, or `ALLOWED_HOSTS` are missing.
- **Sensitive data protection**:
  - Mask PII/tax identifiers (e.g., PAN, bank account numbers) in logs and list API responses.
  - Never log request bodies on auth, upload, or financial endpoints.
  - Uploaded invoices/statements stored outside the public web root in private S3-compatible buckets with short-lived pre-signed URLs (never public static links).
  - File upload validation: strict MIME sniffing, size limits, extension allowlist, malware scanning hook prior to OCR.
- **Explainability & financial auditability**: Every computed metric (health score, credit factor, risk indicator, forecast) persists `engine_version`, `input_snapshot_ref`, `computed_at`, and structured `evidence_refs` pointing back to source transactions/invoices/statements.
- **Indian MSME regulatory awareness (design alignment)**: Design supports DPDP Act 2023 consent principles (explicit lender access grants with purpose, scope, expiry, and revocation), GSTIN/PAN/Udyam identifiers, and INR fiscal-year (`Apr 1 – Mar 31`) reporting conventions.

---

## 9. Observability & Operations

- **Structured JSON logging** with per-request `X-Request-ID` correlation header propagated in responses and `AuditLog`.
- **Health probes**:
  - `GET /api/v1/health/` — readiness/connectivity check (API status, service version, timestamp, database connectivity probe, without leaking secrets or internal hostnames).
  - Planned `/api/v1/health/live/` (process liveness) vs `/api/v1/health/ready/` (DB + broker readiness) for container orchestration.
- **Error monitoring**: Pluggable Sentry-compatible hook behind env flag (`SENTRY_DSN`).

---

## 10. Major Technical Risks & Integration Challenges

See also [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) for mitigation timing per phase.

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **Messy / inconsistent MSME financial inputs** (unstructured bank PDFs, WhatsApp invoice photos, cash transactions without digital trail) | Garbage-in/garbage-out scores | Strict ingestion validation, confidence scores on OCR fields, human-in-the-loop verification workflow, explicit `data_completeness_score` attached to every assessment. |
| **OCR accuracy across Indian formats & regional scripts (EN/MR/HI)** | Wrong invoice totals, GSTIN mismatches | Pluggable `OcrExtractor` adapter, cross-validation of `subtotal + tax == total` in `domain`, mandatory review queue when confidence < threshold. |
| **False precision in credit/default scoring** | Misleading lenders or rejecting creditworthy MSMEs | Keep deterministic transparent scoring separate from ML models; label model maturity & confidence; require explainable factor breakdowns + evidence links; never fabricate predictions with insufficient data. |
| **Cross-tenant data leakage** | Severe security/legal breach | Enforce `business_id` scoping via central manager/mixin + automated negative authorization tests for every new endpoint + explicit lender consent grants. |
| **Reconciliation ambiguity** (partial payments, batch settlements, UPI narrations) | Inflated overdue receivables or false cash alerts | Support many-to-many `ReconciliationMatch` records with allocated `amount`, confidence score, and manual override audit trail. |
| **Multilingual drift & Devanagari rendering** | Broken UX for Marathi/Hindi users | Typed key parity checks in CI, `template_key` DB notifications instead of hardcoded strings, Devanagari webfont testing. |
| **Floating-point rounding bugs** | Balance mismatches | `Decimal` everywhere in backend, `NUMERIC(18,2)` in DB, JSON money values serialized as **strings** (e.g., `"125430.50"`), never JS numbers in authoritative calculations. |
| **Scope sprawl across 20 modules** | Unfinished monolith with weak core | Strict phase gates: Phase 2 (auth, business, data upload) and Phase 3 (invoices, reconciliation) must pass accuracy & isolation checks before analytics, credit scoring, or digital twin. |
