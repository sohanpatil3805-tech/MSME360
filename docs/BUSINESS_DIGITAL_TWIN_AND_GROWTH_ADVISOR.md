# Business Digital Twin and Growth Advisor (Phase 21)

The digital twin answers "what would happen if". It takes a copy of the business in memory, applies a scenario and compares it with the baseline. The Growth Advisor looks at the real records and lists what could help the business grow and what to solve first.

**Actual and hypothetical values are kept apart.** Transactions, invoices, loans and scores of the other pages are actual. Everything under `projection`, `comparison`, `loan`, `score_impact` and `advice` in a simulation is hypothetical. It is never saved and never reaches the Credit Passport.

## 1. Architecture

| Part | File |
| --- | --- |
| Scenario rules, EMI, comparison, inputs for the simulated scores | `backend/domain/engines/digital_twin.py` |
| Growth rules | `backend/domain/engines/growth_advisor.py` |
| Reading records, building responses | `backend/apps/financial_data/twin_services.py`, `growth_services.py` |
| Input checks and response shapes | `backend/apps/financial_data/twin_serializers.py` |
| Endpoints | `backend/apps/financial_data/twin_views.py` |
| Page | `frontend/src/features/digital-twin/` |

The engines are pure Python without database access. They reuse the Phase 18 health engine, the Phase 20 stress and rescue engines and the Phase 17 forecast. None of those import the new code, so there is no circular import. No model and no migration was added.

## 2. Baseline

The baseline is the existing cash flow and revenue forecast. There is no second forecasting engine.

1. `forecast_cashflow` gives cash in and cash out for each month, `forecast_revenue` gives the revenue.
2. The monthly instalments of existing loans are taken out of cash out as their own line. They are already part of the forecast, so they are not added again.
3. The rest is shared between the cost lines by their share of the last 6 recorded months. The lines always add up to the forecast.

| Cost line | Taken from |
| --- | --- |
| Materials | Transactions of type `PURCHASE` |
| Salaries | Type `PAYROLL` |
| Utilities | Type `EXPENSE` with a category such as utilities, electricity, fuel, internet |
| Logistics | Type `EXPENSE` with a category such as freight, transport, delivery |
| Other | All other operating costs, tax included |

Horizons are 3, 6 and 12 months. Each needs at least the same number of recorded months. For 12 months one option (`12m`) was added to the existing forecast, and its confidence is lowered by one step. If the last record is too old, or later records exist for an earlier reference date, there is no baseline and the response says why.

Revenue is counted when the money is received, like on the other pages. Operating profit is revenue minus operating expenses **before** loan repayments, the same as in Financial Health.

## 3. Scenario rules

Changes are applied once and in this order: revenue, costs, payment delay, loan.

| Change | Rule |
| --- | --- |
| Revenue | Revenue changes by the percentage. Only materials follow it, all other costs stay fixed. |
| Costs | The general percentage applies to every cost line. A percentage for one line **replaces** the general one for that line. Loan repayments are never changed. |
| Payment delay | A part of the receipts moves to later months: delay / 30 months, with fractions split between two months. Only the share of revenue that was paid against invoices moves. Revenue and profit do not change. What arrives after the last month is added to what customers owe and is reported as late. |
| New loan | The money arrives in the first month and is not revenue. The first instalment is due one month later. Instalments stop at the end of the tenure. |

If a cost line has no records, or no invoice payments exist for a delay, the response says in `not_applied` that the change had no effect.

### EMI

`EMI = P x r x (1 + r)^n / ((1 + r)^n - 1)`, with `r` = annual rate / 12 / 100 and `n` = months. For 0% interest it is `P / n`. Decimal numbers are used and each instalment is rounded to paise. The last instalment clears the rounding rest, so the principal paid is exactly the loan amount.

| Loan | EMI | Total interest |
| --- | --- | --- |
| 5,00,000 at 12% for 24 months | 23,536.74 | 64,881.68 |
| 1,00,000 at 10% for 12 months | 8,791.59 | 5,499.05 |
| 1,000 at 0% for 3 months | 333.33, last one 333.34 | 0 |

Only monthly repayment is supported. Debt pressure compares the average monthly operating profit with all instalments: below 1 is high, below 1.5 is moderate, otherwise low.

### Comparison

Each figure has a baseline, a scenario, a difference, a direction (`UP`, `DOWN`, `SAME`) and an effect (`BETTER`, `WORSE`, `NEUTRAL`). The percentage is empty when the baseline is zero or negative. Receivables and payables are today's balances, not forecasts, and are marked with `TODAYS_BALANCE`.

With a new loan, cash in and net cash flow are `NEUTRAL`, because borrowed money is not an improvement. "Net cash flow without new loan money" shows the real effect.

`contributions` adds the changes one by one, so the parts always sum to the full difference.

## 4. Effect on Financial Health and Business Stress

The unchanged Phase 18 and Phase 20 engines run a second time on changed copies of their inputs. A scenario without changes gives exactly the real scores.

- **Health:** all recorded months of the last year are recalculated as if the scenario had applied to them. Changing only the last months would look like unstable revenue.
- **Stress:** the last 3 complete months and the forecast are changed. The 3 months before stay real, so a fall in revenue or a rise in costs is noticed.
- Loan money is left out of both. Otherwise borrowing would improve the scores.

Approximations:

- Unpaid supplier bills grow with the costs in the health calculation. With today's bills, higher costs would make the bills look smaller.
- A payment delay is added to the average delay of paid invoices. Invoices that are already overdue keep their days.
- The late money of the last 3 months counts as overdue.
- If a scenario changes which parts can be scored, for example with a first loan, the status is `NOT_COMPARABLE` and no difference is given.
- A score may not move although the money figures do, because a part is already at its lowest or highest value.

Simulated scores are not a credit assessment.

## 5. Growth Advisor

Fixed rules, no AI. There is at most one item for each area, and none if the records do not support it. No savings or growth amounts are promised.

| Area | When it appears |
| --- | --- |
| Revenue growth | A growing income category with at least 20% of sales, if there is more than one. Otherwise customers who stopped paying, otherwise a growing customer. |
| Expense optimisation | A cost category that rose clearly. Otherwise the largest cost line, if expenses are at least 80% of revenue. |
| Customer collection | Overdue customer invoices exist |
| Working capital | The stress indicator is moderate or worse |
| Inventory efficiency | Stock without a sale for 90 days, worth at least 2% of monthly expenses |
| Debt management | Warning: loans are behind or the profit does not cover them. Opportunity: debt is well covered or there is none, and the business makes a profit. |
| Profitability | Operating margin below 10%, a warning below 0% |
| Cash flow stability | Warning: a shortfall now or in the forecast. Opportunity: a surplus that could become a reserve. |

Items are split into `opportunities` and `warnings`. Priority comes from the stress level or from the share shown in the evidence. Confidence is lowered by one step when the data quality is poor. In a simulation, `advice` lists only what is new or more urgent than today.

## 6. API

All endpoints need a login and a membership of the business. Others get 404. `reference_date=YYYY-MM-DD` is optional.

| Method | Path |
| --- | --- |
| `GET` | `/api/v1/businesses/{id}/digital-twin/baseline/?horizon=3\|6\|12` |
| `POST` | `/api/v1/businesses/{id}/digital-twin/simulate/` |
| `GET` | `/api/v1/businesses/{id}/growth-advisor/` |

| Field of the request | Limits | Default |
| --- | --- | --- |
| `horizon_months` | 3, 6, 12 | 6 |
| `revenue_change_percent`, `expense_change_percent` | -100 to 200 | 0 |
| `material_cost_change_percent`, `salary_change_percent`, `utility_change_percent`, `logistics_change_percent` | -100 to 200 | follows `expense_change_percent` |
| `payment_delay_days` | 0 to 180 | 0 |
| `new_loan.amount` | 1,000 to 100 crore | no loan |
| `new_loan.annual_interest_rate` | 0 to 60 | required with a loan |
| `new_loan.tenure_months` | 1 to 120 | required with a loan |

Unknown fields are refused with 400, so a spelling mistake does not silently give the baseline.

```json
{
  "horizon_months": 6,
  "revenue_change_percent": -10,
  "expense_change_percent": 8,
  "payment_delay_days": 15,
  "new_loan": { "amount": 500000, "annual_interest_rate": 12, "tenure_months": 24 }
}
```

Shortened response for the demo business DEMO-MFG-001 on 22 December 2026:

```json
{
  "success": true,
  "data": {
    "status": "READY",
    "horizon_months": 6,
    "confidence": "LOW",
    "comparison": [
      {
        "key": "revenue",
        "difference": "-386598.22",
        "difference_percent": -10.0,
        "direction": "DOWN",
        "effect": "WORSE",
        "basis": "FORECAST"
      }
    ],
    "contributions": [
      { "key": "revenue", "net_cash_effect": "-311979.04" },
      { "key": "expenses", "net_cash_effect": "-284385.66" },
      { "key": "payment_delay", "net_cash_effect": "-309496.30" },
      { "key": "loan", "net_cash_effect": "382316.30" }
    ],
    "loan": { "emi": "23536.74", "total_interest": "64881.68", "debt_pressure": "HIGH" },
    "score_impact": {
      "business_stress": {
        "baseline": { "score": 65.2 },
        "scenario": { "score": 70.1 },
        "difference": 4.9
      }
    }
  }
}
```

If there is not enough data, `status` is `INSUFFICIENT_DATA`, `comparison` is empty and `projection` is null. The loan is still calculated.

## 7. Page

The page is at `/intelligence/digital-twin`. It shows the recorded figures first, then the scenario form, the results, a chart with a table, and the Growth Advisor. When an input changes after a run, the page says that the results are out of date. One scenario can be kept on screen to compare it with the next one. It is gone after a reload.

## 8. Limitations

- No bank balance is stored, so the results show how cash changes and not how much is left.
- Cost of goods sold is not recorded. Material purchases are used instead.
- In reality some other costs also follow sales. Use the single cost fields for that.
- Loan fees, taxes on interest and weekly or quarterly repayment are not covered.
- Scenarios are not saved. Saving was optional in this phase.
- The page text is in English, only the menu name is translated.

## 9. Tests

```
cd backend
python manage.py test tests.test_phase21_digital_twin

cd frontend
npx vitest run src/test/phase21.test.tsx
```
