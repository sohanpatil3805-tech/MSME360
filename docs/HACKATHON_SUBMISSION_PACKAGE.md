# MSME360: Hackathon Submission Package

## A. Problem

Small businesses often keep sales, bills and loans in separate places. The owner sees that money is short only when a payment is already due. A bank asks for organised records that the owner does not have. Big decisions, such as taking a loan or hiring, are made without checking what they do to the cash.

## B. Solution

MSME360 keeps the records of a business in one place and works out four things from them: how healthy the business is, what is going wrong, what to do first, and what a decision would change. Every result shows the numbers behind it.

## C. Users

- Owners of small and medium businesses
- Accountants and staff who are added to a business as members

A lender view is not part of this version. An owner can save the Credit Passport as a PDF and share it.

## D. Features

| Feature | What it does |
| --- | --- |
| Records | Transactions, invoices, payments, customers, suppliers, stock and loans |
| Import | CSV and XLSX files with column mapping, preview and duplicate checks |
| Data Quality | Finds missing, doubtful and duplicate records |
| Cash Flow and Analytics | Totals, monthly trends, ageing of unpaid invoices, forecast |
| Financial Health | Score from 0 to 100 with six components and reasons |
| Credit Passport | Summary of profile, records and score, can be printed |
| Stress Radar | Ten warning indicators with a stress score |
| Cashflow Rescue | List of actions in order of importance |
| Digital Twin | Compares a "what if" case with the normal forecast |
| Growth Advisor | Growth ideas, and problems to fix first |

The menu and main titles are in English, Hindi and Marathi. Longer explanations are in English.

## E. What is different

- The same records and the same calculation code are used on every page. An automatic test checks that the pages agree.
- Every score can be opened to see its evidence.
- When data is missing the app says so. It does not fill the gap with a guess.
- A simulation never changes the real records.

## F. Technology

| Part | Used |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, Recharts |
| Backend | Python, Django 5, Django REST Framework, JWT login |
| Database | PostgreSQL (SQLite for offline work) |
| Tests | Django test runner, Vitest |

The scores come from fixed rules. No machine learning model and no AI service is used.

## G. System architecture

```mermaid
flowchart TB
    User["Business owner in a browser"] --> Web["React app"]
    Web -->|"HTTPS and JWT"| API["Django REST API under /api/v1"]
    API --> Access["Membership check for the business"]
    Access --> Services["Services in apps/financial_data"]
    Services --> Engines["Calculation code in domain/engines"]
    Services --> DB[("PostgreSQL")]
```

## H. Backend

- `apps/` has one folder for each area: accounts, businesses, memberships, financial data, invoices, notifications, audit.
- `domain/engines/` has the calculations. They get plain values, use `Decimal` for money and do not read the database.
- The services load the records, call the engines and return the result.
- Every address under a business checks the membership of the user first.

## I. Frontend

- `api/` has the typed calls to the backend, `features/` has one folder for each page, `components/` has the shared parts.
- The server calculates totals and scores. The browser only shows them.
- Pages are loaded when they are opened.

## J. Data flow

```mermaid
flowchart LR
    Entry["Typed records"] --> Store[("Business records")]
    File["CSV or XLSX file"] --> Check["Mapping, preview, duplicate check"] --> Store
    Store --> Totals["Cash flow and invoice totals"]
    Totals --> Forecast["Forecast"]
    Totals --> Health["Financial Health"]
    Health --> Passport["Credit Passport"]
    Totals --> Stress["Stress Radar"]
    Forecast --> Stress
    Stress --> Rescue["Cashflow Rescue"]
    Forecast --> Twin["Digital Twin"]
    Health --> Twin
    Stress --> Twin
    Stress --> Growth["Growth Advisor"]
```

## K. Order of the calculations

1. Add up complete months of transactions and the open invoices.
2. Score six health components and combine them.
3. Check ten stress indicators and give each a severity.
4. Turn the detected risks into actions and sort them.
5. Make a forecast from the last months.
6. Apply a scenario to that forecast and calculate the scores again.

The source of every number is listed in [METRIC_SOURCES.md](./METRIC_SOURCES.md).

## L. Financial Health score

The components are cash flow, revenue stability, profitability, debt burden, receivables and payables, and data reliability. Each metric is placed between a bad and a good limit, then the weights are applied. The weights were chosen by judgement. They were not tested against real loan results, so this is **not a credit score**. Details: [FINANCIAL_HEALTH_SCORING.md](../FINANCIAL_HEALTH_SCORING.md).

## M. Security

- Passwords are hashed with Argon2. Access tokens last 15 minutes. Refresh tokens change on each use.
- A user only reaches businesses where they are a member. A test calls every business address as a stranger and as a visitor.
- Login and registration are limited to 20 tries a minute for each address.
- Imports accept only CSV and XLSX up to 5 MB and 2,000 rows.
- Production does not start without a strong secret key, a list of hosts, a list of allowed origins and an encrypted database connection.

Open points are in [DEPLOYMENT.md](./DEPLOYMENT.md), under Known risks.

## N. Demo data

Five fictional businesses with 12 months of records are created by one command. The same seed and date give the same records. See [DEMO_DATA.md](../DEMO_DATA.md).

## O. Digital Twin method

The normal case is the forecast of the app. The user changes revenue, costs, payment delay or adds a loan. More sales also raise material costs. Late payment moves money to a later month and does not delete it. Loan money is not counted as income. The result is an estimate and not a promise. Details: [BUSINESS_DIGITAL_TWIN_AND_GROWTH_ADVISOR.md](./BUSINESS_DIGITAL_TWIN_AND_GROWTH_ADVISOR.md).

## P. Demo

The script is in [DEMO_SCRIPT.md](./DEMO_SCRIPT.md) and the slides are described in [PRESENTATION_ASSETS.md](./PRESENTATION_ASSETS.md).

## Q. Limits and next steps

Limits today:

- The bank balance is not stored, so no cash balance is shown.
- Old scores and scenarios are not saved.
- Records are entered by the user. Nothing is checked with a bank, GST or a credit bureau.
- PDF import and scanning of paper bills are not supported.
- The app was tested on local computers and is not hosted yet.

Possible next steps: bank statement balance, score history, saved scenarios, a lender view with the consent of the owner, and testing the weights with real data.
