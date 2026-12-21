# MSME360 — Database Design

> **Phase 1 deliverable** · Primary RDBMS: **PostgreSQL 16** (Django ORM)
> Monetary columns: `NUMERIC(18, 2)` (never `FLOAT`/`DOUBLE`) · Rates/ratios/unit prices: `NUMERIC(10, 4)` or `NUMERIC(18, 4)`
> Primary keys: **UUIDv4** (`uuid` native PostgreSQL type) to avoid enumerable IDs across tenants.

---

## 1. Design Conventions

1. **Base abstract models (`apps.core.models`)**:
   - `UUIDModel`: `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
   - `TimeStampedModel`: `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
   - `SoftDeletableModel` (selective, only on user-managed master records like drafts/profiles — never on `AuditLog` or finalized financial snapshots): `deleted_at TIMESTAMPTZ NULL`, `is_deleted BOOL`
   - `BusinessScopedModel`: `business_id UUID NOT NULL REFERENCES businesses(id)` with composite indexes starting with `business_id`.
2. **Money & currency**: Every monetary column is accompanied by `currency CHAR(3) DEFAULT 'INR'` (or inherits business base currency for line items). Store signed amounts cleanly using explicit `direction` (`DEBIT`/`CREDIT`) or documented sign conventions — never mix conventions inside one table.
3. **Immutable historical records**:
   - `AuditLog`, `FinancialHealthAssessment`, `CashFlowForecast`, `WorkingCapitalSnapshot`, `CreditPassport`, and `ScenarioSimulation` are **append-only** (new row per run/version with `version` or `computed_at` + `engine_version` + `input_hash`).
4. **JSONB usage rules**: Use relational columns for anything queried, filtered, aggregated, or constrained (amounts, dates, statuses, tenant IDs, foreign keys). Reserve `JSONB` for extensible metadata, OCR raw payloads, factor breakdown details, simulation assumption overrides, and notification template parameters.
5. **Audit & deletion policy**: Financial evidence tables use `ON DELETE PROTECT` / `RESTRICT` on parent foreign keys so accidental deletes cannot orphan audit trails.

---

## 2. Core Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ BUSINESS_MEMBERSHIPS : holds
    BUSINESSES ||--o{ BUSINESS_MEMBERSHIPS : has
    USERS ||--|| USER_PREFERENCES : configures
    LENDER_ORGS ||--o{ LENDER_MEMBERSHIPS : employs
    USERS ||--o{ LENDER_MEMBERSHIPS : belongs_to
    BUSINESSES ||--o{ LENDER_ACCESS_GRANTS : grants
    LENDER_ORGS ||--o{ LENDER_ACCESS_GRANTS : receives

    BUSINESSES ||--o{ FINANCIAL_DATA_UPLOADS : owns
    FINANCIAL_DATA_UPLOADS ||--o{ BANK_TRANSACTIONS : produces
    BUSINESSES ||--o{ BANK_ACCOUNTS : holds
    BANK_ACCOUNTS ||--o{ BANK_TRANSACTIONS : records
    BUSINESSES ||--o{ FINANCIAL_STATEMENTS : reports

    BUSINESSES ||--o{ COUNTERPARTIES : transacts_with
    COUNTERPARTIES ||--o{ INVOICES : billed_to_or_from
    BUSINESSES ||--o{ INVOICES : owns
    INVOICES ||--o{ INVOICE_LINE_ITEMS : contains
    INVOICES ||--o{ OCR_EXTRACTION_JOBS : parsed_by

    BUSINESSES ||--o{ RECONCILIATION_RUNS : runs
    RECONCILIATION_RUNS ||--o{ RECONCILIATION_MATCHES : creates
    BANK_TRANSACTIONS ||--o{ RECONCILIATION_MATCHES : matched_in
    INVOICES ||--o{ RECONCILIATION_MATCHES : settled_by

    BUSINESSES ||--o{ HEALTH_ASSESSMENTS : tracked_by
    BUSINESSES ||--o{ WORKING_CAPITAL_SNAPSHOTS : measured_by
    BUSINESSES ||--o{ CASH_FLOW_FORECASTS : forecasted_by
    BUSINESSES ||--o{ STRESS_SIGNALS : triggers
    BUSINESSES ||--o{ INVENTORY_SNAPSHOTS : monitors

    BUSINESSES ||--o{ CREDIT_PASSPORTS : generates
    CREDIT_PASSPORTS ||--o{ CREDIT_FACTORS : explains
    BUSINESSES ||--o{ RISK_INDICATORS : flags
    CREDIT_PASSPORTS ||--o{ IMPROVEMENT_ROADMAP_ITEMS : recommends

    BUSINESSES ||--o{ DIGITAL_TWIN_SNAPSHOTS : models
    DIGITAL_TWIN_SNAPSHOTS ||--o{ SCENARIO_SIMULATIONS : simulates
    BUSINESSES ||--o{ RESCUE_ACTION_PLANS : generates

    LENDER_ACCESS_GRANTS ||--o{ LENDER_CASES : authorizes
    LENDER_CASES ||--o{ INVESTIGATION_NOTES : records
    LENDER_CASES ||--o{ EVIDENCE_REQUESTS : requests

    USERS ||--o{ NOTIFICATIONS : receives
    NOTIFICATIONS ||--o{ DELIVERY_ATTEMPTS : delivered_via
    USERS ||--o{ AUDIT_LOGS : actor
```

---

## 3. Table Catalog by Django App

### 3.1 `apps.core` (Active in Phase 1)

#### `audit_logs`
Append-only audit trail for security-sensitive, financial, consent, and admin actions.
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | UUID | PK |
| `actor_id` | UUID | NULL FK → `users.id` (`SET_NULL` for deleted/system actors) |
| `actor_role` | VARCHAR(32) | Role snapshot at event time |
| `business_id` | UUID | NULL, indexed (tenant scope when applicable) |
| `action` | VARCHAR(100) | e.g., `consent.granted`, `upload.created`, `admin.financial_viewed` |
| `entity_type` | VARCHAR(100) | e.g., `Invoice`, `CreditPassport`, `LenderAccessGrant` |
| `entity_id` | VARCHAR(64) | Stringified UUID/ID |
| `request_id` | VARCHAR(64) | Correlates with `X-Request-ID` |
| `ip_address` | INET | NULL |
| `user_agent` | VARCHAR(255) | Blank allowed |
| `metadata` | JSONB | Non-secret structured diff/context (redacted PII) |
| `created_at` | TIMESTAMPTZ | Indexed `(business_id, created_at DESC)`, `(actor_id, created_at DESC)` |

### 3.2 `apps.accounts` (Active in Phase 1: `users` minimal custom model)

#### `users`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | UUID | PK |
| `email` | VARCHAR(254) | UNIQUE, indexed (case-insensitive normalized lowercase) |
| `phone_number` | VARCHAR(20) | NULL, UNIQUE partial index (for future OTP/SMS/mobile login) |
| `full_name` | VARCHAR(150) | NOT NULL |
| `password` | VARCHAR(128) | Argon2 hash (Django auth) |
| `role` | VARCHAR(20) | Enum: `MSME_OWNER`, `LENDER`, `ADMIN` (indexed) |
| `preferred_language` | VARCHAR(5) | Enum: `en`, `mr`, `hi` · DEFAULT `'en'` (DB-backed i18n preference) |
| `is_active` | BOOLEAN | DEFAULT `true` |
| `is_staff` | BOOLEAN | DEFAULT `false` (Django admin only) |
| `email_verified_at` | TIMESTAMPTZ | NULL |
| `mfa_enabled` | BOOLEAN | DEFAULT `false` (enforced later for `LENDER`/`ADMIN`) |
| `created_at`, `updated_at` | TIMESTAMPTZ | NOT NULL |

#### `user_preferences` *(Planned — Phase 2)*
- `user_id` (PK/FK → `users.id`), `timezone` (default `'Asia/Kolkata'`), `date_format`, `currency_display` (`INR`), `fiscal_year_start_month` (`4`), `updated_at`.

#### `auth_refresh_sessions` *(Planned — Phase 2)*
- `id` (UUID), `user_id` (FK), `jti_hash` (UNIQUE), `device_label`, `platform` (`WEB`/`ANDROID`/`IOS`), `expires_at`, `revoked_at`, `created_at`. Supports token rotation & logout-all-devices.

### 3.3 `apps.businesses` *(Planned — Phase 2)*

#### `businesses`
- `id` (UUID PK), `legal_name`, `trade_name`, `entity_type` (`PROPRIETORSHIP`, `PARTNERSHIP`, `LLP`, `PVT_LTD`, `OPC`), `industry_sector`, `sub_sector`, `incorporation_date`
- Indian identifiers (encrypted/masked in responses): `gstin` (UNIQUE nullable), `pan_masked`, `pan_hash` (HMAC for dedupe), `udyam_number` (nullable)
- `registered_state`, `city`, `pincode`, `base_currency` (`CHAR(3)` default `'INR'`), `fiscal_year_start_month` (`SMALLINT` default `4`)
- `onboarding_status` (`DRAFT`, `PROFILE_COMPLETE`, `VERIFIED`), `created_at`, `updated_at`, `deleted_at`

#### `business_memberships`
- `id` (UUID PK), `business_id` (FK → `businesses`), `user_id` (FK → `users`), `member_role` (`OWNER`, `FINANCE_MANAGER`, `VIEWER`), `is_active`, `created_at`
- Unique constraint: `(business_id, user_id)`

#### `lender_organizations` & `lender_memberships`
- `lender_organizations`: `id`, `name`, `institution_type` (`BANK`, `NBFC`, `MFI`, `FINTECH`), `registration_code`, `is_verified`, timestamps.
- `lender_memberships`: `id`, `lender_org_id` (FK), `user_id` (FK), `title`, `is_active`. Unique `(lender_org_id, user_id)`.

#### `lender_access_grants` *(DPDP-aligned consent record)*
- `id` (UUID PK), `business_id` (FK → `businesses`), `lender_org_id` (FK → `lender_organizations`), `granted_by_id` (FK → `users`)
- `scopes` (`JSONB` array, e.g., `["financial_summary", "credit_passport", "cashflow_analytics", "invoice_evidence"]`)
- `purpose` (TEXT), `status` (`PENDING`, `ACTIVE`, `EXPIRED`, `REVOKED`)
- `valid_from`, `expires_at`, `revoked_at`, `revoked_by_id` (NULL FK)
- Check constraint: `expires_at > valid_from`
- Index: `(lender_org_id, business_id, status)`

### 3.4 `apps.financials` *(Planned — Phase 2)*

#### `bank_accounts`
- `id`, `business_id` (FK), `bank_name`, `account_number_last4`, `account_fingerprint` (hash for dedupe), `account_type` (`CURRENT`, `CC_OD`, `SAVINGS`), `ifsc_code`, `is_active`, timestamps.

#### `financial_data_uploads`
- `id`, `business_id` (FK), `uploaded_by_id` (FK), `source_type` (`BANK_STATEMENT_CSV`, `BANK_STATEMENT_PDF`, `TALLY_EXPORT`, `GST_RETURN`, `INVOICE_BATCH`, `MANUAL_ENTRY`, `FINANCIAL_STATEMENT`)
- `original_filename`, `storage_key` (private S3/object key), `mime_type`, `file_size_bytes`, `sha256_checksum` (dedupe detection)
- `period_start`, `period_end`, `parse_status` (`PENDING`, `VALIDATING`, `PARSED`, `NEEDS_REVIEW`, `FAILED`), `validation_report` (`JSONB`), `row_count`, timestamps.
- Index: `(business_id, sha256_checksum)`, `(business_id, parse_status)`

#### `bank_transactions`
- `id`, `business_id` (FK), `bank_account_id` (FK), `upload_id` (NULL FK), `transaction_date` (`DATE`), `value_date` (`DATE NULL`)
- `direction` (`DEBIT`, `CREDIT`), `amount` (`NUMERIC(18,2)`, CHECK `amount > 0`), `running_balance` (`NUMERIC(18,2) NULL`), `currency` (`CHAR(3)`)
- `description`, `reference_number`, `counterparty_raw_name`, `counterparty_id` (NULL FK → `counterparties`)
- `category` (`SALES_RECEIPT`, `SUPPLIER_PAYMENT`, `SALARY`, `RENT`, `TAX_GST`, `LOAN_EMI`, `UTILITY`, `OWNER_DRAW`, `BANK_CHARGE`, `TRANSFER`, `UNCATEGORIZED`)
- `dedupe_hash` (UNIQUE partial index with `bank_account_id` to prevent double-counting re-uploaded statements)
- `is_internal_transfer` (BOOL), `created_at`
- Index: `(business_id, transaction_date DESC)`, `(business_id, category, transaction_date)`

#### `financial_statements`
- Normalized period P&L / Balance Sheet snapshots (`statement_type`: `PROFIT_LOSS`, `BALANCE_SHEET`, `TRIAL_BALANCE`, `GST_SUMMARY`), `period_start`, `period_end`, `source_upload_id`, `line_items` (`JSONB` keyed by canonical chart-of-accounts codes with stringified decimals), `is_audited` (BOOL), `verification_status`, `version`, timestamps.

### 3.5 `apps.invoices` & Counterparties *(Planned — Phase 3)*

#### `counterparties` *(supports Module 11: Customer & Supplier Risk Analysis)*
- `id`, `business_id` (FK), `name`, `normalized_name`, `role` (`CUSTOMER`, `SUPPLIER`, `BOTH`), `gstin` (NULL), `credit_terms_days` (INT NULL), `contact_email`, `contact_phone`, `is_active`, timestamps.
- Unique: `(business_id, normalized_name, role)`

#### `invoices`
- `id`, `business_id` (FK), `counterparty_id` (NULL FK → `counterparties`), `source_upload_id` (NULL FK)
- `direction` (`RECEIVABLE`, `PAYABLE`), `invoice_number`, `invoice_date`, `due_date`
- `subtotal_amount`, `tax_amount`, `discount_amount`, `total_amount`, `amount_paid`, `balance_due` (all `NUMERIC(18,2)`, CHECK `total_amount >= 0`, `amount_paid >= 0`, `balance_due = total_amount - amount_paid`)
- `currency` (`CHAR(3)`), `status` (`DRAFT`, `EXTRACTED_PENDING_REVIEW`, `OPEN`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `DISPUTED`, `CANCELLED`)
- `verification_status` (`UNVERIFIED`, `AUTO_VALIDATED`, `USER_VERIFIED`, `FLAGGED`), `is_trapped_capital_candidate` (computed/indexed flag updated by reconciliation service)
- Unique constraint: `(business_id, direction, counterparty_id, invoice_number)` (where not cancelled)
- Indexes: `(business_id, direction, status, due_date)`, `(business_id, counterparty_id, due_date)`

#### `invoice_line_items`
- `id`, `invoice_id` (FK), `description`, `hsn_sac_code`, `quantity` (`NUMERIC(18,4)`), `unit_price` (`NUMERIC(18,4)`), `tax_rate` (`NUMERIC(7,4)`), `tax_amount` (`NUMERIC(18,2)`), `line_total` (`NUMERIC(18,2)`).

#### `ocr_extraction_jobs`
- `id`, `business_id` (FK), `invoice_id` (NULL FK), `upload_id` (FK), `provider_name`, `model_version`, `language_detected` (`en`/`mr`/`hi`/`mixed`)
- `status` (`PENDING`, `RUNNING`, `SUCCEEDED`, `LOW_CONFIDENCE`, `FAILED`), `overall_confidence` (`NUMERIC(5,4)`), `extracted_payload` (`JSONB`), `field_confidences` (`JSONB`), `validation_errors` (`JSONB`), `started_at`, `completed_at`.

### 3.6 `apps.reconciliation` *(Planned — Phase 3)*

#### `reconciliation_runs`
- `id`, `business_id` (FK), `period_start`, `period_end`, `triggered_by_id` (NULL FK), `engine_version`, `status`, `summary` (`JSONB`: counts & totals as decimal strings), `started_at`, `completed_at`.

#### `reconciliation_matches` *(many-to-many allocation)*
- `id`, `run_id` (FK), `business_id` (FK), `bank_transaction_id` (FK → `bank_transactions`), `invoice_id` (FK → `invoices`)
- `allocated_amount` (`NUMERIC(18,2)`, CHECK `> 0`), `match_type` (`AUTO_EXACT`, `AUTO_FUZZY`, `PARTIAL`, `MANUAL`), `confidence_score` (`NUMERIC(5,4)`), `status` (`PROPOSED`, `CONFIRMED`, `REJECTED`), `reviewed_by_id` (NULL FK), `created_at`.

#### `reconciliation_discrepancies`
- `id`, `run_id` (FK), `business_id` (FK), `discrepancy_type` (`DUPLICATE_INVOICE`, `UNMATCHED_RECEIPT`, `UNMATCHED_PAYMENT`, `AMOUNT_MISMATCH`, `TAX_MISMATCH`, `MISSING_INVOICE`), `severity` (`LOW`, `MEDIUM`, `HIGH`), `entity_refs` (`JSONB`), `amount_delta` (`NUMERIC(18,2)`), `resolution_status` (`OPEN`, `RESOLVED`, `DISMISSED`), `resolution_note`, timestamps.

### 3.7 `apps.analytics` *(Planned — Phase 4–5, append-only snapshots)*

#### `health_assessments`
- `id`, `business_id` (FK), `as_of_date`, `period_start`, `period_end`, `overall_score` (`NUMERIC(5,2)` 0–100, NULL if insufficient data), `status` (`COMPUTED`, `INSUFFICIENT_DATA`), `data_completeness_score` (`NUMERIC(5,2)`), `sub_scores` (`JSONB`: liquidity, profitability, solvency, efficiency, stability), `key_ratios` (`JSONB`), `engine_version`, `input_snapshot_hash`, `computed_at`.

#### `working_capital_snapshots`
- `id`, `business_id` (FK), `as_of_date`, `receivables_total`, `overdue_receivables`, `payables_total`, `inventory_value`, `trapped_capital_estimate`, `net_working_capital` (all `NUMERIC(18,2)`), `dso_days`, `dpo_days`, `dio_days`, `cash_conversion_cycle_days` (`NUMERIC(8,2)`), `engine_version`, `computed_at`.

#### `cash_flow_forecasts` & `cash_flow_forecast_points`
- Header: `id`, `business_id` (FK), `horizon_days` (`30`/`60`/`90`/`180`), `method` (`DETERMINISTIC_RUN_RATE`, `ML_ENSEMBLE`), `model_version`, `confidence_band_level`, `generated_at`, `input_snapshot_hash`.
- Points: `id`, `forecast_id` (FK), `bucket_date`, `projected_inflow`, `projected_outflow`, `projected_net_flow`, `projected_closing_balance`, `lower_bound_balance`, `upper_bound_balance` (`NUMERIC(18,2)`).

#### `counterparty_risk_snapshots`
- `id`, `business_id` (FK), `counterparty_id` (FK), `as_of_date`, `revenue_or_spend_share_pct` (`NUMERIC(6,3)`), `avg_payment_delay_days` (`NUMERIC(8,2)`), `overdue_balance` (`NUMERIC(18,2)`), `concentration_risk_level` (`LOW`/`MEDIUM`/`HIGH`/`CRITICAL`), `evidence_refs` (`JSONB`), `computed_at`.

#### `inventory_snapshots`
- `id`, `business_id` (FK), `as_of_date`, `total_stock_value`, `slow_moving_value`, `dead_stock_value` (`NUMERIC(18,2)`), `turnover_ratio` (`NUMERIC(10,4)`), `dio_days`, `data_source` (`UPLOADED_SKU`, `FINANCIAL_STATEMENT_PROXY`), `details` (`JSONB`), `computed_at`.

#### `stress_signals` *(Business Stress Radar)*
- `id`, `business_id` (FK), `signal_code` (e.g., `LIQUIDITY_RUNWAY_DROP`, `RECEIVABLE_CONCENTRATION_SPIKE`, `EMI_COVERAGE_EROSION`), `severity` (`INFO`, `WATCH`, `WARNING`, `CRITICAL`), `metric_value`, `threshold_value`, `explanation_key` (i18n key), `evidence_refs` (`JSONB`), `status` (`ACTIVE`, `ACKNOWLEDGED`, `RESOLVED`), `detected_at`, `resolved_at`.

### 3.8 `apps.credit` *(Planned — Phase 5–6)*

#### `credit_passports`
- `id`, `business_id` (FK), `version` (INT), `status` (`DRAFT`, `ACTIVE`, `INSUFFICIENT_DATA`, `SUPERSEDED`), `readiness_score` (`NUMERIC(5,2)` NULL when insufficient data), `readiness_band` (`EARLY`, `DEVELOPING`, `STRONG`, `PRIME`, NULL), `engine_version`, `model_version` (NULL if pure deterministic), `data_completeness_score`, `summary_payload` (`JSONB`), `valid_until`, `generated_at`.
- Unique: `(business_id, version)`

#### `credit_factors` *(explainability)*
- `id`, `passport_id` (FK → `credit_passports`), `factor_code`, `dimension` (`CASHFLOW`, `REPAYMENT`, `CONCENTRATION`, `WORKING_CAPITAL`, `DOCUMENTATION`, `PROFITABILITY`), `weight` (`NUMERIC(6,4)`), `raw_score` (`NUMERIC(5,2)`), `weighted_contribution` (`NUMERIC(6,2)`), `impact_direction` (`POSITIVE`, `NEUTRAL`, `NEGATIVE`), `explanation_key`, `evidence_refs` (`JSONB`).

#### `risk_indicators` *(Default Risk Indicators)*
- `id`, `business_id` (FK), `passport_id` (NULL FK), `indicator_code`, `severity`, `probability_band` (categorical, never fake exact %), `explanation_key`, `evidence_refs` (`JSONB`), `engine_version`, `model_version`, `detected_at`, `status`.

#### `improvement_roadmap_items` & `growth_advisories`
- `improvement_roadmap_items`: `id`, `passport_id` (FK), `business_id` (FK), `target_factor_code`, `action_key`, `estimated_score_impact_min`, `estimated_score_impact_max`, `priority_rank`, `status` (`RECOMMENDED`, `IN_PROGRESS`, `COMPLETED`, `DISMISSED`), `due_date`, timestamps.
- `growth_advisories`: `id`, `business_id` (FK), `advisory_type`, `title_key`, `rationale_params` (`JSONB`), `evidence_refs` (`JSONB`), `status`, `generated_at`.

### 3.9 `apps.simulations` *(Planned — Phase 6)*

#### `digital_twin_snapshots`
- `id`, `business_id` (FK), `baseline_as_of_date`, `source_health_assessment_id` (NULL FK), `source_working_capital_id` (NULL FK), `state_parameters` (`JSONB` — baseline revenue, margins, fixed/variable costs, DSO/DPO/DIO, debt schedule as stringified decimals), `engine_version`, `created_at`.

#### `scenario_simulations` *(What-if Simulator)*
- `id`, `business_id` (FK), `digital_twin_id` (FK), `created_by_id` (FK), `name`, `scenario_type` (`PRICE_CHANGE`, `REVENUE_SHOCK`, `NEW_LOAN`, `RECEIVABLE_DELAY`, `COST_REDUCTION`, `INVENTORY_CLEARANCE`, `CUSTOM`), `assumptions` (`JSONB`), `baseline_outputs` (`JSONB`), `simulated_outputs` (`JSONB`), `delta_summary` (`JSONB`), `horizon_days`, `engine_version`, `created_at`.

#### `rescue_action_plans` *(Cashflow Rescue Engine)*
- `id`, `business_id` (FK), `trigger_stress_signal_id` (NULL FK), `projected_cash_gap` (`NUMERIC(18,2)`), `actions` (`JSONB` ranked list with recoverable amount, time-to-cash, effort, evidence IDs), `status`, `generated_at`.

### 3.10 `apps.lender` *(Planned — Phase 7)*

#### `lender_cases`
- `id`, `lender_org_id` (FK), `business_id` (FK), `access_grant_id` (FK → `lender_access_grants`), `assigned_to_id` (NULL FK → `users`), `reference_code` (UNIQUE), `status` (`OPEN`, `UNDER_REVIEW`, `EVIDENCE_REQUESTED`, `DECIDED`, `CLOSED`), `requested_amount` (`NUMERIC(18,2) NULL`), timestamps.

#### `investigation_notes` *(private to lender org — never returned to MSME owner)*
- `id`, `case_id` (FK), `author_id` (FK), `body`, `evidence_refs` (`JSONB`), `created_at`, `updated_at`.

#### `evidence_requests`
- `id`, `case_id` (FK), `business_id` (FK), `requested_by_id` (FK), `document_category`, `message`, `due_date`, `status` (`OPEN`, `SUBMITTED`, `ACCEPTED`, `REJECTED`), `linked_upload_id` (NULL FK), timestamps.

#### `lender_review_decisions`
- `id`, `case_id` (FK), `decided_by_id` (FK), `outcome` (`APPROVED`, `CONDITIONALLY_APPROVED`, `DECLINED`, `WITHDRAWN`), `rationale`, `passport_snapshot_id` (FK → `credit_passports`), `decided_at`.

### 3.11 `apps.notifications` *(Planned — Phase 2+)*

#### `notifications`
- `id`, `user_id` (FK), `business_id` (NULL FK), `category` (`ALERT_FINANCIAL`, `INVOICE_OVERDUE`, `CREDIT_CHANGE`, `CASHFLOW_RISK`, `LENDER_ACTIVITY`, `SYSTEM`), `severity` (`INFO`, `WARNING`, `CRITICAL`)
- `template_key` (VARCHAR(120), e.g., `invoice.overdue.reminder`), `template_params` (`JSONB` — localized at render time or stored locale snapshot)
- `deep_link_route` (VARCHAR(255)), `read_at` (`TIMESTAMPTZ NULL`), `created_at`
- Index: `(user_id, read_at, created_at DESC)`

#### `notification_preferences`
- `id`, `user_id` (FK), `category`, `in_app_enabled`, `email_enabled`, `push_enabled`, `quiet_hours_start`, `quiet_hours_end`, `updated_at`. Unique `(user_id, category)`.

#### `notification_delivery_attempts`
- `id`, `notification_id` (FK), `channel` (`IN_APP`, `EMAIL`, `PUSH`), `status` (`QUEUED`, `SENT`, `DELIVERED`, `FAILED`), `provider_message_id`, `attempt_count`, `last_error`, `sent_at`, `created_at`.

#### `push_device_tokens` *(Future mobile phase)*
- `id`, `user_id` (FK), `platform` (`ANDROID`, `IOS`), `token`, `is_active`, `last_seen_at`, `created_at`.

---

## 4. Indexing, Partitioning & Retention Strategy

- **Tenant-first composite indexes**: Lead indexes with `business_id` (e.g., `(business_id, transaction_date DESC)`, `(business_id, status, due_date)`) so PostgreSQL keeps tenant scans narrow and fast.
- **High-volume table growth**: Plan yearly/monthly range partitioning for `bank_transactions` and `audit_logs` only when rows exceed ~10–20M; avoid premature partitioning complexity in Phases 1–4.
- **Retention**: Financial records, credit passport snapshots, and audit logs follow configurable statutory retention (commonly 7–8 years for Indian business/accounting records). Raw uploaded PII artifacts support crypto-shredding/deletion per DPDP erasure workflows where legally permitted.
- **Migrations**: Strictly forward-only Django migrations committed to git. Production migrations run before web traffic switchover using expand-and-contract patterns for breaking column changes.
