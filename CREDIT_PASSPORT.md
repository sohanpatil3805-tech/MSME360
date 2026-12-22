# MSME360 Credit Passport (Phase 19)

One page that puts a business's profile, money totals, evidence and existing financial health assessment together. The owner can read it, print it or save it as a PDF.

It does **not** calculate a new score. It is **not** a credit rating and it does not promise a loan.

## 1. Where the code is

| File | Job |
| --- | --- |
| `backend/apps/financial_data/passport_services.py` | Puts the passport together |
| `backend/apps/financial_data/passport_views.py` | Endpoint and access check |
| `backend/apps/financial_data/passport_serializers.py` | Response shape for the API docs |
| `frontend/src/features/credit-passport/` | The page, its sections and printing |
| `frontend/src/features/financial-health/HealthSections.tsx` | Parts shared with the Financial Health page |

No tables were added. The passport is built from the current records each time and nothing is saved.

## 2. Where the data comes from

| Part | Source |
| --- | --- |
| Business profile | `Business` model |
| Revenue, expenses, cash movement, months | Phase 17 `get_analytics_overview` |
| Receivables and payables | Phase 16 `get_receivables_summary`, `get_payables_summary` |
| Loans | Count and total from `LoanLiability` |
| Score, components, factors, risks, advice, completeness, limitations | Phase 18 `get_financial_health` |

## 3. API

`GET /api/v1/businesses/{businessId}/credit-passport/`

Optional: `reference_date=YYYY-MM-DD` (today or earlier). An invalid date returns 400.

Fields inside `data`:

| Field | Meaning |
| --- | --- |
| `currency`, `generated_at` | Currency and report time |
| `profile_status` | `COMPLETE`, `INCOMPLETE`, `PROVISIONAL` or `INSUFFICIENT_DATA`. It describes the records, not how good the business is |
| `business_profile` | Name, type, industry, registration, city, state, years operating and profile completeness |
| `financial_summary` | Period, totals, monthly series, receivables, payables, loans and notes |
| `financial_health` | The full Phase 18 response, unchanged |
| `indicator_kinds` | Group of each risk code, for display |
| `evidence[]` | See section 5 |
| `disclaimer` | Text shown on the page and in the PDF |

The totals follow the shared aggregation contract in [CASHFLOW_WORKING_CAPITAL.md](./CASHFLOW_WORKING_CAPITAL.md). The dashboard shows all records by default and the passport shows the last 12 complete months, so the two can differ. For the same dates they are equal.

The passport's monthly averages divide by the months that have records. Analytics divides by the length of the period, so the averages differ when a month has no records.

Missing amounts are `null`, never 0. The full schema is in `/api/v1/docs/`.

## 4. Use of the Phase 18 assessment

- `financial_health` is the same output as the Financial Health endpoint. A test compares the two.
- The score, category, range, severity and advice are not changed, and no risk is hidden.
- The assessment period is also used for the money totals, so all sections cover the same 12 complete months.

Risks are grouped so that missing records are not mistaken for a weak business:

| Group | Codes |
| --- | --- |
| Missing or unreliable information | `INSUFFICIENT_HISTORY`, `GAPS_IN_RECORDS`, `INCOMPLETE_RECORDS`, `UNRELIABLE_RECORDS` |
| Potential risk | `LIQUIDITY_SHORTAGE`, `HIGH_LOAN_OBLIGATIONS`, `CUSTOMER_CONCENTRATION_RISK`, `NO_REVENUE_RECORDED` |
| Financial weakness | All other codes |

`NO_REVENUE_RECORDED` is only a potential risk here because the sales may just not be entered. An unknown code is shown as a potential risk.

## 5. Evidence

Each item has a title, source, period, summary, figures, reason it matters and availability (`AVAILABLE`, `PARTIAL`, `UNAVAILABLE`).

| Item | Source |
| --- | --- |
| Transaction history | Transactions |
| Revenue and expenses | Transactions |
| Cash inflow and outflow | Transactions |
| Revenue trend, expense trend | Phase 18 metrics |
| Invoice payment history | Customer invoices and the Phase 18 payment delay metric |
| Outstanding receivables, outstanding payables | Invoices |
| Loan obligations | Loans |
| Data quality | Phase 15 score, through Phase 18 |

Transaction items are `PARTIAL` when fewer than 12 months are recorded. Loans are `PARTIAL` when a balance is missing. No loans recorded is `UNAVAILABLE`, because it does not prove the business has no debt.

## 6. Data completeness

- Profile completeness uses the same 12 checks as the dashboard.
- Financial data completeness comes from Phase 18. Missing data does not count as poor performance, but it lowers the confidence.
- With under 3 complete months there is no score. The other sections still show what is recorded.

## 7. Export

The "Print or save as PDF" button opens the browser's print window. Choosing "Save as PDF" there gives a file.

- It prints the page that is already loaded, so the numbers are the same and no second endpoint is needed.
- Menus, buttons and charts are left out. The monthly table replaces the charts, and all closed details are opened for printing.
- No PDF library was added.
- There is no one-click download and no PDF made on the server.

## 8. Security

- Login is required. Only active members of the business can open it, others get 404.
- Lenders cannot open it, even with a consent grant. Sharing is not part of this phase. Existing consent rules are not changed.
- Customer, supplier and lender names, contact details, invoice numbers and transaction descriptions are not in the response.
- GSTIN and PAN are only shown as recorded or not. The street address is left out.
- A saved PDF is a normal file. The app cannot control who it is sent to.

## 9. Limitations

- All limitations in [FINANCIAL_HEALTH_SCORING.md](./FINANCIAL_HEALTH_SCORING.md) apply here too.
- Everything is self-reported. Nothing is checked with a bank, GST or a credit bureau.
- The bank balance is not recorded, so it is not shown.
- Expenses include loan repayments, but the Phase 18 margin leaves them out. The page says so.
- Older passports are not kept.
- Section titles are translated to Hindi and Marathi. The explanations are in English.
- Four of the five demo businesses spend more than they earn, so their passports show "At risk". Ratnagiri Harvest Foods shows "Healthy".

## 10. Tests

```bash
cd backend
python manage.py test tests.test_phase19_credit_passport --settings=config.settings.test

cd frontend
npx vitest run src/test/phase19.test.tsx
```

Results on 22 December 2026:

| Check | Result |
| --- | --- |
| Phase 19 backend tests | 20 of 20 pass |
| Phase 19 frontend tests | 18 of 18 pass |
| Aggregation tests with 260 transactions | 8 of 8 pass |
| Full backend suite, SQLite and local PostgreSQL 17 | 135 of 135 pass on both |
| Full frontend suite | 127 of 127 pass |
| Type check and production build | Pass |
| Browser check at 1280, 1024, 768 and 375 px | No sideways scrolling, no page errors |
| PDF saved from Chrome | 12 A4 pages for a demo business with full records |

It was not tested on the hosted Neon database.
