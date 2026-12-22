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

---

## 7. Reusable Form & Validation System (Phase 5)

1. **Form Component Architecture (`src/components/forms/`)**:
   - **Basic fields** (`forwardRef`-compatible for React Hook Form `register(...)`): `FormInput`, `FormTextarea`, `FormSelect`, `FormCheckbox`, `FormRadioGroup`, `FormDatePicker`, `FormPasswordInput`, `FormNumberInput`.
   - **Structural components**: `FormField`, `FormLabel`, `FormDescription`, `FormError`, `FormSection`, `FormGroup`, `FormActions`.
   - **Feedback components**: `FormSuccessMessage`, `FormErrorSummary`, `FormLoadingState`.
   - Every field wires `aria-invalid` and `aria-describedby` (`<id>-description` / `<id>-error`), uses semantic `<label htmlFor>` / `<fieldset>` elements, and renders icon + text errors (`role="alert"`).
   - `src/components/ui/FormField.tsx` is preserved for backward compatibility with existing Phase 3 modals.

2. **Validation Architecture (`src/lib/validation/`)**:
   - `patterns.ts`: Shared regex patterns (`INDIAN_MOBILE_REGEX`, `INTERNATIONAL_PHONE_REGEX`, `ISO_DATE_REGEX`).
   - `messages.ts`: `validationMessages` resolving translated strings from `i18n` (`validation.*` keys in `en`, `mr`, `hi`).
   - `helpers.ts`: Composable Zod builders (`requiredString`, `optionalString`, `minLengthString`, `maxLengthString`, `emailField`, `passwordField`, `numericField`, `positiveNumberField`, `dateField`, `phoneField`, `withPasswordConfirmation`).
   - `authSchemas.ts`: `createLoginSchema()` and `createRegisterSchema()` with inferred TypeScript types (`LoginFormValues`, `RegisterFormValues`).

3. **Creating a New Zod Schema & Form with React Hook Form**:
```tsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  FormActions,
  FormGroup,
  FormInput,
  FormNumberInput,
  FormSection,
} from '@/components/forms';
import { emailField, positiveNumberField, requiredString } from '@/lib/validation';

const exampleSchema = z.object({
  contactName: requiredString(),
  contactEmail: emailField(),
  creditLimit: positiveNumberField(),
});

type ExampleFormValues = z.infer<typeof exampleSchema>;

export function ExampleForm({ onSave }: { onSave: (data: ExampleFormValues) => Promise<void> }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ExampleFormValues>({
    resolver: zodResolver(exampleSchema),
    defaultValues: { contactName: '', contactEmail: '', creditLimit: 0 },
  });

  return (
    <form onSubmit={handleSubmit(onSave)} noValidate>
      <FormSection title="Contact Details">
        <FormGroup cols={2}>
          <FormInput
            label="Contact Name"
            required
            error={errors.contactName?.message}
            {...register('contactName')}
          />
          <FormInput
            type="email"
            label="Email"
            required
            error={errors.contactEmail?.message}
            {...register('contactEmail')}
          />
        </FormGroup>
        <FormNumberInput
          label="Credit Limit"
          required
          error={errors.creditLimit?.message}
          {...register('creditLimit')}
        />
        <FormActions
          submitLabel="Save"
          isSubmitting={isSubmitting}
          onReset={() => reset()}
        />
      </FormSection>
    </form>
  );
}
```

4. **Adding Translated Validation Messages**:
   - Add the message key under `validation.*` or `forms.*` in `src/i18n/locales/{en,mr,hi}/translation.json`.
   - Expose a resolver in `src/lib/validation/messages.ts` via `i18n.t('validation.yourKey', { defaultValue: '...' })`.
   - Build schemas inside a factory (e.g. `createMySchema()`) so active locale translations are picked up at validation time.

---

## 8. Registration Interface (Phase 7)

1. **Page & layout**: `src/features/auth/RegisterPage.tsx` renders inside `PublicLayout` at `/register` using reusable `FormInput`, `FormPasswordInput`, `FormSelect`, `FormGroup`, `FormActions`, `Card`, and `ErrorBanner` components, with a link to `/login`.
2. **Backend contract (`POST /api/v1/auth/register/`)**:
   - Sends `{ email, password, first_name, last_name, phone_number, preferred_language, role }` via `useAuth().register()` → `registerAccount()` → centralized `apiClient`.
   - Blank optional `phone_number` is normalized to `null`; `first_name`, `last_name`, and `email` are trimmed. Passwords are never logged.
   - `201 Created` returns `{ user, tokens: { access, refresh } }`, stores the authenticated session, syncs UI language, and navigates to `/` (which resolves to `/dashboard`).
3. **Validation & error handling**:
   - `createRegisterSchema()` in `src/lib/validation/authSchemas.ts` enforces backend serializer limits (`first_name ≤ 75`, `last_name ≤ 75`, `email ≤ 254`, `phone_number ≤ 20`, `10 ≤ password ≤ 128`), optional international phone format, and password confirmation.
   - Inputs include semantic `autoComplete` hints (`given-name`, `family-name`, `email`, `tel`, `new-password`).
   - Backend `400 VALIDATION_ERROR` field details are extracted via `NormalizedApiError.getFieldErrors()` and mapped inline onto matching React Hook Form fields via `setError(...)` (focusing the first failing field).
   - Duplicate email (`409 CONFLICT`), unmapped validation errors, `PERMISSION_DENIED`, and `NETWORK_ERROR` / `TIMEOUT` failures render in `ErrorBanner` while preserving entered fields.
   - React Hook Form's `isSubmitting` state disables the submit button via `FormActions` (`aria-busy="true"`) to prevent duplicate submissions during pending requests.
4. **Tests**: `src/test/phase7.test.tsx` verifies field rendering/autocomplete, empty and invalid validation, exact payload & pending-state duplicate prevention, auto-auth redirect, inline server field-error mapping, `409 CONFLICT` and `NETWORK_ERROR` banner handling, field preservation, and `/login` navigation (complementing password length/mismatch coverage in `src/test/phase3.test.tsx`).

---

## 9. Login & Logout Interface (Phase 8)

1. **Login page (`src/features/auth/LoginPage.tsx`)**:
   - Renders inside `PublicLayout` at `/login` using `FormInput`, `FormPasswordInput`, `FormActions`, `Card`, and `ErrorBanner`, with `autoComplete="email"` / `autoComplete="current-password"`, Enter-key submission, and a link to `/register`.
   - `createLoginSchema()` in `src/lib/validation/authSchemas.ts` validates required password and email format/length (`≤ 254`, matching backend `LoginRequestSerializer`).
   - Calls `useAuth().login()` → `POST /api/v1/auth/login/` (`{ email, password }`). `200 OK` returns `{ user, tokens: { access, refresh } }`, stores the authenticated session, and redirects to `location.state?.from || '/'`.
   - Clears prior field and banner errors on resubmit; maps `400 VALIDATION_ERROR` field details inline via `NormalizedApiError.getFieldErrors()` → `setError(..., { shouldFocus })`. Invalid credentials (`401 AUTHENTICATION_REQUIRED`), `403 PERMISSION_DENIED`, unmapped validation errors, and `NETWORK_ERROR` / `TIMEOUT` failures render in `ErrorBanner` while preserving entered fields.
   - `isSubmitting` disables the submit button (`aria-busy="true"`, `Signing in…`) to prevent duplicate submissions. Credentials are never logged.
2. **Logout flow (`src/components/layout/TopBar.tsx`)**:
   - User account menu triggers `useAuth().logout()` → `POST /api/v1/auth/logout/` (`{ refresh }`, `Authorization: Bearer <access>`).
   - Displays a disabled pending button (`aria-busy="true"`, `auth.signingOut` across EN/HI/MR), keeps the menu open until settled, and prevents repeated clicks.
   - `useAuth().logout()` and `TopBar` both guard errors so expired/failed logout calls still clear local auth state and cached queries and redirect to `/login`.
3. **Tests**: `src/test/phase8.test.tsx` covers login rendering/autocomplete, invalid email blocking, Enter-key submission & pending state, `401` invalid credentials banner, inline `400` field errors, `NETWORK_ERROR`, `/register` navigation, pending logout duplicate prevention, and failed-logout recovery (complementing empty login validation in `src/test/phase3.test.tsx`).

---

## 10. JWT Lifecycle, Storage Trade-offs & Protected Routing (Phase 9)

1. **Token storage strategy & trade-offs**:
   - **Access token (15 min lifetime):** Held strictly in memory (`accessTokenRef` in `src/hooks/useAuth.tsx`) — never written to `localStorage` or `sessionStorage`.
   - **Refresh token (7 day lifetime, rotating + blacklisted after rotation):** Stored in `sessionStorage` (`msme360.refresh_token`) — scoped to the browser tab and cleared on tab close, logout, or session expiration.
   - **Security trade-off:** The existing Django SimpleJWT endpoints return tokens in JSON (`POST /auth/login/`, `/auth/register/`, `/auth/token/refresh/`, `/auth/logout/`) and do not yet issue HttpOnly refresh cookies. Keeping the refresh token in `sessionStorage` avoids `localStorage` cross-session persistence while matching the current backend and future mobile Bearer-token contract. Note that any JavaScript storage remains readable under XSS; migrating the web client to HttpOnly `SameSite` refresh cookies (with CSRF protection) is recommended before production hardening once backend cookie endpoints are approved.
2. **Single-flight refresh & session expiration (`src/hooks/useAuth.tsx`, `src/api/client.ts`)**:
   - Both `AuthProvider` (`inflightRefreshRef`) and `apiClient` (`inflightRefresh`) deduplicate concurrent refresh attempts so rotated refresh tokens are never submitted twice concurrently (protecting against parallel 401 responses and `React.StrictMode` double-mounts).
   - `applyTokens` defensively preserves the existing refresh token if a deployment omits `refresh` in a non-rotating response.
   - On `401`, `apiClient` refreshes once, updates `Authorization: Bearer <access>`, and retries the original request once (`_retry` prevents infinite loops). When concurrent 401s fail the same refresh cycle, `onSessionExpired` fires once via `sessionExpiredNotifiedForCurrentRefresh`.
   - On initial mount with a stored refresh token, `AuthProvider` hydrates via `POST /api/v1/auth/token/refresh/` followed by `GET /api/v1/auth/me/`, clearing all auth/query state (and setting `sessionExpiredMessage` on `401`/`400`) if either step fails.
3. **Protected & guest-only routing (`ProtectedRoute.tsx`, `GuestOnlyRoute.tsx`, `utils/authRedirect.ts`)**:
   - `ProtectedRoute` displays a session-restoration loading state while `isInitializing` is `true`, and redirects unauthenticated users to `/login` preserving `pathname + search + hash` in `location.state.from`.
   - `GuestOnlyRoute` wraps `/login` and `/register` inside `PublicLayout`, preventing auth-form flashes while `isInitializing` is `true` and redirecting authenticated users via `resolveSafeRedirect()` (which blocks external URLs, `//...`, `/login`, and `/register` loops).
   - Unknown routes (`*`) remain accessible via `PublicLayout` + `NotFoundPage`.
4. **Tests**: `src/test/phase9.test.tsx` covers `resolveSafeRedirect`, hydration loading & `/auth/me/` restore, non-rotating refresh fallback, `/auth/me/` failure cleanup, single `onSessionExpired` firing across concurrent failed 401s, single-retry anti-loop protection, `pathname+search+hash` redirect preservation, guest-only redirect without form flash, active-session expiry redirect, and retry success after refresh (complementing Phase 6/7/8 tests).

---

## 11. Business Onboarding — Basic Profile (Phase 10)

1. **Page & routing (`src/features/businesses/OnboardingPage.tsx`)**:
   - Protected route at `/onboarding` (accessible via sidebar `Business Onboarding` and direct URL; never forces existing multi-business users out of `/dashboard`).
   - Built with React Hook Form, Zod (`createBusinessOnboardingSchema()` in `src/lib/validation/businessSchemas.ts`), reusable Phase 5 form components (`FormSection`, `FormGroup`, `FormInput`, `FormTextarea`, `FormSelect`, `FormDatePicker`, `FormActions`), and `ErrorBanner`.
   - Multi-business aware: when the user already has business profiles, displays a summary banner with quick links to `/dashboard` and `/business-profile` while still allowing additional MSME creation.
   - Lender accounts see an informational notice (mirroring backend `403 PERMISSION_DENIED`) instead of the creation form.
2. **Backend contract (`POST /api/v1/businesses/`)**:
   - Authenticated (`IsAuthenticated`); ownership is assigned exclusively from `request.user` (`created_by` + active `OWNER` `BusinessMembership`). Client-supplied owner IDs are ignored.
   - Fields match `BusinessWriteSerializer` exactly: required `business_name` (`≤ 200`); optional `business_type`, `industry`, `registration_type`, `gstin` (15-char Indian GSTIN, unique when non-empty), `establishment_date`, `address`, `city`, `state`, `pincode` (6 digits for India), `country` (default `India`), `annual_turnover_range`, `employee_count_range`, `preferred_currency` (3-letter ISO code, default `INR`).
   - Deliberately excludes sensitive identifiers (`PAN`, `Aadhaar`, bank credentials) during basic onboarding. Fields absent from the backend model (description, business email/phone) are intentionally omitted rather than invented.
3. **Validation, error handling & flow**:
   - Client-side Zod schema validates required name/country, GSTIN format, ISO date, 6-digit Indian pincode, and 3-letter currency code.
   - Backend `400 VALIDATION_ERROR` field errors map inline via `NormalizedApiError.getFieldErrors()` → `setError(..., { shouldFocus })`. Duplicate GSTIN (`409 CONFLICT`), `PERMISSION_DENIED`, and `NETWORK_ERROR` failures render in `ErrorBanner` while preserving entered values.
   - `isSubmitting` / `createBusiness.isPending` disables submit (`aria-busy="true"`) to prevent duplicate business creation.
   - On `201 Created`, refreshes the business list, selects the newly created business, and navigates to `/dashboard`.
4. **Tests**: `src/test/phase10.test.tsx` (7 tests) covers unauthenticated redirect, field rendering (confirming absence of PAN/Aadhaar/bank fields), client validation, payload & pending duplicate prevention + state update + `/dashboard` redirect, inline `400` field errors, `409 CONFLICT` / `NETWORK_ERROR` banner handling, multi-business notice, and lender restriction. `backend/tests/test_phase2_api.py` adds unauthenticated `401`, spoofed `created_by` ownership enforcement, and invalid GSTIN/pincode/currency validation checks.
