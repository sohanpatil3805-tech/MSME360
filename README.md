# MSME360

**MSME360** is a modular, production-minded FinTech platform for MSME financial intelligence, working-capital diagnostics, explainable credit readiness, business simulation, and lender investigation.

> **Current status: Phase 2 — Database Architecture & Backend Core complete.**
> Neon PostgreSQL configuration (pooled + direct migrations + SSL), modular Django apps (`accounts`, `businesses`, `memberships`, `financial_data`, `invoices`, `notifications`, `audit`), JWT authentication, business-level isolation, explicit consent grants, OpenAPI docs (`/api/v1/docs/`), and the Phase 1 React + Vite + TypeScript frontend foundation are implemented. Financial scoring, forecasting, OCR, and Digital Twin engines remain deferred to Phases 3–8.

---

## Documentation

| Document | Contents |
| --- | --- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Modular monolith design, layer rules, RBAC/tenant isolation, notifications, multilingual strategy, technical risks |
| [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) | Neon PostgreSQL schema, Mermaid ER diagram, decimal precision rules, constraints, indexing |
| [API_DESIGN.md](./API_DESIGN.md) | `/api/v1/` versioning, response/error envelopes, JWT auth, Phase 2 implemented endpoint catalog |
| [BACKEND_SETUP.md](./BACKEND_SETUP.md) | Neon connection setup, migrations, dev server, OpenAPI docs, and test execution commands |
| [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) | Complete reference for `backend/.env` and `frontend/.env` variables |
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
