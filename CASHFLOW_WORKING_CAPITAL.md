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

### Aggregation contract (all modules)

The Dashboard, Cash Flow, Analytics, Financial Health and Credit Passport follow the same rules:

1. A money total is added up in the database from every eligible transaction. It is never added up from a page of list rows.
2. Eligible means: belongs to the business, is not `EXCLUDED`, and is inside the date range (both dates included). Unreconciled rows count.
3. Revenue is all `CREDIT` rows except loan disbursements, owner contributions and bank transfers. Expenses are all `DEBIT` rows except owner draws and bank transfers, so loan repayments are included.
4. `30d`, `90d` and `180d` include today. `all` has no date limit.
5. List endpoints stay paginated (25 rows, at most 100). Page size and top 5 or top 10 lists never change a total.
6. Receivables and payables use every invoice that is not `CANCELLED`.

Two pages can still show different totals when their periods are different:

| Page | Default period |
| --- | --- |
| Dashboard, Cash Flow | All records |
| Analytics | Last 365 days |
| Financial Health, Credit Passport | Last 12 complete months |

For the same dates the totals are equal. `backend/tests/test_phase19_aggregation_consistency.py` checks this with 260 transactions.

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
- `GET /cashflow/trends/` (auto-granularity: `daily` ≤ 31d, `weekly` ≤ 120d, `monthly` > 120d). `granularity=monthly` always gives months, used by the dashboard charts
- `GET /cashflow/categories/` (`inflows`, `outflows`, and `expenses`, which adds up to `total_expenses`). The page chart uses `expenses`. `outflows` is all money out, with owner draws and bank transfers
- `GET /cashflow/indicators/`
- `GET /receivables/summary/` & `GET /receivables/ageing/` (the summary has `billed_by_status` for the invoice status chart)
- `GET /payables/summary/` & `GET /payables/ageing/`
- `GET /working-capital/summary/`

---

## 5. Risk Indicators (Rule-Based, Non-AI)

- `NEGATIVE_NET_CASH_FLOW` (`CRITICAL`)
- `HIGH_OVERDUE_RECEIVABLES` (`WARNING` / `CRITICAL` when overdue ≥ 25% / ≥ 50% of inflows)
- `HIGH_SUPPLIER_PAYABLES` (`WARNING` when payables exceed period inflows)
- `CUSTOMER_CONCENTRATION_RISK` (`WARNING` when top customer ≥ 40% of receivables)
- `OUTFLOW_INCREASE` (`INFO` when outflows rise ≥ 20% vs previous period)
