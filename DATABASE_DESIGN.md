# MSME360 — Database Design

> **Phase 2 deliverable** · Primary RDBMS: **Neon PostgreSQL** (Django ORM + `psycopg`)
> Monetary columns: `NUMERIC(18, 2)` (`DecimalField(max_digits=18, decimal_places=2)`)
> Inventory quantities & unit prices: `NUMERIC(18, 4)` · Interest rates: `NUMERIC(7, 4)`
> Primary keys: **UUIDv4** (`UUIDModel`) across all domain entities to prevent tenant ID enumeration.

---

## 1. Design Conventions

1. **Base abstract models (`apps.core.models`)**:
   - `UUIDModel`: `id UUID PRIMARY KEY`
   - `TimeStampedModel`: `created_at TIMESTAMPTZ NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL`
2. **Monetary & numeric precision**:
   - All financial amounts use `DecimalField` (`NUMERIC(18,2)` or `NUMERIC(18,4)`); floating-point fields are prohibited.
   - Nullable monetary/rate/date fields (`tax_amount`, `unit_cost`, `selling_price`, `reorder_threshold`, `principal_amount`, `outstanding_amount`, `interest_rate`, `emi_amount`) distinguish **missing/unknown data** (`NULL`) from **explicit zero** (`0.00`).
3. **Referential integrity & deletion rules**:
   - Core financial records (`BusinessMembership`, `BusinessAccessGrant`, `FinancialDataSource`, `FinancialTransaction`, `Customer`, `Supplier`, `Invoice`, `InvoicePayment`, `InventoryItem`, `InventoryMovement`, `LoanLiability`) use `ON DELETE PROTECT` on `business` and financial parent keys to protect audit trails.
4. **Security & privacy**:
   - `users.password` uses Argon2 (`Argon2PasswordHasher` primary).
   - `businesses` never stores plaintext PAN — only `pan_masked` (display) and `pan_hash` (keyed HMAC-SHA256 for dedupe).
   - `financial_data_sources.file_storage_ref` forbids public `http://`/`https://` URLs.

---

## 2. Phase 2 Implemented Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ BUSINESS_MEMBERSHIPS : holds
    BUSINESSES ||--o{ BUSINESS_MEMBERSHIPS : has
    USERS ||--o{ BUSINESS_ACCESS_GRANTS : receives
    BUSINESSES ||--o{ BUSINESS_ACCESS_GRANTS : grants

    BUSINESSES ||--o{ FINANCIAL_DATA_SOURCES : owns
    USERS ||--o{ FINANCIAL_DATA_SOURCES : uploads

    BUSINESSES ||--o{ CUSTOMERS : serves
    BUSINESSES ||--o{ SUPPLIERS : buys_from
    BUSINESSES ||--o{ INVOICES : issues_or_receives
    CUSTOMERS ||--o{ INVOICES : billed_to
    SUPPLIERS ||--o{ INVOICES : billed_from
    FINANCIAL_DATA_SOURCES ||--o{ INVOICES : originates
    INVOICES ||--o{ INVOICE_PAYMENTS : settled_by

    BUSINESSES ||--o{ FINANCIAL_TRANSACTIONS : records
    FINANCIAL_DATA_SOURCES ||--o{ FINANCIAL_TRANSACTIONS : originates
    CUSTOMERS ||--o{ FINANCIAL_TRANSACTIONS : linked_customer
    SUPPLIERS ||--o{ FINANCIAL_TRANSACTIONS : linked_supplier
    FINANCIAL_TRANSACTIONS ||--o{ INVOICE_PAYMENTS : reconciles

    BUSINESSES ||--o{ INVENTORY_ITEMS : stocks
    INVENTORY_ITEMS ||--o{ INVENTORY_MOVEMENTS : tracks
    FINANCIAL_DATA_SOURCES ||--o{ INVENTORY_MOVEMENTS : originates

    BUSINESSES ||--o{ LOAN_LIABILITIES : owes
    FINANCIAL_DATA_SOURCES ||--o{ LOAN_LIABILITIES : originates

    USERS ||--o{ NOTIFICATIONS : receives
    BUSINESSES ||--o{ NOTIFICATIONS : scopes
    USERS ||--|| NOTIFICATION_PREFERENCES : configures
    USERS ||--o{ PUSH_DEVICE_TOKENS : registers
    USERS ||--o{ AUDIT_LOGS : actor
```

---

## 3. Implemented Tables (Phase 2)

### 3.1 `apps.accounts`

#### `users`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | UUID | PK |
| `email` | VARCHAR(254) | UNIQUE, normalized lowercase, `USERNAME_FIELD` |
| `first_name` | VARCHAR(75) | Blank allowed |
| `last_name` | VARCHAR(75) | Blank allowed |
| `phone_number` | VARCHAR(20) | NULL, partial UNIQUE on non-empty values |
| `password` | VARCHAR(128) | Argon2 hash managed by Django |
| `role` | VARCHAR(20) | `MSME_OWNER` \| `LENDER` \| `ADMIN`, indexed |
| `preferred_language` | VARCHAR(5) | `en` \| `mr` \| `hi` (default `en`) |
| `account_status` | VARCHAR(24) | `ACTIVE` \| `PENDING_VERIFICATION` \| `SUSPENDED` \| `DEACTIVATED`, indexed |
| `is_active`, `is_staff`, `is_superuser`, `mfa_enabled` | BOOLEAN | Access flags |
| `email_verified_at`, `last_login` | TIMESTAMPTZ | Nullable |
| `created_at`, `updated_at` | TIMESTAMPTZ | Indexed `created_at` |

*(SimpleJWT `token_blacklist` tables `token_blacklist_outstandingtoken` and `token_blacklist_blacklistedtoken` are also migrated for logout/rotation invalidation.)*

---

### 3.2 `apps.businesses`

#### `businesses`
| Column | Type | Constraints / Notes |
| --- | --- | --- |
| `id` | UUID | PK |
| `business_name` | VARCHAR(200) | Indexed (`biz_name_idx`) |
| `business_code` | VARCHAR(32) | UNIQUE immutable platform identifier (`MSME-XXXXXXXXXX`) |
| `business_type` | VARCHAR(32) | `SOLE_PROPRIETORSHIP`, `PARTNERSHIP`, `LLP`, `PRIVATE_LIMITED`, `PUBLIC_LIMITED`, `OPC`, `HUF`, `COOPERATIVE`, `UNREGISTERED`, `OTHER` |
| `industry` | VARCHAR(32) | `MANUFACTURING`, `RETAIL_TRADE`, `WHOLESALE_TRADE`, `SERVICES`, `LOGISTICS`, `AGRI_FOOD`, `TEXTILES`, `TECH_IT`, `CONSTRUCTION`, `HEALTHCARE`, `OTHER` |
| `registration_type` | VARCHAR(32) | `UDYAM`, `GST_REGISTERED`, `SHOPS_AND_ESTABLISHMENT`, `MCA_REGISTERED`, `UNREGISTERED`, `OTHER` |
| `gstin` | VARCHAR(15) | NULL, optional, partial UNIQUE on non-empty values |
| `pan_masked` | VARCHAR(10) | Masked display value (`******234M`), optional |
| `pan_hash` | VARCHAR(64) | Keyed HMAC-SHA256 digest, indexed (plaintext PAN never stored) |
| `address`, `city`, `state`, `pincode`, `country` | TEXT / VARCHAR | `country` defaults to `'India'` |
| `establishment_date` | DATE | NULL (optional) |
| `annual_turnover_range`, `employee_count_range` | VARCHAR | Optional range enums (`UNDISCLOSED` default) |
| `preferred_currency` | VARCHAR(3) | Default `'INR'` |
| `is_active` | BOOLEAN | Default `true`, indexed |
| `created_by_id` | UUID | NULL FK → `users.id` (`SET_NULL`) |
| `created_at`, `updated_at` | TIMESTAMPTZ | NOT NULL |

---

### 3.3 `apps.memberships`

#### `business_memberships`
- `id` (UUID PK), `business_id` (FK → `businesses`, `PROTECT`), `user_id` (FK → `users`, `CASCADE`)
- `role`: `OWNER` \| `MANAGER` \| `STAFF`
- `status`: `ACTIVE` \| `INVITED` \| `SUSPENDED` \| `REVOKED`
- `invited_by_id` (NULL FK → `users`), `created_at`, `updated_at`
- Constraints & indexes: UNIQUE `(business_id, user_id)`, indexes `(user_id, status)` and `(business_id, role, status)`.

#### `business_access_grants` *(Explicit Consent Model)*
- `id` (UUID PK), `business_id` (FK `PROTECT`), `recipient_id` (FK → `users`, `PROTECT`), `granted_by_id` (FK → `users`, `PROTECT`)
- `permission_scope` (JSONB list of `BUSINESS_PROFILE`, `DATA_SOURCES`, `FINANCIAL_TRANSACTIONS`, `INVOICES`, `INVENTORY`, `LOANS`)
- `purpose` (TEXT), `granted_at` (TIMESTAMPTZ), `expires_at` (TIMESTAMPTZ, indexed), `revoked_at` (NULL TIMESTAMPTZ), `revoked_by_id` (NULL FK), `status` (`ACTIVE`, `EXPIRED`, `REVOKED`)
- Constraint: CHECK `expires_at > granted_at`; index `(recipient_id, business_id, status)`.

---

### 3.4 `apps.financial_data`

#### `financial_data_sources`
- `id`, `business_id` (FK `PROTECT`), `source_type` (`BANK_STATEMENT`, `SALES_RECORD`, `CUSTOMER_INVOICE`, `SUPPLIER_INVOICE`, `INVENTORY_RECORD`, `EXPENSE_RECORD`, `LOAN_RECORD`, `OTHER`)
- `original_filename`, `file_storage_ref` (private key; rejects `http://`/`https://`), `file_checksum_sha256` (indexed)
- `uploaded_at`, `processing_status` (`PENDING`, `VALIDATING`, `PROCESSED`, `PARTIAL`, `FAILED`), `processing_error`
- `reporting_period_start`, `reporting_period_end` (CHECK `end >= start`), `reporting_period_label`, `uploaded_by_id` (FK `PROTECT`), `created_at`, `updated_at`.

#### `financial_transactions`
- `id`, `business_id` (FK `PROTECT`), `external_reference`, `idempotency_key`
- `transaction_date` (indexed), `description`, `transaction_type` (`SALES`, `PURCHASE`, `EXPENSE`, `PAYROLL`, `TAX`, `LOAN_REPAYMENT`, `LOAN_DISBURSEMENT`, `OWNER_CONTRIBUTION`, `OWNER_DRAW`, `BANK_TRANSFER`, `REFUND`, `OTHER`)
- `category` (indexed), `amount` (`NUMERIC(18,2)`, CHECK `amount > 0`), `currency` (`CHAR(3)`), `direction` (`DEBIT`, `CREDIT`)
- `counterparty`, `customer_id` (NULL FK), `supplier_id` (NULL FK), `data_source_id` (NULL FK)
- `reconciliation_status` (`UNRECONCILED`, `PARTIALLY_RECONCILED`, `RECONCILED`, `EXCLUDED`), `created_at`, `updated_at`
- Duplicate guards: partial UNIQUE `(business_id, idempotency_key)` and partial UNIQUE `(business_id, external_reference, transaction_date, amount, direction)`.
- Indexes: `(business_id, -transaction_date)`, `(business_id, transaction_type)`, `(business_id, category)`, `(business_id, reconciliation_status)`.

#### `inventory_items` & `inventory_movements`
- `inventory_items`: `id`, `business_id` (FK `PROTECT`), `name`, `sku`, `unit_of_measurement`, `current_stock_quantity` (`NUMERIC(18,4)`, CHECK `>= 0`), nullable `unit_cost`, `selling_price`, `reorder_threshold` (`NUMERIC(18,4)`), `currency`, `is_active`, timestamps. UNIQUE `(business_id, sku)`.
- `inventory_movements`: `id`, `business_id` (FK `PROTECT`), `item_id` (FK `PROTECT`), `movement_type` (`PURCHASE`, `SALE`, `ADJUSTMENT`, `RETURN`), `quantity_delta` (`NUMERIC(18,4)`, CHECK `!= 0`), `quantity_after` (`NUMERIC(18,4)`, CHECK `>= 0`), `unit_cost_at_movement`, `reference_note`, `data_source_id` (NULL FK), `occurred_at`, `recorded_by_id` (NULL FK), `created_at`.

#### `loan_liabilities`
- `id`, `business_id` (FK `PROTECT`), `lender_name`, `loan_type`, nullable `principal_amount`, `outstanding_amount`, `emi_amount` (`NUMERIC(18,2)`), nullable `interest_rate` (`NUMERIC(7,4)`), `repayment_frequency`, `currency`, nullable `start_date`, `maturity_date` (CHECK `maturity_date >= start_date`), `next_payment_date`, `loan_status`, `data_source_id` (NULL FK), `notes`, timestamps.

---

### 3.5 `apps.invoices`

#### `customers` & `suppliers`
- `customers`: `id`, `business_id` (FK `PROTECT`), `name`, `customer_identifier`, `contact_email`, `contact_phone`, `industry_or_category`, `notes`, `is_active`, timestamps. Partial UNIQUE `(business_id, customer_identifier)`.
- `suppliers`: `id`, `business_id` (FK `PROTECT`), `name`, `supplier_identifier`, `contact_email`, `contact_phone`, `category`, `notes`, `is_active`, timestamps. Partial UNIQUE `(business_id, supplier_identifier)`.

#### `invoices` & `invoice_payments`
- `invoices`: `id`, `business_id` (FK `PROTECT`), `invoice_number`, `invoice_type` (`CUSTOMER_INVOICE`, `SUPPLIER_INVOICE`), `customer_id` (NULL FK `PROTECT`), `supplier_id` (NULL FK `PROTECT`), `issue_date`, `due_date` (CHECK `due_date >= issue_date`), `total_amount` (CHECK `> 0`), `amount_paid` (CHECK `>= 0`), `outstanding_amount` (CHECK `>= 0`), nullable `tax_amount` (`>= 0`), `currency`, `payment_status` (`UNPAID`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `CANCELLED`, `DISPUTED`), `data_source_id` (NULL FK), `notes`, timestamps. UNIQUE `(business_id, invoice_type, invoice_number)`; CHECK `amount_paid <= total_amount`.
- `invoice_payments`: `id`, `business_id` (FK `PROTECT`), `invoice_id` (FK `PROTECT`), `payment_date`, `amount` (`NUMERIC(18,2)`, CHECK `amount > 0`), `payment_reference`, `linked_transaction_id` (NULL FK `SET_NULL`), `recorded_by_id` (NULL FK `SET_NULL`), `notes`, `created_at`.

---

### 3.6 `apps.notifications` & `apps.audit`

- `notifications`: `id`, `user_id` (FK `CASCADE`), `business_id` (NULL FK `CASCADE`), `notification_type`, `title`, `message`, `severity` (`INFO`, `WARNING`, `CRITICAL`), `is_read`, `read_at`, `related_object_type`, `related_object_id`, `delivery_channels` (`JSONB`), `created_at`.
- `notification_preferences`: `id`, `user_id` (1:1 `CASCADE`), `in_app_enabled`, `email_enabled`, `push_enabled`, `financial_alerts_enabled`, `overdue_invoice_alerts_enabled`, `credit_readiness_alerts_enabled`, `cashflow_risk_alerts_enabled`, `preferred_language` (`en`/`mr`/`hi`), `updated_at`.
- `push_device_tokens`: `id`, `user_id` (FK `CASCADE`), `platform` (`ANDROID`/`IOS`/`WEB`), `device_token`, `is_active`, timestamps (future push readiness).
- `audit_logs`: `id`, `actor_id` (NULL FK `SET_NULL`), `actor_role`, `business_id` (UUID indexed), `action` (indexed), `entity_type`, `entity_id`, `request_id`, `ip_address` (`INET`), `user_agent`, `metadata` (`JSONB` redacted), `created_at`.

---

## 4. Planned Future Tables (Phases 3–8)

Reconciliation runs/matches/discrepancies (`Phase 3`), Financial health assessments / Working capital snapshots / Cash flow forecasts / Counterparty risk / Stress signals (`Phase 4–5`), Credit passports / Credit factors / Roadmap / Growth advisories (`Phase 6`), Digital twin & Scenario simulations / Rescue plans (`Phase 7`), and Lender cases / Investigation notes / Evidence requests (`Phase 8`) remain deferred per [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md).
