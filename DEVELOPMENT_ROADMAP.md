# MSME360 — Development Roadmap & Risk Register

> This is the plan from the start of the project. Phases were renumbered later. [README.md](./README.md) says what is built. OCR and the lender dashboard are not built.
>
> **Phase 1 deliverable** · Modular delivery across **8 gated phases** covering all 20 planned product modules.
> Every phase must meet its **exit criteria** (automated tests, tenant isolation checks, zero fake data) before the next phase begins.

---

## 1. Module Dependency Graph

```mermaid
flowchart LR
    P1["Phase 1<br/>Architecture &<br/>Foundation"] --> P2["Phase 2<br/>Auth, Business Profile,<br/>Uploads, i18n, Notifications"]
    P2 --> P3["Phase 3<br/>Invoices, OCR &<br/>Reconciliation"]
    P3 --> P4["Phase 4<br/>Health, Cash Flow &<br/>Working Capital"]
    P4 --> P5["Phase 5<br/>Counterparty, Inventory,<br/>Stress Radar & Risk"]
    P4 --> P6["Phase 6<br/>Explainable Credit Passport,<br/>Roadmap & Growth"]
    P5 --> P6
    P5 --> P7["Phase 7<br/>Digital Twin, Simulator &<br/>Cashflow Rescue"]
    P6 --> P8["Phase 8<br/>Lender Investigation<br/>Dashboard & Hardening"]
    P7 --> P8
```

---

## 2. Phase Breakdown

### Phase 1 — Product Architecture & Project Foundation *(Current Phase)*
- **Scope**: System/DB/API docs, modular Django monolith scaffold, pure `domain/` & `intelligence/` boundaries, React + Vite + TS + Tailwind + Recharts + Axios scaffold, EN/MR/HI i18n structure, live `/api/v1/health/` handshake.
- **Exit criteria**: Docs aligned, backend system check & health tests pass, frontend typecheck & production build pass, frontend displays live backend health response.

### Phase 2 — Identity, Business Profile, Data Ingestion & Core UX
- **Product modules**: #1 Business Registration & Profile Management, #2 Financial Data Upload & Management, #18 Notifications (in-app + email baseline), #19 Multilingual Interface (DB sync + Devanagari fonts).
- **Key deliverables**:
  - JWT auth (access in memory + rotating HttpOnly refresh cookie for web, token mode for future mobile) + RBAC (`MSME_OWNER`, `LENDER`, `ADMIN`).
  - `businesses`, `business_memberships`, `lender_organizations`, `lender_access_grants` (DPDP consent lifecycle).
  - CSV/XLSX bank statement upload, SHA-256 deduplication, strict validation report, ledger viewer.
  - Persistent `preferred_language` API synced to frontend EN/MR/HI switcher.
  - In-app notifications bell + unread counter + email adapter + `AuditLog` middleware.
  - OpenAPI schema generation (`drf-spectacular`).
- **Exit criteria**: Cross-tenant isolation tests pass; re-uploading identical statement doesn't double-count; language choice persists across reload; audit logs capture mutations.

### Phase 3 — Invoice Intelligence, OCR & Reconciliation
- **Product modules**: #3 Invoice Intelligence & OCR, #4 Financial Data Reconciliation.
- **Dependencies**: Phase 2 (`businesses`, `bank_transactions`, `financial_data_uploads`, object storage).
- **Key deliverables**:
  - Counterparty master, `invoices`, `invoice_line_items`, `ocr_extraction_jobs`.
  - Async worker setup (Celery + Redis) for OCR & batch reconciliation (`202 Accepted`).
  - Pluggable `OcrExtractor` adapter behind `intelligence.contracts` + human verification UI when confidence < threshold.
  - Deterministic matching engine (`domain.engines.reconciliation`) supporting exact, fuzzy, and partial allocations + discrepancy queue.
  - Overdue invoice reminders wired to `apps.notifications`.
- **Exit criteria**: `subtotal + tax == total` invariant enforced; partial payment reconciliation balances to the paisa (`Decimal`); overdue invoice status computed consistently in IST/configured timezone.

### Phase 4 — Core Financial Intelligence (Health, Cash Flow, Working Capital)
- **Product modules**: #5 Business Financial Health Assessment, #6 Cash Flow Analytics & Forecasting, #7 Working Capital Estimation.
- **Dependencies**: Phase 3 (reconciled ledger & invoices).
- **Key deliverables**:
  - Pure Python `domain.engines.health`, `domain.engines.working_capital` (DSO, DPO, DIO, CCC, trapped capital estimate), `domain.engines.cashflow` (historical inflows/outflows + deterministic 30/60/90-day baseline forecast).
  - Append-only snapshot storage (`health_assessments`, `working_capital_snapshots`, `cash_flow_forecasts`) with `data_completeness_score`.
  - Recharts dashboards consuming **real** backend API series (trend comparisons, ageing buckets, forecast confidence bands).
  - Insufficient-data states when history is too sparse.
- **Exit criteria**: Golden-dataset unit tests for all financial formulas in `domain/`; snapshots reproducible via `input_snapshot_hash`; zero formulas inside React components.

### Phase 5 — Operational Risk & Early Warning Radar
- **Product modules**: #9 Default Risk Indicators (baseline rule engine), #11 Customer & Supplier Risk Analysis, #12 Inventory Intelligence, #13 Business Stress Radar.
- **Dependencies**: Phase 4 + Phase 3 counterparty/invoice ageing.
- **Key deliverables**:
  - Concentration analysis (top-customer revenue share, single-supplier dependency, payment-delay drift).
  - Inventory analytics (SKU upload mode + clear labeling of statement-proxy mode).
  - Stress Radar thresholds producing explainable `stress_signals` and automated localized warning alerts.
  - Optional ML anomaly/risk adapter slot behind `intelligence.contracts` (only activated once labeled training data exists and passes backtesting).
- **Exit criteria**: Every alert links to source evidence IDs; alert fatigue controls (acknowledgement/dedupe cooldown) implemented.

### Phase 6 — Explainable Credit Passport, Roadmap & Growth Advisor
- **Product modules**: #8 Explainable Credit Passport, #16 Credit Improvement Roadmap, #17 Growth Advisor.
- **Dependencies**: Phase 4 + Phase 5.
- **Key deliverables**:
  - Transparent versioned `credit_passports` + weighted `credit_factors` summing precisely to `readiness_score` (with evidence refs).
  - Deterministic factor-gap → action mapping for `improvement_roadmap_items` (estimated impact bands, never false guarantees).
  - Grounded Growth Advisor cards tied to real ratios (e.g., idle cash, receivable collection speed, margin leakage) — **not** an ungrounded chatbot.
  - Shareable/printable consent-gated summary view.
- **Exit criteria**: Factor weights sum to 1.0000; every score change between versions is diffable and explainable in EN/MR/HI.

### Phase 7 — Digital Twin, What-if Simulator & Cashflow Rescue
- **Product modules**: #10 Cashflow Rescue Engine, #14 Business Digital Twin, #15 What-if Scenario Simulator.
- **Dependencies**: Phase 4 + Phase 5 (and informs Phase 6 roadmap scenarios).
- **Key deliverables**:
  - Parameterized `digital_twin_snapshots` built from verified historical baselines.
  - Deterministic `domain.engines.simulation` comparing Baseline vs. Scenario deltas (price change, receivable delay, revenue shock, new loan EMI, cost reduction).
  - Cashflow Rescue Engine generating ranked recovery options (invoice follow-ups, working capital release, cost deferral) when a projected cash gap exists.
  - Interactive Recharts baseline-vs-scenario comparison UI.
- **Exit criteria**: Zero-mutation guarantee (simulations never alter real ledger/invoice rows); deterministic identical outputs for identical inputs.

### Phase 8 — Lender Investigation Dashboard & Production Hardening
- **Product modules**: #20 Lender Investigation Dashboard (+ Platform Admin ops views).
- **Dependencies**: Phases 2–7.
- **Key deliverables**:
  - Lender dossier workspace strictly gated by active `LenderAccessGrant` scopes.
  - Private `investigation_notes`, MSME-facing `evidence_requests`, versioned `lender_review_decisions`.
  - Security review: penetration/IDOR audit, Argon2 + MFA enforcement for `LENDER`/`ADMIN`, CSP/TLS hardening, S3 encryption, backup/restore drills, load testing.
  - Multilingual completeness review (EN/MR/HI) across all screens and emails.
  - Future-readiness handoff for Android/iOS client & FCM/APNs push notifications.
- **Exit criteria**: Zero high/critical security findings, verified backup restore, full E2E suite passing for Owner/Lender/Admin journeys.

---

## 3. Module-to-Phase Matrix

| # | Module | Phase | Primary Dependencies |
| --- | --- | --- | --- |
| 1 | Business Registration & Profile Management | 2 | Phase 1 |
| 2 | Financial Data Upload & Management | 2 | #1 |
| 3 | Invoice Intelligence & OCR | 3 | #1, #2, async worker |
| 4 | Financial Data Reconciliation | 3 | #2, #3 |
| 5 | Business Financial Health Assessment | 4 | #2, #4 |
| 6 | Cash Flow Analytics & Forecasting | 4 | #2, #4 |
| 7 | Working Capital Estimation | 4 | #3, #4 |
| 8 | Explainable Credit Passport | 6 | #5, #6, #7, #9 |
| 9 | Default Risk Indicators | 5 | #4, #5, #6 |
| 10 | Cashflow Rescue Engine | 7 | #6, #7, #13 |
| 11 | Customer & Supplier Risk Analysis | 5 | #3, #4 |
| 12 | Inventory Intelligence | 5 | #2 (SKU/statements), #7 |
| 13 | Business Stress Radar | 5 | #5, #6, #7, #11 |
| 14 | Business Digital Twin | 7 | #5, #6, #7 |
| 15 | What-if Scenario Simulator | 7 | #14 |
| 16 | Credit Improvement Roadmap | 6 | #8 |
| 17 | Growth Advisor | 6 | #5, #6, #7, #8 |
| 18 | Notifications & Alerts | 2 (base) → 3–5 (triggers) | `accounts`, event bus |
| 19 | Multilingual Interface (EN/MR/HI) | 1 (infra) → 2 (DB sync) → all | `accounts.preferred_language` |
| 20 | Lender Investigation Dashboard | 8 | `LenderAccessGrant`, #4, #5, #8, #9 |

---

## 4. Technical Risks & Integration Challenges

| # | Category | Risk Description | Likelihood | Impact | Mitigation Strategy |
| --- | --- | --- | --- | --- | --- |
| R1 | Data Quality | Real MSMEs have partial bank data, cash sales, or scanned PDFs rather than clean accounting exports. | High | High | Attach `data_completeness_score` to every output; enforce `INSUFFICIENT_DATA` responses; allow progressive enrichment (CSV → Tally/GST → OCR). |
| R2 | OCR & Language | Invoice OCR accuracy degrades on crumpled photos, handwritten bills, and Marathi/Hindi Devanagari scripts. | High | Medium | Adapter pattern (`OcrExtractor`) to benchmark providers; mandatory arithmetic validation (`subtotal + tax = total`); human verification queue for low-confidence fields. |
| R3 | Regulatory / Privacy | Storing GSTIN, PAN, bank statements, and sharing them with lenders triggers DPDP Act 2023 & financial privacy obligations. | Medium | Critical | Explicit purpose/scope/expiry `LenderAccessGrant`, instant revocation, encrypted private object storage, masked logs, append-only `AuditLog`. |
| R4 | Accounting Integration | External systems (Tally, Zoho Books, Account Aggregator / Sahamati, GSTN GSP) require partner onboarding, schema mapping, and retry resilience. | High | Medium | Start with resilient file uploads (CSV/XLSX/PDF) using canonical internal models; isolate future connectors behind ingestion adapters. |
| R5 | Model Credibility | Premature ML predictions on tiny datasets produce biased or unexplainable credit scores. | Medium | High | Launch with transparent deterministic engines first; store historical snapshots to build valid labeled outcomes before deploying ML; enforce explainability. |
| R6 | Tenant Isolation | One missing `.filter(business=...)` could leak sensitive financial data between competing MSMEs. | Low | Critical | Central `TenantScopedQuerySetMixin`, UUID PKs, automated cross-tenant negative tests required in CI for every endpoint. |
| R7 | Rounding & Currency | JavaScript floating-point math or SQL floats silently drift balances during reconciliation/simulations. | Medium | High | Strict `Decimal` + `NUMERIC(18,2)` in backend/DB; serialize money as strings; zero business math in frontend. |
| R8 | Scope Creep | Attempting all 20 modules simultaneously leaves authentication, reconciliation, and testing fragile. | High | High | Enforce phase-gate sign-off; reject new feature code until prior phase exit criteria pass. |
