# MSME360

**MSME360** is a modular, production-minded FinTech platform for MSME financial intelligence, working-capital diagnostics, explainable credit readiness, business simulation, and lender investigation.

> **Current status: Phase 3 — Frontend Foundation, Website & Financial Intelligence Dashboard complete.**
> Authenticated responsive website (`AppShell`, deep-slate collapsible sidebar, Business Command Centre dashboard, 8 reusable Recharts chart components, financial records workspace, notifications & preferences, EN/MR/HI i18next localization, and dev-only demo mode) integrated with the Phase 2 Django REST API (`/api/v1/`).

---

## Documentation

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Modular monolith design, layer rules, RBAC/tenant isolation, notifications, multilingual strategy, technical risks |
| [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) | Neon PostgreSQL schema, Mermaid ER diagram, decimal precision rules, constraints, indexing |
| [API_DESIGN.md](./API_DESIGN.md) | `/api/v1/` versioning, response/error envelopes, JWT auth, Phase 2 implemented endpoint catalog |
| [BACKEND_SETUP.md](./BACKEND_SETUP.md) | Neon connection setup, migrations, dev server, OpenAPI docs, and test execution commands |
| [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) | Complete reference for `backend/.env` and `frontend/.env` variables |
| [FRONTEND_ARCHITECTURE.md](./FRONTEND_ARCHITECTURE.md) | React + Vite + TanStack Query + i18next architecture, auth lifecycle, and demo mode boundaries |
| [FRONTEND_SETUP.md](./FRONTEND_SETUP.md) | Frontend local installation, lint/typecheck/test/build, and end-to-end verification |
| [DASHBOARD_DESIGN.md](./DASHBOARD_DESIGN.md) | Business Command Centre layout, KPI states, and 8 Recharts visualization specifications |
| [API_INTEGRATION.md](./API_INTEGRATION.md) | Integrated `/api/v1/` endpoints, caching/invalidation, and missing Phase 4–5 backend endpoints |
| [FINANCIAL_HEALTH_SCORING.md](./FINANCIAL_HEALTH_SCORING.md) | Phase 18 scoring rules, weights, missing data handling, API and limitations |
| [CREDIT_PASSPORT.md](./CREDIT_PASSPORT.md) | Phase 19 credit passport contents, API, evidence sources, export and limitations |
| [CASHFLOW_RESCUE_AND_STRESS_RADAR.md](./docs/CASHFLOW_RESCUE_AND_STRESS_RADAR.md) | Phase 20 stress indicators, rescue priorities, API and limitations |
| [BUSINESS_DIGITAL_TWIN_AND_GROWTH_ADVISOR.md](./docs/BUSINESS_DIGITAL_TWIN_AND_GROWTH_ADVISOR.md) | Phase 21 scenario rules, loan estimates, growth advice, API and limitations |
| [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) | 8 gated phases covering all 20 modules, dependency graph, and risk register |

---

## Repository Structure

```text
MSME360/
├── ARCHITECTURE.md
├── DATABASE_DESIGN.md
├── API_DESIGN.md
├── DEVELOPMENT_ROADMAP.md
├── docker-compose.yml         # Optional local PostgreSQL 16 container
├── .env.example               # Top-level Postgres compose reference
├── backend/                   # Django + DRF modular monolith
│   ├── config/                # Split settings (base / development / test / production)
│   ├── apps/core/             # Base UUID/timestamp models, AuditLog, RBAC, envelopes, health probe
│   ├── apps/accounts/         # Custom User (UUID PK, role, preferred_language: en/mr/hi)
│   ├── domain/                # Pure Python Decimal calculation layer (zero DRF/HTTP imports)
│   ├── intelligence/          # Pluggable OCR / forecasting / risk adapter contracts
│   └── tests/                 # Foundation & health-check tests
└── frontend/                  # React + Vite + TypeScript + Tailwind CSS + Recharts + Axios
    └── src/
        ├── api/               # Axios client, normalized error handling, health probe
        ├── app/               # Router, providers, Phase 1 role-lens preview context
        ├── components/        # Responsive AppShell & reusable UI primitives
        ├── features/          # Overview, planned module blueprints, settings/diagnostics
        ├── i18n/              # Separated EN / MR / HI translation JSON bundles
        ├── lib/               # Presentation-only helpers (cn, locale timestamp formatter)
        └── types/             # Roles & 20-module architecture registry
```

---

## Prerequisites

- **Python** 3.12+ (verified on Python 3.13.5)
- **Node.js** 20+ & **npm** 10+ (verified on Node v24.14.1)
- **PostgreSQL 16** (local install or Docker Compose) — optional SQLite fallback is available solely for Phase 1 local smoke checks

---

## Local Setup

### 1. Database (PostgreSQL 16 — Recommended)

```powershell
# Copy root env template if customizing ports/credentials
Copy-Item .env.example .env
docker compose up -d postgres
```

> If Docker or PostgreSQL is not installed yet on your machine, you can temporarily set `USE_SQLITE_FOR_DEV=true` in `backend/.env` for Phase 1 local smoke testing. Production settings always require PostgreSQL.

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

Open `http://localhost:5173` in your browser. The app immediately probes `GET http://127.0.0.1:8000/api/v1/health/` and displays live backend connectivity, database engine/status, latency, API version, supported locales, and `X-Request-ID`.

Quality checks:

```powershell
npm run typecheck
npm run build
```

---

## Environment Files

- `.env.example` — Optional `docker-compose.yml` PostgreSQL overrides.
- `backend/.env.example` — Django settings, PostgreSQL connection, CORS/CSRF origins, locale, email, and logging.
- `frontend/.env.example` — `VITE_API_BASE_URL`, timeout, and default fallback language. Never put secrets in `VITE_*` variables.

---

## Notes on Phase 1 Boundaries

- **Zero fake financial data**: No hardcoded KPIs, mock cash-flow charts, or fabricated ML predictions are included.
- **Recharts** is installed for Phase 4+ visualizations once backend-computed financial series exist.
- **Role Lens** in the UI sidebar is a Phase 1 navigation preview only; real JWT authentication and server-side RBAC enforcement land in Phase 2.
