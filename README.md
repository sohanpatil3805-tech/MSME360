# MSME360

MSME360 helps small and medium businesses see their finances clearly. It keeps records in one place, scores the health of the business, warns about problems, suggests what to do first and lets the owner test a decision before making it.

**Status:** ready for a local demo. It is not hosted yet. The scores come from fixed rules and are not credit ratings.

## Quick Start (Windows, offline)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:USE_SQLITE_FOR_DEV = "true"
$env:DEMO_OWNER_PASSWORD = "choose-your-own-password"
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_demo_data --all --reference-date 2026-12-22
.\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
```

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` and sign in as `demo.owner@msme360.example` with the password you chose. The password is only read when the account is created for the first time.

## Hackathon Documents

| Document | Contents |
| --- | --- |
| [HACKATHON_SUBMISSION_PACKAGE.md](./docs/HACKATHON_SUBMISSION_PACKAGE.md) | Problem, solution, architecture, methods and limits |
| [DEMO_SCRIPT.md](./docs/DEMO_SCRIPT.md) | Four minute video script |
| [PRESENTATION_ASSETS.md](./docs/PRESENTATION_ASSETS.md) | Slides and screenshots |
| [DEMO_DATA.md](./DEMO_DATA.md) | The five demo businesses |
| [METRIC_SOURCES.md](./docs/METRIC_SOURCES.md) | Where each number comes from |
| [DEPLOYMENT.md](./docs/DEPLOYMENT.md) | Hosting steps and known risks |

---

## Documentation

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Modular monolith design, layer rules, RBAC/tenant isolation, notifications, multilingual strategy, technical risks |
| [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) | Neon PostgreSQL schema, Mermaid ER diagram, decimal precision rules, constraints, indexing |
| [API_DESIGN.md](./API_DESIGN.md) | `/api/v1/` versioning, response/error envelopes, JWT auth, endpoint list |
| [BACKEND_SETUP.md](./BACKEND_SETUP.md) | Neon connection setup, migrations, dev server, OpenAPI docs, and test execution commands |
| [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) | Complete reference for `backend/.env` and `frontend/.env` variables |
| [FRONTEND_ARCHITECTURE.md](./FRONTEND_ARCHITECTURE.md) | React + Vite + TanStack Query + i18next architecture, auth lifecycle, and demo mode boundaries |
| [FRONTEND_SETUP.md](./FRONTEND_SETUP.md) | Frontend local installation, lint/typecheck/test/build, and end-to-end verification |
| [DASHBOARD_DESIGN.md](./DASHBOARD_DESIGN.md) | Business Command Centre layout, KPI states, and 8 Recharts visualization specifications |
| [API_INTEGRATION.md](./API_INTEGRATION.md) | Integrated `/api/v1/` endpoints, caching/invalidation, and query keys |
| [FINANCIAL_HEALTH_SCORING.md](./FINANCIAL_HEALTH_SCORING.md) | Phase 18 scoring rules, weights, missing data handling, API and limitations |
| [CREDIT_PASSPORT.md](./CREDIT_PASSPORT.md) | Phase 19 credit passport contents, API, evidence sources, export and limitations |
| [CASHFLOW_RESCUE_AND_STRESS_RADAR.md](./docs/CASHFLOW_RESCUE_AND_STRESS_RADAR.md) | Phase 20 stress indicators, rescue priorities, API and limitations |
| [BUSINESS_DIGITAL_TWIN_AND_GROWTH_ADVISOR.md](./docs/BUSINESS_DIGITAL_TWIN_AND_GROWTH_ADVISOR.md) | Phase 21 scenario rules, loan estimates, growth advice, API and limitations |
| [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) | 8 gated phases covering all 20 modules, dependency graph, and risk register |

---

## Repository Structure

```text
MSME360/
  render.yaml            hosting settings
  docker-compose.yml     optional local PostgreSQL
  docs/                  submission, demo and feature documents
  backend/
    config/              settings and addresses
    apps/                accounts, businesses, records, invoices, notifications
    domain/engines/      calculation code for scores, warnings and scenarios
    tests/
  frontend/
    src/api/             calls to the backend
    src/features/        one folder for each page
    src/components/      shared parts and charts
    src/i18n/            English, Hindi and Marathi texts
```

---

## Prerequisites

- **Python** 3.12+ (verified on Python 3.13.5)
- **Node.js** 20+ & **npm** 10+ (verified on Node v24.14.1)
- **PostgreSQL 16** (local install or Docker Compose) — SQLite also works for offline use

---

## Local Setup

### 1. Database (PostgreSQL 16 — Recommended)

```powershell
# Copy root env template if customizing ports/credentials
Copy-Item .env.example .env
docker compose up -d postgres
```

> If Docker or PostgreSQL is not installed yet on your machine, you can temporarily set `USE_SQLITE_FOR_DEV=true` in `backend/.env` for offline work. Production settings always require PostgreSQL.

### 2. Backend (Django + DRF)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

Copy-Item .env.example .env
# Edit backend/.env with your local PostgreSQL credentials (or USE_SQLITE_FOR_DEV=true)

python manage.py migrate
python manage.py check
python manage.py runserver 127.0.0.1:8000
```

Verify the health endpoint:

```powershell
curl http://127.0.0.1:8000/api/v1/health/
```

Run backend tests (uses in-memory SQLite automatically unless `DATABASE_URL` or `DB_NAME` is set):

```powershell
$env:DJANGO_ENV = "test"
python manage.py test
```

*(Note: on Windows machines where `python` invokes the Microsoft Store stub, use `py -3.13` or the explicit interpreter path `C:\Users\<you>\AppData\Local\Programs\Python\Python313\python.exe` when creating `.venv`.)*

### 3. Frontend (React + Vite + TypeScript)

In a separate terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:5173` in your browser. Sign in or create an account.

Quality checks:

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

---

## Environment Files

- `.env.example` — Optional `docker-compose.yml` PostgreSQL overrides.
- `backend/.env.example` — Django settings, PostgreSQL connection, CORS/CSRF origins, locale, email, and logging.
- `frontend/.env.example` — `VITE_API_BASE_URL`, timeout, and default fallback language. Never put secrets in `VITE_*` variables.

---

## Limits

- The bank balance is not stored, so the app does not show a cash balance.
- Old scores and scenarios are not saved.
- PDF import is not supported.
- A lender view is not part of this version.
- Longer explanations are in English only.
