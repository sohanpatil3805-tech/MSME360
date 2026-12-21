import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { ProtectedRoute } from '../components/layout/ProtectedRoute';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { BusinessProfilePage } from '../features/businesses/BusinessProfilePage';
import { CounterpartiesPage } from '../features/customers-suppliers/CounterpartiesPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { DataSourcesPage } from '../features/data-sources/DataSourcesPage';
import {
  CashFlowPage,
  CashflowRescuePage,
  CreditPassportPage,
  DigitalTwinPage,
  FinancialHealthPage,
  LenderInvestigationPage,
  StressRadarPage,
} from '../features/intelligence/IntelligenceBlueprintPages';
import { InventoryPage } from '../features/inventory/InventoryPage';
import { InvoicesPage } from '../features/invoices/InvoicesPage';
import { LoansPage } from '../features/loans/LoansPage';
import { NotificationsPage } from '../features/notifications/NotificationsPage';
import { AccountSettingsPage } from '../features/settings/AccountSettingsPage';
import { TransactionsPage } from '../features/transactions/TransactionsPage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: '/',
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'business-profile', element: <BusinessProfilePage /> },
          { path: 'transactions', element: <TransactionsPage /> },
          { path: 'invoices', element: <InvoicesPage /> },
          { path: 'counterparties', element: <CounterpartiesPage /> },
          { path: 'inventory', element: <InventoryPage /> },
          { path: 'loans', element: <LoansPage /> },
          { path: 'data-sources', element: <DataSourcesPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'settings', element: <AccountSettingsPage /> },
          { path: 'intelligence/financial-health', element: <FinancialHealthPage /> },
          { path: 'intelligence/cash-flow', element: <CashFlowPage /> },
          { path: 'intelligence/credit-passport', element: <CreditPassportPage /> },
          { path: 'intelligence/cashflow-rescue', element: <CashflowRescuePage /> },
          { path: 'intelligence/stress-radar', element: <StressRadarPage /> },
          { path: 'intelligence/digital-twin', element: <DigitalTwinPage /> },
          { path: 'intelligence/lender-investigation', element: <LenderInvestigationPage /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);
