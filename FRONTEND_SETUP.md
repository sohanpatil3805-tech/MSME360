# MSME360 — Frontend Setup & Verification Guide

---

## 1. Prerequisites

- **Node.js** `20+` (verified on `v24.14.1`) & **npm** `10+`
- Running **MSME360 Django Backend** at `http://127.0.0.1:8000` (see [BACKEND_SETUP.md](./BACKEND_SETUP.md))

---

## 2. Installation & Configuration

```powershell
cd frontend
npm install
Copy-Item .env.example .env
```

Environment variables (`frontend/.env`):
```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
VITE_API_TIMEOUT_MS=10000
VITE_DEFAULT_LANGUAGE=en
# Set true ONLY for local visual presentation without a live backend:
VITE_ENABLE_DEMO_MODE=false
```

---

## 3. Running Locally

```powershell
npm run dev
```

Open `http://localhost:5173`. Ensure `CORS_ALLOWED_ORIGINS` in `backend/.env` includes `http://localhost:5173`.

---

## 4. Quality & Test Commands

```powershell
# TypeScript type checking
npm run typecheck

# ESLint check
npm run lint

# Automated Vitest + React Testing Library suite
npm run test

# Production build (runs tsc -b + vite build)
npm run build

# Preview production bundle locally (includes SPA fallback)
npm run preview
```

---

## 5. Production SPA Fallback Configuration

MSME360 uses client-side routing (`createBrowserRouter`). Vite's `dev` and `preview` servers handle history fallback automatically, but static hosts and reverse proxies in production must serve `index.html` for unknown non-asset paths so browser refreshes on routes such as `/dashboard`, `/transactions`, or `/credit-passport` do not return a server 404:

- **Nginx**: `try_files $uri $uri/ /index.html;`
- **Netlify (`_redirects`)**: `/* /index.html 200`
- **Vercel (`vercel.json`)**: rewrite `"source": "/(.*)"` to `"destination": "/index.html"`

Unknown routes are then handled in-app by `NotFoundPage`.

---

## 6. End-to-End Local Smoke Check with Django Backend

1. Start the Django backend (`backend/.venv/Scripts/python.exe manage.py runserver 127.0.0.1:8000` using Neon or temporary `USE_SQLITE_FOR_DEV=true` in `backend/.env`).
2. Start Vite (`npm run dev`).
3. Visit `http://localhost:5173/register` and create an account.
4. Create an MSME business profile from the Business Onboarding dialog.
5. Add transactions, customers, invoices, partial payments, inventory items, and loans.
6. Inspect the Business Command Centre dashboard charts, notification bell/page, and Account Settings profile/language persistence, then sign out.
