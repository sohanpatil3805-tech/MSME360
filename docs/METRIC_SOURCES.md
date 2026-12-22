# Where each number comes from

All addresses start with `/api/v1/businesses/{id}/`. The services are in `backend/apps/financial_data/`.

| Number | Records | Service | Address | Shown on |
| --- | --- | --- | --- | --- |
| Revenue, expenses, net cash | Transactions | `cashflow_services.py` | `cashflow/summary/` | Dashboard, Cash Flow |
| Monthly trend | Transactions | `cashflow_services.py` | `cashflow/trends/` | Dashboard, Cash Flow |
| Expense categories | Transactions | `cashflow_services.py` | `cashflow/categories/` | Dashboard, Cash Flow |
| Receivables and ageing | Customer invoices and payments | `cashflow_services.py` | `receivables/summary/` | Dashboard, Cash Flow |
| Payables and ageing | Supplier invoices and payments | `cashflow_services.py` | `payables/summary/` | Dashboard, Cash Flow |
| Working capital | Invoices, stock, loans | `cashflow_services.py` | `working-capital/summary/` | Cash Flow |
| Growth, margin, best months | Transactions | `analytics_services.py` | `analytics/overview/`, `analytics/revenue/` | Analytics |
| Forecast | Transactions of complete months | `analytics_services.py` | `analytics/forecast/cashflow/` | Analytics |
| Health score | Transactions, invoices, loans, data quality | `health_services.py` | `analytics/financial-health/` | Dashboard, Financial Health |
| Credit Passport | Profile, records and the health score | `passport_services.py` | `credit-passport/` | Credit Passport |
| Stress score | Transactions, invoices, loans, forecast | `stress_services.py` | `stress-radar/` | Dashboard, Stress Radar |
| Rescue actions | Stress results, open invoices, loans, stock | `rescue_services.py` | `cashflow-rescue/` | Dashboard, Cashflow Rescue |
| Scenario results | Forecast, health and stress inputs | `twin_services.py` | `digital-twin/simulate/` | Digital Twin |
| Growth advice | Same records as health and stress | `growth_services.py` | `growth-advisor/` | Growth Advisor, Digital Twin |

Rules that keep the pages equal:

- Revenue comes from transactions only. An invoice payment closes the invoice and is not counted as a second sale.
- Receivables and payables are the unpaid parts of the invoices.
- Expenses on the dashboard include loan repayments. The profit margin of the health score leaves them out, and the page says so.
- Scores use complete months. The current month is not used for trends.
- The bank balance is never calculated. It is shown as not recorded.

`backend/tests/test_phase22_end_to_end.py` creates a business through the API, adds all kinds of records and checks these rules.
