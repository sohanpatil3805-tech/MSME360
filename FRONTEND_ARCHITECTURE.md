# MSME360 — Frontend Architecture

> **Phase 3 deliverable** · Stack: React 18, Vite 6, TypeScript, Tailwind CSS v4, React Router v7, TanStack Query v5, Axios, Recharts, i18next / react-i18next, Lucide React.

---

## 1. Architectural Principles

1. **Zero backend financial logic in the browser**: Authoritative financial ratios, health scores, credit readiness scores, working capital estimates, stress signals, forecasts, and simulations belong exclusively in Python (`backend/domain/`). The frontend handles presentation formatting (`src/utils/currency.ts`, `src/utils/format.ts`) and explicitly scoped ledger visualization mapping (`src/features/dashboard/adapters.ts`).
2. **Honest intelligence states**: Unimplemented intelligence modules (`Financial Health`, `Cash Flow Forecasting`, `Working Capital`, `Credit Passport`, `Cashflow Rescue`, `Business Stress Radar`, `Digital Twin`, `Lender Investigation`) display informative pending-backend states rather than fabricated numbers or random data.
3. **Business-scoped server state & isolation**: Every business-specific query in `src/hooks/useQueries.ts` is keyed under `['business', businessId, ...]` and passes `AbortSignal` to Axios. Switching businesses in `BusinessProvider` (`src/hooks/useBusiness.tsx`) removes the previous business's cached queries so stale cross-tenant data never renders.
4. **Website-first responsive layout**: Persistent collapsible deep-slate desktop sidebar (`AppShell` + `Sidebar`), slide-over mobile/tablet drawer, adaptive grids, and horizontally scrollable `FinancialTable` components.

---

## 2. Directory Structure

```text
frontend/src/
├── api/                     # Pure Axios API client, JWT refresh interceptor, typed endpoints
│   ├── client.ts            # BaseURL, AbortSignal/error normalization, single-flight 401 refresh
│   ├── types.ts             # ApiSuccessEnvelope, ApiErrorEnvelope, NormalizedApiError, HealthData
│   ├── auth.ts              # /auth/register/, /login/, /token/refresh/, /logout/, /me/
│   ├── businesses.ts        # /businesses/, /members/
│   ├── financialData.ts     # /data-sources/, /transactions/, /inventory/, /loans/
│   ├── invoices.ts          # /customers/, /suppliers/, /invoices/, /payments/
│   ├── notifications.ts     # /notifications/, /notifications/{id}/read/, /preferences/
│   └── health.ts            # /health/
├── app/
│   ├── providers.tsx        # QueryClientProvider -> AuthProvider -> BusinessProvider
│   └── router.tsx           # Public (/login, /register) + ProtectedRoute -> AppShell routes
├── components/
│   ├── charts/              # ChartCard + 8 reusable Recharts visualizations
│   ├── dashboard/           # MetricCard
│   ├── layout/              # AppShell, Sidebar, TopBar, BusinessSelector, NotificationDropdown, ProtectedRoute
│   └── ui/                  # Button, Card, StatusBadge, FinancialTable, Modal, FormField, EmptyState, ErrorState, LoadingSkeleton, ConfirmDialog, CurrencyDisplay, DateRangeSelector
├── features/
│   ├── auth/                # LoginPage, RegisterPage
│   ├── businesses/          # BusinessForm, BusinessOnboardingModal, BusinessProfilePage
│   ├── dashboard/           # DashboardPage (Business Command Centre) + adapters.ts
│   ├── transactions/        # TransactionsPage
│   ├── invoices/            # InvoicesPage (with partial payments & payment history)
│   ├── customers-suppliers/ # CounterpartiesPage
│   ├── inventory/           # InventoryPage (with atomic movement history)
│   ├── loans/               # LoansPage
│   ├── data-sources/        # DataSourcesPage (metadata registry)
│   ├── notifications/       # NotificationsPage & preferences
│   ├── settings/            # AccountSettingsPage (profile, language, API diagnostics)
│   └── intelligence/        # Credit Passport, Cashflow Rescue, Stress Radar, Digital Twin, Health, Cash Flow, Lender Investigation blueprint pages
├── fixtures/
│   └── demoData.ts          # Dev-only deterministic fixtures (explicitly gated by VITE_ENABLE_DEMO_MODE=true in DEV)
├── hooks/
│   ├── useAuth.tsx          # In-memory access token, sessionStorage refresh restoration, logout cleanup
│   ├── useBusiness.tsx      # Selected business state + cache isolation on switch
│   ├── useQueries.ts        # TanStack Query hooks & mutations
│   ├── useLanguageSync.ts   # i18next + PATCH /auth/me/ persistence
│   └── useHealthCheck.ts    # /health/ query hook
├── i18n/
│   ├── index.ts             # i18next initialization (en fallback)
│   └── locales/{en,mr,hi}/translation.json
├── types/
│   └── api.ts               # Strict TypeScript interfaces matching Django serializers
└── utils/
    ├── currency.ts          # ₹ / INR compact (Lakh/Crore) & full precision formatters
    └── format.ts            # Locale-aware date/timestamp & enum formatters
```

---

## 3. Authentication & Session Lifecycle

1. **Access token in memory**: Stored in a React ref inside `AuthProvider` (`accessTokenRef`) — never persisted to `localStorage`.
2. **Session restoration**: `refresh` token is stored in `sessionStorage` so refreshing the browser tab restores the session via `POST /api/v1/auth/token/refresh/` + `GET /api/v1/auth/me/`.
3. **Automatic 401 refresh**: `apiClient` intercepts `401` responses on protected endpoints, runs a single shared refresh promise, updates the `Authorization: Bearer` header, and retries the request once. If refresh fails, `sessionExpiredMessage` is shown and the user is redirected to `/login`.
4. **Logout**: Calls `POST /api/v1/auth/logout/` to blacklist the refresh token server-side, clears tokens, and clears the entire TanStack Query cache (`queryClient.clear()`).

---

## 4. Development Demo Mode Separation

- Enabled **only** when `import.meta.env.DEV === true` AND `VITE_ENABLE_DEMO_MODE=true`.
- Entered explicitly via **"Open Dev Demo Workspace"** on `/login` — **never** triggered automatically when a production or local API call fails.
- Displays a persistent amber banner (`DEVELOPMENT DEMO MODE — Deterministic fictional business fixtures active`).
- Uses deterministic fictional records in `src/fixtures/demoData.ts` matching exact backend JSON schemas.

---

## 5. Multilingual Coverage (`en`, `mr`, `hi`)

- Implemented with `i18next` and `react-i18next` using separated JSON bundles (`src/i18n/locales/en|mr|hi/translation.json`) and `Noto Sans Devanagari` font fallback.
- **Translated across EN / MR / HI**: Navigation groups and links, authentication screens and validation messages, business profile/onboarding labels, Business Command Centre header/KPI/chart titles, record page headers and primary actions, notifications, account settings, and common controls.
- **Remaining translation coverage (planned in Phases 4–8)**: Granular form field labels inside record CRUD modals (Transactions/Invoices/Inventory/Loans/Data Sources), table column headers, and backend-localized alert templates. User-entered business data is intentionally never auto-translated.

---

## 6. Routing Architecture & Application Shell (Phase 4)

1. **Centralized route registry (`src/app/routes.ts`)**:
   - `ROUTES` defines canonical path constants for public (`/`, `/login`, `/register`), business (`/onboarding`, `/business-profile`), core application (`/dashboard`, `/transactions`, `/invoices`, `/customers`, `/suppliers`, `/counterparties`, `/inventory`, `/loans`, `/data-sources`), financial intelligence (`/cashflow`, `/credit-passport`, `/intelligence/*`), and account (`/notifications`, `/settings`) views.
   - `ROUTE_META` stores access classification (`public` vs `protected`), i18n label keys, fallback labels, and `parentPath` links used by `getRouteMeta()` and `getBreadcrumbs()`.
   - `NAV_GROUPS` organizes `Sidebar` navigation into `Overview`, `Business Management`, `Financial Intelligence`, and `Account` groups.
2. **Code-split router (`src/app/router.tsx`)**:
   - Uses `createBrowserRouter(appRoutes)` with `React.lazy` + `Suspense` for feature pages.
   - Public routes render inside `PublicLayout`; authenticated routes are gated by `ProtectedRoute` and render inside `AppShell` (`AppLayout`).
   - Unknown routes render `NotFoundPage` (`*`) instead of silently redirecting, with navigation back to `/dashboard` or `/login`.
3. **Layout component responsibilities (`src/components/layout/`)**:
   - `PublicLayout`: Header with MSME360 branding and language selector, centered `<main>` outlet, and footer for unauthenticated/public views.
   - `AppShell` (`AppLayout`): Persistent collapsible desktop `Sidebar`, mobile/tablet slide-over drawer, demo-mode status banner, `TopBar` (`Header`), and `PageContainer` wrapping `<Outlet />`.
   - `Sidebar`: Grouped navigation links with active route highlighting (`NavLink` + `matchPaths`) and desktop collapse / mobile close controls.
   - `TopBar` (`Header`): Current page title, `Breadcrumbs`, responsive mobile menu toggle, `BusinessSelector`, `NotificationDropdown`, language switcher, and account menu.
   - `Breadcrumbs`: Hierarchical trail derived from `ROUTE_META` via `getBreadcrumbs(pathname)`.
   - `PageContainer`: Constrains content to `max-w-[1440px]` with `min-w-0` to prevent horizontal overflow.
   - `NotFoundPage`: 404 view for unknown routes.
4. **Adding a new route**:
   1. Add the path constant to `ROUTES` in `src/app/routes.ts`.
   2. Add a corresponding entry in `ROUTE_META` (including `parentPath` for breadcrumbs).
   3. If sidebar-visible, add an item to the appropriate group in `NAV_GROUPS`.
   4. Lazy-import the page component in `src/app/router.tsx` and register it under `appRoutes` wrapped with `withSuspense(...)`.
5. **SPA fallback requirement**:
   - Because `createBrowserRouter` uses HTML5 History (`pushState`) URLs, production web servers (Nginx, Caddy, CloudFront, Vercel, Netlify, or Django static serving) must rewrite non-asset `GET` requests to `/index.html` (HTTP 200) so refreshing nested routes like `/dashboard` or `/credit-passport` loads the SPA rather than a server 404.
