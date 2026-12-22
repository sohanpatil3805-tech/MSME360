# MSME360 Financial Health Scoring (Phase 18)

A rule-based score from 0 to 100 worked out from a business's own transactions, invoices and loans. No AI model is used. The same records always give the same score.

It is a self-assessment. It is **not** a validated lender credit score (see section 9).

| Term | What it means here |
| --- | --- |
| Financial health score | How the recorded figures compare with fixed rules |
| Data completeness | How much of the needed information was found |
| Risk indicators | Specific warning signs, shown whatever the score is |
| Creditworthiness | Not measured. A lender decides this with its own checks |

## 1. Where the code is

| File | Job |
| --- | --- |
| `backend/domain/engines/health_config.py` | All weights, thresholds and category bands |
| `backend/domain/engines/health.py` | Metric, component and overall scoring |
| `backend/domain/engines/health_insights.py` | Risk rules, explanations and recommendations |
| `backend/apps/financial_data/health_services.py` | Collects the records and builds the response |
| `backend/apps/financial_data/health_views.py` | Endpoint and access checks |
| `frontend/src/features/financial-health/` | The page |

Totals come from the Phase 15, 16 and 17 services. Only what they do not provide is queried here: loan repayments and purchases per month, supplier bills due soon, customer payment delay, and top expense categories.

## 2. Period

The assessment uses the last 12 **complete** calendar months. The current month is left out because a half-finished month looks like a drop in revenue. Invoice and loan balances are the ones stored today.

## 3. Components and weights

| Component | Weight | Reason |
| --- | --- | --- |
| Cash flow health | 25% | A business fails first when it cannot pay its bills |
| Revenue stability | 20% | Steady income makes everything else easier to plan |
| Profitability | 20% | Shows if the business model works |
| Debt and liability burden | 15% | Fixed repayments reduce room for bad months |
| Receivables and payables | 10% | Shows money stuck with customers and owed to suppliers |
| Data reliability | 10% | A score from poor records should not look as good |

These are starting values chosen by judgement. To change them, edit `DEFAULT_CONFIG` in `health_config.py` and raise its `version`. The config refuses to load if weights do not add up to 1.

## 4. Metrics

Each metric is scaled in a straight line between the value that scores 0 and the value that scores 100, and is limited to that range:

```
score = (value - zero_at) / (full_at - zero_at) * 100
```

| Component | Metric | Weight | Scores 0 at | Scores 100 at | Formula |
| --- | --- | --- | --- | --- | --- |
| Cash flow | Operating cash coverage | 35% | 0.80 | 1.20 | operating inflow / operating outflow |
| | Months with positive net cash | 20% | 25% | 85% | positive months / recorded months |
| | Cash flow volatility | 15% | 60% | 10% | std deviation of monthly operating cash flow / average revenue |
| | Short-term obligation cover | 30% | 0.70 | 1.50 | recent monthly inflow / (supplier bills overdue or due in 30 days + loan instalments + running costs) |
| Revenue | Revenue volatility | 40% | 80% | 15% | std deviation / average of monthly revenue |
| | Revenue growth | 35% | -25% | 10% | later half average against earlier half average |
| | Months with revenue | 25% | 50% | 100% | months with revenue / recorded months |
| Profitability | Operating margin | 50% | -10% | 20% | (revenue - expenses without loan repayments) / revenue |
| | Change in expense ratio | 25% | +10 points | -5 points | later expense ratio - earlier expense ratio |
| | Profitable months | 25% | 30% | 90% | profitable months / recorded months |
| Debt | Debt service cover | 45% | 0.80 | 2.00 | monthly surplus before repayments / monthly repayment |
| | Debt against yearly revenue | 30% | 80% | 10% | outstanding loans / yearly revenue |
| | Loans overdue or defaulted | 25% | 50% | 0% | overdue or defaulted loans / open loans |
| Invoices | Overdue share of receivables | 35% | 60% | 0% | overdue / open customer balance |
| | Customer payment delay | 25% | 45 days | 0 days | amount-weighted days past the due date, paid invoices only |
| | Overdue share of payables | 25% | 60% | 0% | overdue / open supplier balance |
| | Payables against monthly outflow | 15% | 2.5 months | 0.5 months | open supplier balance / monthly outflow |
| Reliability | Record quality | 45% | 40 | 95 | overall score of the data quality module |
| | Months of history | 35% | 0 | 12 | recorded complete months |
| | Core record types | 20% | 0% | 100% | transactions, customer invoices, supplier invoices present |

Notes:

- The margin here leaves out loan repayments because they are scored under debt. The Analytics page includes them in expenses, so its margin is lower.
- Loan money and owner money are not counted as revenue. They do count in "months with positive net cash", same as the Cash Flow page.
- Weekly and quarterly instalments are converted to monthly. If a loan has no usable instalment, the larger of the schedule and the recorded repayments is used.

## 5. Overall score

```
component score    = sum(metric score * metric weight) / weight of available metrics
effective weight   = component weight / weight of all scored components
contribution       = component score * effective weight
overall score      = sum of contributions
```

| Score | Category |
| --- | --- |
| 85 and above | Strong |
| 70 to 84.9 | Healthy |
| 45 to 69.9 | Needs attention |
| Below 45 | At risk |
| 70 and above, but too much is missing | Provisional (see section 6) |

## 6. Missing data

- A metric without data gets no score. It is never scored as 0.
- A component needs at least 35% of its metric weight to be scored. Otherwise it is `NOT_ASSESSED` and its weight is shared among the others.
- No overall score is given with fewer than 3 complete months, or when less than half of the financial component weight could be scored. Good record keeping alone cannot produce a score.
- Sharing out the weight can make a score look better than it should. A business with 3 good months and nothing else would get about 95. So two more numbers are worked out, `score_range.lowest` (every missing check scores 0) and `score_range.highest` (every missing check scores 100).
- Strong or Healthy is only given if the **lowest** value still reaches that category. If it only reaches a lower good category, that one is used. If it falls below 70, the category is `PROVISIONAL`.
- Scores below 70 keep their normal category. Missing records are never used to push a business down to At risk.
- A business with no loans recorded can reach Healthy but not Strong, because the records cannot prove it has no debt.
- Growth and expense comparisons need 6 months.
- A month with no transactions at all is reported as a gap and is not treated as zero revenue.
- No loans recorded means "not assessed". The business may be debt-free or may not have entered its loans, and the records cannot tell which.
- Expenses with zero revenue for 3 or more months is treated as a real weakness, with a note to check for missing sales.
- `data_completeness.percent` is the share of all checks that had data. Confidence is HIGH at 85% or more with 9 months, a quality score of 75 and every component scored, MODERATE at 60% with 6 months, else LOW.

## 7. Risk indicators

| Code | Warning | Critical |
| --- | --- | --- |
| `DECLINING_REVENUE` | below -10% | below -25% |
| `RISING_EXPENSE_PRESSURE` | +5 points | +15 points |
| `OPERATING_LOSS` | margin below 0% | below -10% |
| `LIQUIDITY_SHORTAGE` | cover below 1.0 | below 0.8 |
| `DELAYED_CUSTOMER_PAYMENTS` | 15 days | 45 days |
| `HIGH_PAYABLE_BURDEN` | 1.5 months | 2.5 months |
| `HIGH_LOAN_OBLIGATIONS` | cover below 1.25 | below 1.0 |
| `UNRELIABLE_RECORDS` | quality below 70 | below 50 |
| `NEGATIVE_CASH_FLOW_TREND` | | last 3 recorded months all negative |
| `NO_REVENUE_RECORDED` | | expenses but no revenue |
| `OVERDUE_LOANS` | any overdue | any defaulted |
| `INSUFFICIENT_HISTORY` | under 3 months | (info only from 3 to 5 months) |
| `GAPS_IN_RECORDS` | any missing month | |
| `INCOMPLETE_RECORDS` | (info only) | |

`NEGATIVE_NET_CASH_FLOW`, `HIGH_OVERDUE_RECEIVABLES` and `CUSTOMER_CONCENTRATION_RISK` are reused from Phase 16 and look at the last 90 days. The customer's name is removed here.

Every indicator has a code, title, severity, explanation, evidence, period and suggested action.

## 8. Recommendations

A recommendation appears when one of its metrics scores below 60 or a linked risk is present.

| Code | Metrics |
| --- | --- |
| `COLLECT_OVERDUE_INVOICES` | overdue receivables, payment delay |
| `REDUCE_EXPENSES` | margin, expense ratio, profitable months |
| `STABILISE_CASH_FLOW` | all cash flow metrics |
| `IMPROVE_REVENUE_CONSISTENCY` | all revenue metrics |
| `REVIEW_LOAN_REPAYMENTS` | all debt metrics |
| `REDUCE_PAYABLES` | overdue payables, payables load |
| `COMPLETE_RECORDS` | all reliability metrics, gaps |

Priority is HIGH if the weakest metric is under 30 or a linked risk is critical, MEDIUM if under 50 or a linked risk is a warning, else LOW. `points_available` shows points not earned. It is not a promised gain.

## 9. Why it is explainable, and why it is not a credit score

Explainable: every point traces back to a metric, its formula, its thresholds and the figures used, all of which are in the response and on the page. `input_fingerprint` changes only when the records or the rules change.

Not a credit score:

- The weights and thresholds were never tested against real repayment or default data.
- It does not use credit bureau history, collateral, tax filings or industry benchmarks.
- It does not predict approval or default.

## 10. API

`GET /api/v1/businesses/{businessId}/analytics/financial-health/`

Optional: `reference_date=YYYY-MM-DD` (today or earlier). An invalid date returns 400.

Access: active members of the business. A lender needs an active grant with all of `FINANCIAL_TRANSACTIONS`, `INVOICES` and `LOANS`. Others get 404, so business ids cannot be guessed.

Main fields inside `data`:

| Field | Meaning |
| --- | --- |
| `status` | `READY` or `INSUFFICIENT_DATA` |
| `overall_score`, `score_scale`, `category`, `category_bands` | Score, or null when withheld |
| `score_range` | `lowest` and `highest` possible score given the missing data, null when withheld |
| `summary`, `withheld_reasons`, `confidence` | Short explanation |
| `components[]` | Score, weight, effective weight, contribution and metrics with formula and evidence |
| `positive_factors[]`, `negative_factors[]` | Metrics scoring 70 or more, and below 50 |
| `risk_indicators[]`, `recommendations[]` | Sections 7 and 8 |
| `data_completeness` | Counts, percent and missing information |
| `assessment_period` | `date_from`, `date_to`, `balances_as_of` |
| `limitations[]` | Notes to show with the score |
| `engine_version`, `config_version`, `input_fingerprint`, `calculated_at` | For reproducing a result |

Nothing is stored. A saved history would need a new table and is not part of this phase. The full schema is in `/api/v1/docs/`.

## 11. Limitations

- The bank balance is not recorded, so cash checks use movements only.
- Past dates still use today's invoice and loan balances.
- Seasonal businesses can look like they are growing or shrinking, because one half of the year is compared with the other.
- Amounts in different currencies are added without conversion. A note is shown when this happens.
- The payment delay only covers invoices that were paid.
- The page text is in English only, like the Analytics and Cash Flow pages.
- All four seeded demo businesses spend more than they earn, so all of them land in "At risk". With seed 42 and date 2026-12-22 they score 33.7, 28.4, 35.0 and 17.0 (manufacturing, retail, services, stressed). This comes from the demo data and matches the losses on the Analytics page.

## 12. Tests

```bash
cd backend
python manage.py test tests.test_phase18_financial_health --settings=config.settings.test

cd frontend
npx vitest run src/test/phase18.test.tsx
```

The engine is tested with hand-made numbers, including one component worked out by hand. The API tests cover structure, login, other businesses, lender scopes, bad dates and repeat calls. One test checks that the stressed demo business scores lowest.

The whole backend suite was also run on a local PostgreSQL 17 by setting `TEST_DATABASE_URL`, with the same results as SQLite. The four demo businesses gave identical responses on both. It has not been run on the Neon server itself.
