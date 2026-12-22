# MSME360 — Business Command Centre & Visualization Design

> **Phase 3 & Phase 11 deliverable** · Screen: `/dashboard` (`DashboardPage`) & `src/components/charts/`

---

## 1. Visual Design Direction

- **Navigation**: Deep slate/navy sidebar (`#0B1628`) with collapsible desktop mode, mobile slide-over drawer, and footer user profile + logout controls.
- **Workspace**: Clean light surface (`#F5F7FA` canvas, `#FFFFFF` cards, `#DDE3EA` 1px borders).
- **Semantic Accents**:
  - Primary FinTech teal-blue (`#0F5F73`)
  - Positive financial deltas (`#15803D`)
  - Warnings / partially paid / overdue notices (`#B45309`)
  - Critical risk / outflows / overdue exposure (`#B91C1C`)
- **Typography**: `Inter` + `Noto Sans Devanagari` with `tabular-nums` on all currency figures.
- **Formatting**: INR (`₹`) currency formatting via `formatCurrencyFull` / `formatCurrencyCompact` (`en-IN` locale) and localized dates via `formatDate` / `formatTimestamp`.

---

## 2. Dashboard Structure (`DashboardPage`)

1. **Header Bar**: Business name, industry, platform code, data availability badge (`Records loaded` / `Partial records` / `No financial records yet`), last updated timestamp, `DateRangeSelector` (`30d` / `90d` / `180d` / `all`), and manual Refresh button.
2. **Error Banner**: Top-level `ErrorState` banner with retry action whenever any dashboard API query fails (`401`, `403`, `404`, `500`, or network error).
3. **Row 1 — Core Financial KPI Cards (3×2 desktop, 2×3 tablet, 1 mobile)**:
   - **Total Revenue** *(server total of all operating credits in the period)*
   - **Total Expenses** *(server total of all operating debits in the period)*
   - **Net Profit** *(revenue minus expenses from the server, labeled operating surplus/deficit)*
   - **Available Cash Balance** *(honestly unavailable — requires verified opening bank balance API)*
   - **Outstanding Receivables** *(live from open `CUSTOMER_INVOICE` records)*
   - **Outstanding Payables** *(live from open `SUPPLIER_INVOICE` records)*
   - Every KPI card supports loading skeletons, error/unavailable state with retry, tooltip explanation, and link to supporting records where implemented.
4. **Row 2 — Business Overview (`BusinessOverviewCard`)**:
   - Displays business name, platform code, business type, industry, registration details (`registration_type`, `gstin`, masked `pan_masked`), location, and reliably calculated profile completion percentage (`calculateBusinessProfileCompletion`).
   - Direct link to existing `/business-profile` management route.
5. **Row 3 — Financial Overview**:
   - `RevenueVsExpensesChart` (Recharts `ComposedChart`: Revenue bars + Expense trend line)
   - **Cash-Flow Summary** panel (Total Cash Inflows, Total Cash Outflows, Net Period Cash Flow)
   - `CashInflowOutflowChart` (grouped monthly bar chart)
   - `ExpenseBreakdownChart` (horizontal bar chart grouping operating debits by category)
6. **Row 4 — Invoices, Receivables & Exposure**:
   - `InvoicePaymentStatusChart` (Paid, Partially Paid, Overdue, Unpaid Not Due)
   - `ReceivablesAgeingChart` (Not yet due, 1–30, 31–60, 61–90, 90+ days overdue)
   - `CustomerExposureChart` (outstanding exposure by customer; clicking navigates to `/invoices?customer=<id>`)
7. **Row 5 — Operational Activity & Alerts**:
   - Recent 5 financial transactions (with loading, error, and empty states)
   - Real alerts (unread backend notifications, overdue invoice count, low-stock SKU count)
8. **Row 6 — Future Intelligence Visualization Slots *(honest placeholders)***:
   - Working Capital Requirement, Financial Health Score, and Credit Passport cards
   - `CashBalanceTrendChart` (requires verified opening balance)
   - `FinancialHealthBreakdownChart` (component scores from `/analytics/financial-health/`)
   - `ForecastScenarioChart` (awaiting forecasting & Digital Twin APIs)

---

## 3. API Integration

### Endpoints Consumed
All requests flow through the existing centralized Axios client (`src/api/client.ts`) with JWT Bearer auth, automatic token refresh, error normalization, and `AbortSignal` support:
- `GET /api/v1/businesses/` (via `BusinessProvider` / `useBusiness`)
- `GET /api/v1/businesses/{businessId}/cashflow/summary/?period=`
- `GET /api/v1/businesses/{businessId}/cashflow/trends/?period=&granularity=monthly`
- `GET /api/v1/businesses/{businessId}/cashflow/categories/?period=`
- `GET /api/v1/businesses/{businessId}/receivables/summary/` and `/payables/summary/`
- `GET /api/v1/businesses/{businessId}/transactions/?page=1&page_size=5` (recent activity rows only)
- `GET /api/v1/businesses/{businessId}/inventory/?page=1`
- `GET /api/v1/notifications/?page=1`

### Missing Backend API Requirements (Documented in `src/api/dashboard.ts`)
- `GET /api/v1/businesses/{businessId}/analytics/cash-flow/forecasts/` — Verified opening cash balance, historical cash balance trend, and forward cash-flow forecasts.

Until Phase 19 the page added up the first 100 transactions and invoices in the browser. Now the totals come from the server, see the aggregation contract in [CASHFLOW_WORKING_CAPITAL.md](./CASHFLOW_WORKING_CAPITAL.md).

> **Important:** Zero financial values are fabricated on the frontend. Empty businesses display clear empty states until real records (or Phase 12 seeded demo data) are present.

---

## 4. Components & Services Introduced (Phase 11)

- `frontend/src/api/dashboard.ts` — Dashboard snapshot service, missing API contract registry, and `calculateBusinessProfileCompletion`.
- `frontend/src/components/charts/ExpenseBreakdownChart.tsx` — Recharts horizontal category breakdown chart for operating expenses.
- `frontend/src/components/dashboard/BusinessOverviewCard.tsx` — Business identity, registration, location, and profile completion card.
- Updated `frontend/src/components/dashboard/MetricCard.tsx` — Added error/unavailable state with inline retry support.
- Updated `frontend/src/components/layout/Sidebar.tsx` — Added user profile summary and logout button footer.
- Updated `frontend/src/features/dashboard/adapters.ts` — Added `netProfit`, `buildPayablesSummary`, and `buildExpenseBreakdown`.
- Updated `frontend/src/features/dashboard/DashboardPage.tsx` — Integrated 6 core KPIs, top-level error banner, business overview, expense breakdown, and refined responsive layout.

---

## 5. Implemented vs. Placeholder Status

| Feature | Status |
| --- | --- |
| App shell, collapsible sidebar, mobile drawer, header, logout | Implemented |
| Business overview & profile completion calculation | Implemented |
| Revenue, Expenses, Net Profit, Receivables, Payables KPIs (server totals over all records) | Implemented |
| Available Cash Balance KPI | Placeholder (requires opening balance API) |
| Revenue vs Expenses, Cash Inflow/Outflow, Expense Breakdown charts | Implemented (empty state when no records) |
| Invoice Status, Receivables Ageing, Customer Exposure charts | Implemented (empty state when no records) |
| Recent Activity & Live Notifications/Operational Alerts | Implemented |
| Working Capital, Forecasts, Digital Twin | Placeholder (awaiting backend APIs) |

---

## 6. Running & Testing

```bash
cd frontend
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

Phase 11 tests live in `frontend/src/test/phase11.test.tsx`.
