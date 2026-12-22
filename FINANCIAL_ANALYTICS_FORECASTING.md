# MSME360 — Financial Analytics & Forecasting (Phase 17)

Historical financial performance analytics and transparent, explainable statistical forecasting built on top of Phase 16's server-side ORM aggregations.

---

## 1. Financial Metrics & Rules

- **Revenue / Expenses:** Reuses Phase 16 `get_cashflow_summary` (excludes `reconciliation_status='EXCLUDED'` and non-operating types).
- **Gross Profit:** Explicitly `null` (**Unavailable**) because COGS is not separately modeled.
- **Net Operating Profit:** `total_revenue − total_expenses` (distinct from net cash movement).
- **Profit Margin:** `(net_profit / total_revenue) × 100` (`null` if revenue is `0`).
- **Date Windows:** `30d`, `90d`, `6m`, `12m`, `current_fy` (Indian FY: Apr 1–Mar 31), `previous_fy`, and `custom`.
- **Average per month:** total divided by `average_months`, the length of the period in calendar months.
  - A part month counts by its days. 24 September to 22 December is 7/30 + 1 + 1 + 22/31 = 2.94 months.
  - It is rounded to 2 decimals before dividing, so the figure on screen can be checked by hand.
  - Months inside the period with no records still count. Months before the first record and days after today do not.
  - A period shorter than one month counts as 1, so a few days are never scaled up. The last 30 days is therefore 1 month.
- **`granularity`:** `monthly_series` has daily, weekly or monthly rows depending on the length of the period. The rows are only for the chart and are not used as the divisor. `months_with_data` always counts calendar months.
- **Expense categories:** use the same rule as total expenses, so they add up to it. Loan repayments are included, owner draws and bank transfers are not. The page shows the 6 largest and adds the rest as "Other".
- **Customers and suppliers:** linked totals cover every party, the lists show the top 10.

---

## 2. Forecasting Methodology

- **Minimum History:** Requires **≥ 3 monthly observations**. Below that threshold returns `status="INSUFFICIENT_DATA"` with empty `forecast: []`.
- **Algorithms:**
  - `3–5 months`: **Weighted Moving Average (WMA)** over the most recent 3 months.
  - `≥ 6 months`: **Dampened Linear Trend + WMA** (`slope × 0.5` conservative dampening).
- **Horizons:** `30d` (1 mo), `60d` (2 mo), `90d` (3 mo), `6m` / `180d` (6 mo).
- **Forecast Range:** `±(0.8 + 0.15 × step) × historical_std_dev`, clamped `≥ 0` for revenue/inflows/outflows.
- **Cash-flow Forecast:** Projects **projected net cash movement** (never claims to predict an absolute bank balance when opening cash is unavailable).

---

## 3. Confidence Classification & Backtest Evaluation

- `INSUFFICIENT_DATA`: `< 3` months.
- `LOW`: `3–5` months or coefficient of variation `CV ≥ 0.45`.
- `MODERATE`: `6–9` months or `0.25 ≤ CV < 0.45`.
- `HIGHER`: `≥ 10` months and `CV < 0.25`.
- **Accuracy Endpoint:** Rolling 1-step-ahead backtest computing **MAE** when `≥ 4` monthly observations exist.

---

## 4. API Endpoints (Business-Scoped under `/api/v1/businesses/{businessId}/`)

- `GET /analytics/overview/`
- `GET /analytics/revenue/`
- `GET /analytics/expenses/`
- `GET /analytics/customers/`
- `GET /analytics/suppliers/`
- `GET /analytics/forecast/revenue/?horizon=30d|60d|90d|6m`
- `GET /analytics/forecast/cashflow/?horizon=30d|60d|90d|6m`
- `GET /analytics/forecast/accuracy/`
