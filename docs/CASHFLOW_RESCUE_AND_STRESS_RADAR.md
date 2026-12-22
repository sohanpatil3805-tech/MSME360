# MSME360 Cashflow Rescue and Business Stress Radar (Phase 20)

Two pages that use the records a business already has:

- **Business Stress Radar** looks for early warning signs and gives a stress score.
- **Cashflow Rescue** lists steps that may ease cash pressure, most urgent first.

Everything is worked out with fixed rules. No AI model is used and nothing is saved.

> The recommendations are decision support. They are not guaranteed outcomes and not financial advice. An amount shows how much a problem is worth, not how much money will come back.

## 1. Where the code is

| File | Job |
| --- | --- |
| `backend/domain/engines/stress_config.py` | All weights, thresholds and limits |
| `backend/domain/engines/stress_radar.py` | Indicators and stress score |
| `backend/domain/engines/rescue.py` | Checks, recommendations and priorities |
| `backend/apps/financial_data/stress_services.py` | Collects the records for both and builds the radar response |
| `backend/apps/financial_data/rescue_services.py` | Builds the rescue response |
| `backend/apps/financial_data/stress_views.py` | Endpoints, access and parameter checks |
| `backend/apps/financial_data/stress_serializers.py` | Response shapes for the API docs |
| `frontend/src/features/business-stress/` | Both pages |
| `backend/tests/test_phase20_rescue_and_stress.py`, `frontend/src/test/phase20.test.tsx` | Tests |

The rescue engine reads the radar result. The radar does not read the rescue engine. The health score and the credit passport do not use either of them, so their results do not change.

## 2. Where the data comes from

| Data | Source |
| --- | --- |
| Monthly revenue, expenses, money in and out, balances, data quality | Phase 18 `collect_inputs`, which uses the Phase 15 to 17 services |
| Forecast | Phase 17 `forecast_cashflow`, 90 days |
| Every open invoice and past balances | `Invoice` and `InvoicePayment` |
| Instalments | `LoanLiability` |
| Slow stock | `InventoryItem` and `InventoryMovement` |
| Largest customer, category changes | `FinancialTransaction` |

Open invoices are queried here because the Phase 16 summaries return only a few rows. The totals follow the same rules and a test compares them.

## 3. Stress indicators

"Recent" means the last 3 complete months and "before" means the 3 months before that. A value at or above a level gets that severity.

| Indicator | Measured as | Low | Moderate | High | Critical | Weight |
| --- | --- | --- | --- | --- | --- | --- |
| Revenue decline | Fall in revenue, recent against before | 5% | 10% | 20% | 40% | 12 |
| Expense growth | Rise in expenses, recent against before | 5% | 10% | 20% | 40% | 8 |
| Negative cash flow | Share of money out not covered by money in, recent | 1% | 10% | 25% | 50% | 18 |
| Declining cash reserves | Needs a bank balance, so it is never assessed | | | | | 8 |
| Overdue receivables | Overdue invoices / recent money in | 10% | 25% | 50% | 100% | 12 |
| Supplier payables | Unpaid bills / recent money in | 25% | 50% | 100% | 200% | 10 |
| Customer payment delays | Average days late, weighted by amount | 7 | 15 | 30 | 60 | 8 |
| Customer concentration | Largest customer's share of linked receipts, 12 months | 25% | 40% | 60% | 80% | 6 |
| Working capital pressure | Bills / (bills + invoices not more than 90 days overdue) | 40% | 50% | 65% | 80% | 8 |
| Forecasted cash shortfall | Share of projected money out not covered, 3 months | 1% | 10% | 25% | 50% | 10 |

Extra rules:

- Expense growth is healthy when revenue grew at least as fast.
- Overdue receivables and payables become one level worse if they grew 25% or more in 90 days. Healthy stays healthy.
- A forecast with low confidence is rated High at most.
- Payment delays count payments of the last 90 days and invoices that are still overdue. Paid invoices alone would hide customers who have not paid at all.
- The balance 90 days ago is today's balance plus the payments made since then. It is used only if the payment records add up to the paid amounts.

## 4. Stress score

1. Severity gives points: Healthy 0, Low 25, Moderate 50, High 75, Critical 100.
2. The score is the weighted average of the indicators that could be assessed.
3. If they make up less than 50% of the weight, there is no score.

A **higher score is worse**. This is the opposite of the financial health score.

| Category | Score from |
| --- | --- |
| Critical | 75 |
| High | 50 |
| Moderate | 30 |
| Low | 10 |
| Healthy | 0 |

An average can hide a serious problem, so one critical indicator makes the category at least Moderate and three make it at least High. `category_raised` is true when this happened.

Example: revenue decline, cash flow and forecast are High and all others are Healthy. The points are 75 x (12 + 18 + 10) = 3000. Divided by the assessed weight of 92 this gives 32.6, Moderate.

## 5. Cashflow rescue

### Checks

| Check | Rule |
| --- | --- |
| Low available cash | Not available, no bank balance is stored |
| Negative projected cash flow, overdue invoices, high payables, delayed payments | Same as the radar indicators |
| Upcoming payments may not be covered | Overdue bills plus bills and instalments due in 30 days, as a share of average monthly money in: 50, 75, 100, 150% |
| Increasing receivables | Growth of unpaid customer invoices in 90 days: 10, 25, 50, 100% |
| Unusual expense increases | A category rose by 25% or more, and by at least 2% of recent expenses |
| High expenses compared with revenue | Expenses / revenue, recent: 80, 90, 100, 130% |

### Recommendations

A recommendation appears only when records support it. Each one lists its evidence and up to 10 related records.

| Code | Appears when |
| --- | --- |
| `COLLECT_FROM_CUSTOMER` | A customer has overdue invoices, for the 5 largest |
| `COLLECT_OTHER_INVOICES` | Other overdue invoices, also those without a customer |
| `RESOLVE_DISPUTES` | Overdue invoices are marked as disputed |
| `IMPROVE_COLLECTION_TERMS` | Payment delays are Moderate or worse |
| `PAY_SUPPLIER`, `AGREE_SUPPLIER_SCHEDULE` | Overdue bills, for the 3 largest suppliers. The second is used when 30 days of payments need a month's money in or more |
| `REVIEW_OTHER_BILLS` | Other overdue bills |
| `TALK_TO_LENDER` | A loan is overdue, defaulted or past its payment date |
| `PLAN_UPCOMING_PAYMENTS` | Upcoming payments are a risk and some are not overdue yet |
| `REVIEW_EXPENSE` | A category rose unusually. Salaries, taxes and loan repayments are left out |
| `CLOSE_COST_GAP` | Expenses were higher than revenue |
| `REVIEW_SLOW_STOCK` | Items had no sale in 90 days, only if the business records sales in stock |

No invoice is counted in two recommendations of the same kind. Amounts of different kinds must still not be added together, because some bring money in and others only settle a debt.

### Priority

| Factor | Weight | How it is scored |
| --- | --- | --- |
| Timing | 45 | Overdue: 50 plus 50 x days / 180, up to 100. Due later: 50 minus the days left. No date: 80, 60, 40 or 20 by severity |
| Amount | 35 | Share of average monthly expenses, up to 100. Grouped items use their largest invoice |
| Cash pressure | 20 | Points of the worse of the cash flow and forecast indicators |

Unknown factors are left out of the average. The result is multiplied by 1, 0.9 or 0.8 for high, medium or low confidence. Confidence goes down one step if the data quality score is below 70.

Critical starts at 75, High at 55, Medium at 35 and Low at 0.

Example: 400 is overdue by 90 days, monthly expenses are 800 and cash flow is critical. (75 x 45 + 50 x 35 + 100 x 20) / 100 = 71.3, High.

## 6. API

All endpoints are `GET` under `/api/v1/businesses/{id}/` and need a login. Only members of the business can use them. Lenders cannot, because the results name customers, suppliers and lenders. Others get `404`.

| Endpoint | Returns | Extra parameters |
| --- | --- | --- |
| `cashflow-rescue/` | Overview, checks and all recommendations | |
| `cashflow-rescue/recommendations/` | Only the list | `priority`, `category` |
| `cashflow-rescue/recommendations/{recommendation_id}/` | One recommendation | |
| `stress-radar/` | Score, indicators, main factors, monthly trend | |
| `stress-radar/indicators/` | Only the indicators | `severity` |
| `stress-radar/indicators/{key}/` | One indicator | |

- `reference_date` (YYYY-MM-DD, not in the future) works on all of them. The default is today.
- `priority`: CRITICAL, HIGH, MEDIUM, LOW.
- `category`: COLLECTIONS, PAYMENTS, COSTS, INVENTORY.
- `severity`: CRITICAL, HIGH, MODERATE, LOW, HEALTHY.
- Wrong values give `400` with code `VALIDATION_ERROR`.
- A recommendation gives `404` once it no longer applies, for example after the invoice is paid.

The answers are inside the usual `{"success": true, "data": ..., "meta": ...}` envelope. The examples are shortened and use the fictional business DEMO-STR-001.

`GET /api/v1/businesses/{id}/stress-radar/indicators/NEGATIVE_CASH_FLOW/?reference_date=2026-12-22`

```json
{
  "key": "NEGATIVE_CASH_FLOW",
  "title": "Negative cash flow",
  "status": "ASSESSED",
  "severity": "CRITICAL",
  "value": 88.8,
  "unit": "percent",
  "comparison": {
    "current_label": "Last 3 months",
    "current": 88.8,
    "previous_label": "3 months before",
    "previous": 87.3,
    "unit": "percent"
  },
  "detection_rule": {
    "measures": "Share of money out that was not covered by money in, last 3 complete months",
    "thresholds": [
      {
        "severity": "LOW",
        "minimum": 1.0
      },
      {
        "severity": "MODERATE",
        "minimum": 10.0
      },
      {
        "severity": "HIGH",
        "minimum": 25.0
      },
      {
        "severity": "CRITICAL",
        "minimum": 50.0
      }
    ]
  },
  "explanation": "88.8% of the money that went out was not covered by money coming in.",
  "evidence": [
    {
      "label": "Money in, last 3 months",
      "value": "193227.30",
      "unit": "money"
    }
  ],
  "recommended_action": "Collect overdue invoices first and hold back payments that can wait.",
  "weight_percent": 18.0,
  "contribution": 19.6
}
```

`GET /api/v1/businesses/{id}/cashflow-rescue/recommendations/collect-{customer id}/?reference_date=2026-12-22`

```json
{
  "id": "collect-<customer id>",
  "code": "COLLECT_FROM_CUSTOMER",
  "category": "COLLECTIONS",
  "title": "Collect overdue payment from Satpura Uniforms (Demo)",
  "description": "Satpura Uniforms (Demo) has 3 overdue invoices that you can follow up together.",
  "reason": "This customer is late on more than one invoice, which looks like a pattern.",
  "potential_impact": "Up to the overdue amount if the customer pays in full. This is not guaranteed.",
  "suggested_action": "Call the customer, agree a written payment plan with dates and pause new credit until the first payment arrives.",
  "amount": "204144.77",
  "due_date": "2026-01-28",
  "priority": "CRITICAL",
  "priority_score": 77.4,
  "priority_factors": [
    {
      "key": "timing",
      "label": "Timing",
      "score": 100.0,
      "weight": 45.0,
      "detail": "218 days overdue on average"
    }
  ],
  "confidence": "HIGH",
  "evidence": [
    {
      "label": "Overdue amount",
      "value": "204144.77",
      "unit": "money"
    },
    {
      "label": "Invoices",
      "value": 3,
      "unit": "count"
    }
  ],
  "related": [
    {
      "type": "invoice",
      "id": "<invoice id>",
      "label": "STR-CI-2026-003",
      "amount": "102864.30",
      "detail": "328 days overdue"
    }
  ],
  "related_total": 4
}
```

Part of `GET /api/v1/businesses/{id}/cashflow-rescue/?reference_date=2026-12-22`

```json
{
  "liquidity": {
    "status": "CRITICAL",
    "explanation": "Set by the worst check: cash flow, last 3 months.",
    "checks": [
      {
        "label": "Cash flow, last 3 months",
        "severity": "CRITICAL"
      },
      {
        "label": "Forecast, next 3 months",
        "severity": "CRITICAL"
      },
      {
        "label": "Payments due in 30 days",
        "severity": "CRITICAL"
      }
    ]
  },
  "available_cash": {
    "amount": null,
    "status": "UNAVAILABLE",
    "reason": "The bank balance is not stored in MSME360."
  },
  "upcoming_payments": {
    "days": 30,
    "overdue_bills": "1610435.23",
    "bills_due": "187530.00",
    "loan_instalments_due": "116500.00",
    "total": "1914465.23",
    "percent_of_monthly_inflow": 2972.4,
    "severity": "CRITICAL"
  },
  "overdue_receivables": {
    "amount": "1347195.88",
    "invoice_count": 20
  },
  "counts": {
    "total": 18,
    "critical": 4,
    "high": 11,
    "medium": 3,
    "low": 0
  }
}
```

## 7. Missing data and limitations

- **No bank balance is stored.** Available cash and cash reserves are shown as not available. The cash chart adds up money in and out from the first month and is not a bank balance.
- **No score history.** The project has no table for it. The page compares the figures behind an indicator with an earlier period, not old scores.
- A missing month is not treated as zero. The trend is then marked `INSUFFICIENT_DATA`.
- `INSUFFICIENT_DATA` and `UNAVAILABLE` never count as a warning or as healthy.
- The forecast is used only if the latest transactions are from this month or the month before.
- Invoice, bill and loan balances are the ones stored today, even with an older `reference_date`.
- Loans without an instalment amount or next date are not part of the upcoming payments.
- Upcoming payments do not include future salaries, rent or taxes, because they are not recorded in advance.
- The records do not say which suppliers or costs are essential. The page says so and the owner must decide.
- Currencies are not converted.
- Weights and thresholds were picked by judgement. They have not been tested against real business outcomes.
- The page text is English only. The menu names are translated.

## 8. Testing

```
cd backend
python manage.py test tests.test_phase20_rescue_and_stress

cd ../frontend
npx vitest run src/test/phase20.test.tsx
```

To see it with data, run `python manage.py seed_demo_data --seed 42 --reference-date 2026-12-22`, sign in as the demo owner and open `/intelligence/stress-radar` and `/intelligence/cashflow-rescue`.
