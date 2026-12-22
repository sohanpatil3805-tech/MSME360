import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { GuestOnlyRoute } from '../components/layout/GuestOnlyRoute';
import { NotFoundPage } from '../components/layout/NotFoundPage';
import { ProtectedRoute } from '../components/layout/ProtectedRoute';
import { PublicLayout } from '../components/layout/PublicLayout';
import { LoadingSkeleton } from '../components/ui/LoadingSkeleton';
import { ROUTES } from './routes';

const LoginPage = lazy(() =>
  import('../features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('../features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const OnboardingPage = lazy(() =>
  import('../features/businesses/OnboardingPage').then((m) => ({ default: m.OnboardingPage })),
);
const BusinessProfilePage = lazy(() =>
  import('../features/businesses/BusinessProfilePage').then((m) => ({
    default: m.BusinessProfilePage,
  })),
);
const CounterpartiesPage = lazy(() =>
  import('../features/customers-suppliers/CounterpartiesPage').then((m) => ({
    default: m.CounterpartiesPage,
  })),
);
const DashboardPage = lazy(() =>
  import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const DataSourcesPage = lazy(() =>
  import('../features/data-sources/DataSourcesPage').then((m) => ({ default: m.DataSourcesPage })),
);
const DataQualityPage = lazy(() =>
  import('../features/data-quality/DataQualityPage').then((m) => ({ default: m.DataQualityPage })),
);
const CashFlowPage = lazy(() =>
  import('../features/cashflow/CashFlowPage').then((m) => ({
    default: m.CashFlowPage,
  })),
);
const AnalyticsPage = lazy(() =>
  import('../features/analytics/AnalyticsPage').then((m) => ({
    default: m.AnalyticsPage,
  })),
);
const CashflowRescuePage = lazy(() =>
  import('../features/intelligence/IntelligenceBlueprintPages').then((m) => ({
    default: m.CashflowRescuePage,
  })),
);
const CreditPassportPage = lazy(() =>
  import('../features/intelligence/IntelligenceBlueprintPages').then((m) => ({
    default: m.CreditPassportPage,
  })),
);
const DigitalTwinPage = lazy(() =>
  import('../features/intelligence/IntelligenceBlueprintPages').then((m) => ({
    default: m.DigitalTwinPage,
  })),
);
const FinancialHealthPage = lazy(() =>
  import('../features/intelligence/IntelligenceBlueprintPages').then((m) => ({
    default: m.FinancialHealthPage,
  })),
);
const LenderInvestigationPage = lazy(() =>
  import('../features/intelligence/IntelligenceBlueprintPages').then((m) => ({
    default: m.LenderInvestigationPage,
  })),
);
const StressRadarPage = lazy(() =>
  import('../features/intelligence/IntelligenceBlueprintPages').then((m) => ({
    default: m.StressRadarPage,
  })),
);
const InventoryPage = lazy(() =>
  import('../features/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })),
);
const InvoicesPage = lazy(() =>
  import('../features/invoices/InvoicesPage').then((m) => ({ default: m.InvoicesPage })),
);
const LoansPage = lazy(() =>
  import('../features/loans/LoansPage').then((m) => ({ default: m.LoansPage })),
);
const NotificationsPage = lazy(() =>
  import('../features/notifications/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
);
const AccountSettingsPage = lazy(() =>
  import('../features/settings/AccountSettingsPage').then((m) => ({
    default: m.AccountSettingsPage,
  })),
);
const TransactionsPage = lazy(() =>
  import('../features/transactions/TransactionsPage').then((m) => ({
    default: m.TransactionsPage,
  })),
);

function RouteLoadingFallback() {
  return (
    <div className="rounded-xl border border-border bg-surface p-6 shadow-xs">
      <LoadingSkeleton lines={5} />
    </div>
  );
}

function withSuspense(node: ReactNode) {
  return <Suspense fallback={<RouteLoadingFallback />}>{node}</Suspense>;
}

export const appRoutes: RouteObject[] = [
  // Public guest-only authentication routes
  {
    element: <PublicLayout />,
    children: [
      {
        element: <GuestOnlyRoute />,
        children: [
          { path: ROUTES.LOGIN, element: withSuspense(<LoginPage />) },
          { path: ROUTES.REGISTER, element: withSuspense(<RegisterPage />) },
        ],
      },
    ],
  },

  // Protected application routes
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: ROUTES.HOME,
        element: <AppShell />,
        children: [
          { index: true, element: <Navigate to={ROUTES.DASHBOARD} replace /> },
          { path: 'dashboard', element: withSuspense(<DashboardPage />) },
          { path: 'onboarding', element: withSuspense(<OnboardingPage />) },
          { path: 'business-profile', element: withSuspense(<BusinessProfilePage />) },
          { path: 'transactions', element: withSuspense(<TransactionsPage />) },
          { path: 'invoices', element: withSuspense(<InvoicesPage />) },
          {
            path: 'customers',
            element: withSuspense(<CounterpartiesPage key="customers" initialTab="customers" />),
          },
          {
            path: 'suppliers',
            element: withSuspense(<CounterpartiesPage key="suppliers" initialTab="suppliers" />),
          },
          { path: 'counterparties', element: withSuspense(<CounterpartiesPage />) },
          { path: 'inventory', element: withSuspense(<InventoryPage />) },
          { path: 'loans', element: withSuspense(<LoansPage />) },
          { path: 'data-sources', element: withSuspense(<DataSourcesPage />) },
          { path: 'data-quality', element: withSuspense(<DataQualityPage />) },
          { path: 'notifications', element: withSuspense(<NotificationsPage />) },
          { path: 'settings', element: withSuspense(<AccountSettingsPage />) },
          { path: 'cashflow', element: withSuspense(<CashFlowPage />) },
          { path: 'analytics', element: withSuspense(<AnalyticsPage />) },
          { path: 'credit-passport', element: withSuspense(<CreditPassportPage />) },
          {
            path: 'intelligence/financial-health',
            element: withSuspense(<FinancialHealthPage />),
          },
          { path: 'intelligence/cash-flow', element: withSuspense(<CashFlowPage />) },
          {
            path: 'intelligence/credit-passport',
            element: withSuspense(<CreditPassportPage />),
          },
          {
            path: 'intelligence/cashflow-rescue',
            element: withSuspense(<CashflowRescuePage />),
          },
          { path: 'intelligence/stress-radar', element: withSuspense(<StressRadarPage />) },
          { path: 'intelligence/digital-twin', element: withSuspense(<DigitalTwinPage />) },
          {
            path: 'intelligence/lender-investigation',
            element: withSuspense(<LenderInvestigationPage />),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },

  // Top-level unknown route fallback
  {
    path: '*',
    element: (
      <PublicLayout>
        <NotFoundPage />
      </PublicLayout>
    ),
  },
];

export const router = createBrowserRouter(appRoutes);
