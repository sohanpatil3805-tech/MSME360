# MSME360 — Business Command Centre & Visualization Design

> **Phase 3 deliverable** · Screen: `/` (`DashboardPage`) & `src/components/charts/`

---

## 1. Visual Design Direction

- **Navigation**: Deep slate/navy sidebar (`#0B1628`) for clear visual hierarchy and low glare.
- **Workspace**: Clean light surface (`#F5F7FA` canvas, `#FFFFFF` cards, `#DDE3EA` 1px borders).
- **Semantic Accents**:
  - Primary FinTech teal-blue (`#0F5F73`)
  - Positive financial deltas (`#15803D`)
  - Warnings / partially paid / overdue notices (`#B45309`)
  - Critical risk / outflows / overdue exposure (`#B91C1C`)
- **Typography**: `Inter` + `Noto Sans Devanagari` with `tabular-nums` on all currency figures.

---

## 2. Business Command Centre Layout (`DashboardPage`)

1. **Header Bar**: Business name, industry, platform code, data availability badge (`Records loaded` / `Partial records` / `No financial records yet`), last updated timestamp, `DateRangeSelector` (`30d` / `90d` / `180d` / `all`), and manual Refresh button.
2. **Row 1 — KPI Grid (4 columns desktop, 2 tablet, 1 mobile)**:
   - *Active from loaded ledger/invoice records*: **Total Revenue**, **Total Expenses**, **Net Cash Flow**, **Outstanding Receivables** (each with tooltip, record count sublabel, and link to supporting records; shows `—` when empty).
   - *Honest pending intelligence cards*: **Available Cash** (notes opening balance is never assumed zero), **Working Capital Requirement**, **Financial Health Score**, **Credit Readiness Score**.
3. **Row 2 — Revenue vs. Expenses + Cash-Flow Summary & Inflow/Outflow**:
   - `RevenueVsExpensesChart` (Recharts `ComposedChart`: Revenue bars + Expense trend line)
   - `Cash-Flow Summary` panel (Total Inflows, Total Outflows, Net Period Flow)
   - `CashInflowOutflowChart` (Grouped bar chart with Net Cash Flow inside custom tooltip)
   - `InvoicePaymentStatusChart` (Mutually exclusive Paid, Partially Paid, Overdue, Unpaid Not Due bar chart)
4. **Row 3 — Receivables & Exposure**:
   - `ReceivablesAgeingChart` (Horizontal bar chart: Not yet due, 1–30, 31–60, 61–90, 90+ days overdue)
   - `CustomerExposureChart` (Horizontal bar chart distinguishing outstanding exposure from total billed; clicking a bar navigates to `/invoices?customer=<id>`)
5. **Row 4 — Operational Activity & Alerts**:
   - Recent 5 financial transactions
   - Real alerts (unread backend notifications + overdue invoice count + low-stock SKU count)
6. **Row 5 — Future Intelligence Visualization Slots**:
   - `CashBalanceTrendChart` (Area chart with zero-cash reference line — empty until opening balance API exists)
   - `FinancialHealthBreakdownChart` (Horizontal 0–100 score dimension chart — empty until Phase 4)
   - `ForecastScenarioChart` (Historical + Forecast + Uncertainty band + Scenario delta + Zero-cash line — empty until Phases 4–7)

---

## 3. Chart Data & Currency Formatting Rules

- All INR axes use compact Lakh (`L`) / Crore (`Cr`) formatting via `formatCurrencyCompact`; tooltips always display exact full `₹` values via `formatCurrencyFull`.
- No random numbers are ever generated inside chart rendering.
- Dashboard aggregations in Phase 3 (`src/features/dashboard/adapters.ts`) strictly summarize **loaded ledger/invoice records** (up to 100 rows per page) and are explicitly labeled as such until Phase 4 server-side aggregate endpoints replace client-side grouping.
