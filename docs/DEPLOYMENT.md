# Deployment

The project is not hosted yet. The settings below were checked on a local computer only. Render, Vercel and Neon were not tested.

## What runs where

| Part | Runs as | File |
| --- | --- | --- |
| Backend | Gunicorn with WhiteNoise for the admin files | `render.yaml` |
| Frontend | Static files from `npm run build` | `render.yaml` or `frontend/vercel.json` |
| Database | PostgreSQL, for example Neon | `DATABASE_URL` |

Gunicorn runs on Linux only. On Windows use `manage.py runserver` for local work.

## Backend variables

| Name | Needed | Meaning |
| --- | --- | --- |
| `DJANGO_ENV` | yes | `production` |
| `SECRET_KEY` | yes | random value, 50 characters or more |
| `DATABASE_URL` | yes | pooled PostgreSQL address with `sslmode=require` |
| `DIRECT_DATABASE_URL` | with Neon | direct address, used for migrations |
| `ALLOWED_HOSTS` | yes | host of the API, without `https://` |
| `CORS_ALLOWED_ORIGINS` | yes | address of the frontend, with `https://` |
| `CSRF_TRUSTED_ORIGINS` | for the admin site | address of the API, with `https://` |
| `NUM_PROXIES` | no | proxies in front of the app, 1 by default |
| `AUTH_THROTTLE_RATE` | no | login and register limit, `20/min` by default |
| `API_DOCS_ENABLED` | no | `true` shows Swagger, off by default |

The server does not start if a required value is missing. Make a secret key with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(60))"
```

The frontend needs one value while it is built: `VITE_API_BASE_URL`, for example `https://your-api-host/api/v1`.

## Steps on Render

1. Create a PostgreSQL database and copy its pooled and direct addresses.
2. In Render choose New, Blueprint, and pick this repository. It reads `render.yaml`.
3. Type the values of the variables above.
4. After the first deploy, put the real frontend address in `CORS_ALLOWED_ORIGINS` and the real API address in `VITE_API_BASE_URL`, then deploy both again.
5. Open `https://your-api-host/api/v1/health/`. It must answer with status `ok`.
6. Open the frontend, register an account and reload a page such as `/analytics`. It must not show a 404 of the host.

The start command runs the migrations before the server starts. For Vercel, import the `frontend` folder instead of using the static site from `render.yaml`.

## Demo data on the hosted site

Set `DEMO_OWNER_PASSWORD` in the shell of the backend to a password you choose, then run:

```bash
python manage.py seed_demo_data --all
```

Without that variable the demo account gets no usable password in production. `--reset` is blocked in production.

## Rollback

1. In Render open the service, choose an older deploy and press Rollback.
2. Take a database backup or a Neon branch before each release. If a migration has to be undone, run `python manage.py migrate <app> <previous migration>` or go back to the backup.

## Before going live

```bash
python manage.py check --deploy
python manage.py makemigrations --check
```

`check --deploy` prints notes from the API schema tool (`drf_spectacular`). These are about the Swagger page and not about security.

## Known risks

- The login limit is kept in the memory of each server process. With two workers the real limit can be twice as high. A shared cache such as Redis would fix this.
- There is no error tracking service and no automatic backup in this repository.
- The refresh token is kept in browser storage, so a cross-site scripting bug could read it. React escapes all text and the code does not insert raw HTML.
