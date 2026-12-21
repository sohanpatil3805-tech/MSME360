# MSME360 — Backend Setup & Operations Guide

This guide covers local setup, Neon PostgreSQL configuration, migrations, API documentation, and automated testing for the `backend/` Django modular monolith.

---

## 1. Prerequisites

- **Python** `3.12+` (verified on Python `3.13.5`)
- **Neon PostgreSQL** project/branch (cloud-hosted; no local PostgreSQL server required)

---

## 2. Local Environment Setup

```powershell
cd backend

# 1. Create and activate virtual environment
# (On Windows, if `python` points to the Microsoft Store alias, use `py -3.13` or the full Python 3.13 path.)
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install dependencies
pip install -r requirements.txt

# 3. Create backend/.env from template
Copy-Item .env.example .env
```

---

## 3. Configuring Neon PostgreSQL

In your **Neon Console → Connection Details**:
1. Copy the **Pooled connection string** (hostname contains `-pooler`) into `DATABASE_URL` in `backend/.env`.
2. Copy the **Direct connection string** (hostname without `-pooler`) into `DIRECT_DATABASE_URL` in `backend/.env`.
3. Ensure both URLs include `?sslmode=require` (the backend also defaults `DB_SSLMODE=require`).

Example (placeholders only — never commit `backend/.env`):
```env
DJANGO_ENV=development
DEBUG=true
SECRET_KEY=<generate-a-long-random-50+-char-key>
DATABASE_URL=postgresql://<user>:<password>@ep-example-123456-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
DIRECT_DATABASE_URL=postgresql://<user>:<password>@ep-example-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
```

### How pooled vs. direct routing works
- **Normal API requests (`runserver`, `gunicorn`, WSGI/ASGI)**: use `DATABASE_URL` (`-pooler`). `config/settings/base.py` automatically detects `-pooler`, enables `DISABLE_SERVER_SIDE_CURSORS = True`, and sets `CONN_MAX_AGE = 0` for PgBouncer compatibility.
- **Schema migrations (`migrate`, `makemigrations`, `showmigrations`)**: automatically select `DIRECT_DATABASE_URL` when configured, avoiding PgBouncer transaction-pooling limitations on schema/advisory locks.
- **Offline smoke fallback (only if Neon credentials are not yet available)**: set `USE_SQLITE_FOR_DEV=true` in `backend/.env` (automatically ignored when `DJANGO_ENV=production`).

---

## 4. Database Migrations

```powershell
# Apply all initial migrations against Neon (uses DIRECT_DATABASE_URL automatically)
python manage.py migrate

# Verify migration status
python manage.py showmigrations

# Check Django configuration & model integrity
python manage.py check
```

---

## 5. Running the Development Server

```powershell
python manage.py runserver 127.0.0.1:8000
```

Key URLs once running:
- Health probe: `http://127.0.0.1:8000/api/v1/health/`
- OpenAPI schema: `http://127.0.0.1:8000/api/v1/schema/`
- Swagger UI: `http://127.0.0.1:8000/api/v1/docs/`
- ReDoc UI: `http://127.0.0.1:8000/api/v1/redoc/`

---

## 6. Running Automated Tests

By default, `DJANGO_ENV=test` uses an isolated in-memory SQLite database so tests run deterministically offline:

```powershell
$env:DJANGO_ENV = "test"
python manage.py test -v 2
```

To run the test suite against a dedicated **Neon test branch** (never run tests against production!):

```powershell
$env:DJANGO_ENV = "test"
$env:TEST_DATABASE_URL = "postgresql://<user>:<password>@ep-test-branch.aws.neon.tech/neondb?sslmode=require"
python manage.py test -v 2
```

Validate the OpenAPI schema with zero warnings:

```powershell
$env:DJANGO_ENV = "test"
python manage.py spectacular --validate --file NUL
```

---

## 7. Production Deployment Notes

When `DJANGO_ENV=production`:
- `SECRET_KEY`, `ALLOWED_HOSTS`, and Neon credentials (`PROD_DATABASE_URL` or `DATABASE_URL`) are **mandatory**; missing values raise `ImproperlyConfigured` on startup.
- SSL (`sslmode=require`, `verify-ca`, or `verify-full`) is strictly enforced.
- `SECURE_SSL_REDIRECT`, HSTS (`1 year`), `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, and `X_FRAME_OPTIONS=DENY` are enabled.
- Generate a strong `SECRET_KEY` via:
  ```powershell
  python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
  ```
