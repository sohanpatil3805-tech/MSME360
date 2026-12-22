# MSME360 — Environment Variables Reference

Copy the appropriate `.env.example` templates before running services locally:
- [backend/.env.example](./backend/.env.example) → `backend/.env`
- [frontend/.env.example](./frontend/.env.example) → `frontend/.env`
- [.env.example](./.env.example) → `.env` *(only if overriding optional root Compose settings)*

> **Security rule**: Never commit `.env` files, database passwords, `SECRET_KEY`, or `DATA_HASH_KEY` values. All `.env*` files (except `*.env.example`) are excluded in [.gitignore](./.gitignore).

---

## 1. Backend Environment Variables (`backend/.env`)

### Core Runtime & Security
| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DJANGO_ENV` | Yes | `development` | Active profile: `development`, `test`, or `production`. |
| `DEBUG` | Dev only | `true` (dev) / `false` (prod) | Never set `true` in production. |
| `SECRET_KEY` | **Yes (Prod)** | Dev fallback only | Long random Django secret key (minimum 50+ characters recommended). |
| `ALLOWED_HOSTS` | **Yes (Prod)** | `localhost,127.0.0.1` | Comma-separated hostnames permitted to serve the API. |
| `SERVICE_NAME` | No | `msme360-backend` | Reported by `/api/v1/health/`. |
| `API_VERSION` | No | `v1` | Reported by `/api/v1/health/`. |
| `LOG_LEVEL` | No | `INFO` | Python root logger level (`DEBUG`, `INFO`, `WARNING`, `ERROR`). |

### Neon PostgreSQL Configuration
| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | **Yes (Neon)** | — | **Pooled** Neon connection string (`-pooler` host) used for application traffic. |
| `DIRECT_DATABASE_URL` | Recommended | — | **Direct** unpooled Neon connection string used automatically during `migrate` / `makemigrations` / schema commands. |
| `DEV_DATABASE_URL` | No | — | Optional override when `DJANGO_ENV=development` (takes precedence over `DATABASE_URL`). |
| `PROD_DATABASE_URL` | No | — | Optional override when `DJANGO_ENV=production`. |
| `TEST_DATABASE_URL` | No | — | Optional Neon test branch URL when running `DJANGO_ENV=test`. |
| `DB_SSLMODE` | No | `require` | PostgreSQL SSL mode (`require`, `verify-ca`, `verify-full`). Production rejects non-SSL modes. |
| `DB_SSLROOTCERT` | No | — | Optional path to CA certificate if using `verify-full`. |
| `DB_CONNECT_TIMEOUT` | No | `10` | PostgreSQL connection timeout in seconds. |
| `DB_CONN_MAX_AGE` | No | Auto (`0` pooled / `60` direct) | Override persistent connection lifetime in seconds. |
| `USE_DIRECT_DB` | No | `false` | Force `DIRECT_DATABASE_URL` even outside CLI migration commands. |
| `DB_POOLED` | No | Auto from `-pooler` host | Force PgBouncer mode (`DISABLE_SERVER_SIDE_CURSORS=True`). |
| `USE_SQLITE_FOR_DEV` | No | `false` | Offline local smoke-test fallback only (ignored in `production`). |

### Authentication & Sensitive Hashing
| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `JWT_ACCESS_TOKEN_MINUTES` | No | `15` | SimpleJWT access token lifetime (minutes). |
| `JWT_REFRESH_TOKEN_DAYS` | No | `7` | SimpleJWT rotating refresh token lifetime (days). |
| `DATA_HASH_KEY` | Recommended (Prod) | Falls back to `SECRET_KEY` | Dedicated HMAC-SHA256 secret key for irreversible PAN deduplication hashes. |

### CORS, CSRF & Localization
| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `CORS_ALLOWED_ORIGINS` | Yes (with frontend) | `http://localhost:5173,http://127.0.0.1:5173` | Allowed browser origins for the React + Vite frontend. |
| `CSRF_TRUSTED_ORIGINS` | Yes | `http://localhost:5173,http://127.0.0.1:5173` | Trusted origins for CSRF-protected admin/endpoints. |
| `DEFAULT_LANGUAGE` | No | `en` | Default locale (`en`, `mr`, `hi`). |
| `TIME_ZONE` | No | `Asia/Kolkata` | Server/business timezone. |

### Login Limit, Docs and Demo Account
| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `AUTH_THROTTLE_RATE` | No | `20/min` | Login and register tries for each client address. |
| `NUM_PROXIES` | No | `1` in production | Proxies in front of the app. |
| `API_DOCS_ENABLED` | No | on in development, off in production | Swagger and Redoc pages. |
| `DEMO_OWNER_PASSWORD` | No | none | Password of the demo owner, read when the account is created. |

In production `CORS_ALLOWED_ORIGINS` and `ALLOWED_HOSTS` have no default and `SECRET_KEY` needs 50 characters.

### Email
| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `EMAIL_BACKEND` | No | `django.core.mail.backends.console.EmailBackend` | Console in dev; SMTP/SES backend in production. |
| `DEFAULT_FROM_EMAIL` | No | `noreply@msme360.local` | Sender address for transactional emails. |

---

## 2. Frontend Environment Variables (`frontend/.env`)

> Only `VITE_*` variables are exposed to browser code. **Never** put secrets or database credentials in `frontend/.env`.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Yes | `http://127.0.0.1:8000/api/v1` | Base URL for backend REST API calls. |
| `VITE_API_TIMEOUT_MS` | No | `10000` | Axios HTTP timeout in milliseconds. |
| `VITE_DEFAULT_LANGUAGE` | No | `en` | Initial UI fallback language (`en`, `mr`, `hi`). |
