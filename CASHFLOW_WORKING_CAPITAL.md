# MSME360 — Cash-flow & Working-capital Intelligence (Phase 16)

Server-side Django ORM aggregation module providing complete, business-scoped cash-flow, receivables, payables, working-capital, and rule-based risk indicators across all recorded financial data (including datasets exceeding 100 transactions).

---

## 1. Calculation Rules & Double-Counting Prevention

- **Source of Truth:** Cash-flow inflows/outflows are aggregated strictly from `FinancialTransaction` rows (excluding `reconciliation_status='EXCLUDED'`).
- **No Double Counting:** `InvoicePayment` records are never summed on top of `FinancialTransaction` rows.
- **Cash vs. Operating Profit:**
  - `total_inflows`: all `CREDIT` transactions
  - `total_outflows`: all `DEBIT` transactions
  - `net_cash_movement`: `total_inflows − total_outflows`
  - `total_revenue` / `total_expenses`: excludes non-operating types (`LOAN_DISBURSEMENT`, `OWNER_CONTRIBUTION`, `OWNER_DRAW`, `BANK_TRANSFER`).
- **Opening Cash Balance:** Returns `available_cash_balance = null` until verified bank opening balances are implemented.
- **Zero Division Protection:** Percentage changes return `null` when the previous period total is `0.00`.

---

## 2. Receivables & Payables Ageing

Both `CUSTOMER_INVOICE` (receivables) and `SUPPLIER_INVOICE` (payables) exclude `CANCELLED` invoices and compute ageing strictly from `due_date` and actual `outstanding_amount` on open (non-`PAID`) invoices:

- `Not yet due` (`diff_days <= 0`)
- `1–30 days`
- `31–60 days`
- `61–90 days`
- `90+ days`

---

## 3. Working-Capital Metrics & Unavailable Items

- **Available:** `receivables`, `payables`, and `inventory_value_at_cost` (computed via `Sum(current_stock_quantity * unit_cost)` for active SKUs with explicit `unit_cost`).
- **Explicitly Unavailable (`null`):**
  - `available_cash` — opening bank balance is not verified.
  - `current_loan_portion` — loans store total outstanding principal without separating the 12-month current portion.
  - `net_working_capital` — requires both verified cash and current liabilities.

---

## 4. API Endpoints (Business-Scoped)

All mounted under `/api/v1/businesses/{businessId}/`:

- `GET /cashflow/summary/` (`?period=7d|30d|90d|180d|current_month|previous_month|all|custom&date_from=&date_to=`)
- `GET /cashflow/trends/` (auto-granularity: `daily` ≤ 31d, `weekly` ≤ 120d, `monthly` > 120d)
- `GET /cashflow/categories/`
- `GET /cashflow/indicators/`
- `GET /receivables/summary/` & `GET /receivables/ageing/`
- `GET /payables/summary/` & `GET /payables/ageing/`
- `GET /working-capital/summary/`

---

## 5. Risk Indicators (Rule-Based, Non-AI)

- `NEGATIVE_NET_CASH_FLOW` (`CRITICAL`)
- `HIGH_OVERDUE_RECEIVABLES` (`WARNING` / `CRITICAL` when overdue ≥ 25% / ≥ 50% of inflows)
- `HIGH_SUPPLIER_PAYABLES` (`WARNING` when payables exceed period inflows)
- `CUSTOMER_CONCENTRATION_RISK` (`WARNING` when top customer ≥ 40% of receivables)
- `OUTFLOW_INCREASE` (`INFO` when outflows rise ≥ 20% vs previous period)
