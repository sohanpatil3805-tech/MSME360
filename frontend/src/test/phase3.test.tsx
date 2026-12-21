import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as notificationsApi from '../api/notifications';
import { NormalizedApiError } from '../api/types';
import { RevenueVsExpensesChart } from '../components/charts/RevenueVsExpensesChart';
import { ProtectedRoute } from '../components/layout/ProtectedRoute';
import { FinancialTable, type FinancialColumn } from '../components/ui/FinancialTable';
import {
  DEMO_BUSINESSES,
  DEMO_CUSTOMERS,
  DEMO_INVOICES,
  DEMO_NOTIFICATIONS,
  DEMO_TRANSACTIONS,
  DEMO_USER,
} from '../fixtures/demoData';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import {
  buildInvoiceStatusDistribution,
  buildLedgerMetrics,
  buildMonthlyTransactionSeries,
  buildReceivablesSummary,
} from '../features/dashboard/adapters';
import { NotificationsPage } from '../features/notifications/NotificationsPage';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider, useBusiness } from '../hooks/useBusiness';
import i18n, { changeAppLanguage } from '../i18n';

function createTestWrapper(initialRoute = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BusinessProvider>
            <MemoryRouter initialEntries={[initialRoute]}>{children}</MemoryRouter>
          </BusinessProvider>
        </AuthProvider>
      </QueryClientProvider>
    );
  }

  return { Wrapper, queryClient };
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

describe('Authentication forms and protected routing', () => {
  it('validates empty login fields before calling API', async () => {
    const loginSpy = vi.spyOn(authApi, 'loginAccount');
    const { Wrapper } = createTestWrapper('/login');
    render(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
      </Routes>,
      { wrapper: Wrapper },
    );

    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('validates registration password length and mismatch', async () => {
    const registerSpy = vi.spyOn(authApi, 'registerAccount');
    const { Wrapper } = createTestWrapper('/register');
    render(
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
      </Routes>,
      { wrapper: Wrapper },
    );

    await userEvent.type(screen.getByLabelText(/first name/i), 'Asha');
    await userEvent.type(screen.getByLabelText(/email address/i), 'asha@example.com');
    await userEvent.type(screen.getByLabelText(/^password/i), 'short');
    await userEvent.type(screen.getByLabelText(/confirm password/i), 'different');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(screen.getByText(/at least 10 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('redirects unauthenticated users from protected routes to /login', () => {
    const { Wrapper } = createTestWrapper('/');
    render(
      <Routes>
        <Route path="/login" element={<div>Login Screen</div>} />
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<div>Private Workspace</div>} />
        </Route>
      </Routes>,
      { wrapper: Wrapper },
    );

    expect(screen.getByText('Login Screen')).toBeInTheDocument();
    expect(screen.queryByText('Private Workspace')).not.toBeInTheDocument();
  });

  it('clears expired session on failed refresh restore and redirects to login', async () => {
    window.sessionStorage.setItem('msme360.refresh_token', 'expired-refresh-token');
    vi.spyOn(authApi, 'refreshAuthToken').mockRejectedValue(
      new NormalizedApiError({ message: 'Token expired', code: 'AUTHENTICATION_REQUIRED', status: 401 }),
    );

    const { Wrapper } = createTestWrapper('/');
    render(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<div>Private Workspace</div>} />
        </Route>
      </Routes>,
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(screen.getByText(/sign in to msme360/i)).toBeInTheDocument();
    });
    expect(window.sessionStorage.getItem('msme360.refresh_token')).toBeNull();
  });
});

describe('Business switching and cache isolation', () => {
  it('switches active business and clears previous business queries', async () => {
    window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
    vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
      access: 'access-1',
      refresh: 'refresh-2',
    });
    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
    vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(DEMO_BUSINESSES);

    const { Wrapper, queryClient } = createTestWrapper('/');
    const removeSpy = vi.spyOn(queryClient, 'removeQueries');

    function SwitchTester() {
      const { selectedBusiness, selectBusiness } = useBusiness();
      return (
        <div>
          <span data-testid="active-biz">{selectedBusiness?.business_name ?? 'none'}</span>
          <button type="button" onClick={() => selectBusiness(DEMO_BUSINESSES[1].id)}>
            Switch Biz 2
          </button>
        </div>
      );
    }

    render(<SwitchTester />, { wrapper: Wrapper });

    await waitFor(() => {
      expect(screen.getByTestId('active-biz')).toHaveTextContent('Sahyadri Precision Components');
    });

    await userEvent.click(screen.getByRole('button', { name: 'Switch Biz 2' }));
    expect(screen.getByTestId('active-biz')).toHaveTextContent('Deccan Agro Traders');
    expect(removeSpy).toHaveBeenCalledWith({
      queryKey: ['business', DEMO_BUSINESSES[0].id],
    });
  });
});

describe('FinancialTable, states, and deterministic dashboard charts', () => {
  it('renders rows, empty state, and error state with retry', async () => {
    interface Row {
      id: string;
      label: string;
    }
    const cols: FinancialColumn<Row>[] = [
      { key: 'label', header: 'Item', render: (r) => r.label },
    ];

    const { rerender } = render(
      <FinancialTable columns={cols} rows={[{ id: '1', label: 'Row One' }]} rowKey={(r) => r.id} />,
    );
    expect(screen.getByText('Row One')).toBeInTheDocument();

    rerender(
      <FinancialTable
        columns={cols}
        rows={[]}
        rowKey={(r) => r.id}
        emptyTitle="Nothing here"
        emptyBody="Empty test state"
      />,
    );
    expect(screen.getByText('Nothing here')).toBeInTheDocument();

    const retry = vi.fn();
    rerender(
      <FinancialTable
        columns={cols}
        rows={[]}
        rowKey={(r) => r.id}
        error={new NormalizedApiError({ message: 'Server unavailable', code: 'SERVICE_UNAVAILABLE', status: 503 })}
        onRetry={retry}
      />,
    );
    expect(screen.getByText(/server unavailable/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('computes deterministic ledger/receivables visualizations and renders Recharts cleanly', () => {
    const metrics = buildLedgerMetrics(DEMO_TRANSACTIONS);
    expect(metrics.totalRevenue).toBe(2755000);
    expect(metrics.totalExpenses).toBe(1920000);
    expect(metrics.netCashFlow).toBe(835000);

    const series = buildMonthlyTransactionSeries(DEMO_TRANSACTIONS);
    expect(series.revenueVsExpenses.length).toBe(4);

    const receivables = buildReceivablesSummary(DEMO_INVOICES, DEMO_CUSTOMERS, '2026-12-21');
    expect(receivables.outstandingTotal).toBe(905000);
    expect(receivables.exposureSeries[0].customerName).toBe('Bharat Auto Assemblies Ltd');

    const statusDist = buildInvoiceStatusDistribution(DEMO_INVOICES, '2026-12-21');
    expect(statusDist.find((b) => b.status === 'PAID')?.count).toBe(1);
    expect(statusDist.find((b) => b.status === 'OVERDUE')?.count).toBe(1);

    const { container } = render(
      <div style={{ width: 600, height: 300 }}>
        <RevenueVsExpensesChart data={series.revenueVsExpenses} />
      </div>,
    );
    expect(container.querySelector('.recharts-responsive-container')).toBeInTheDocument();
  });
});

describe('Multilingual switching and notification read workflow', () => {
  it('switches UI translations across EN, MR, and HI', async () => {
    expect(i18n.t('nav.overview')).toBe('Overview');
    changeAppLanguage('mr');
    expect(i18n.t('nav.overview')).toBe('आढावा');
    changeAppLanguage('hi');
    expect(i18n.t('nav.overview')).toBe('अवलोकन');
  });

  it('marks unread notification as read via notifications API', async () => {
    window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
    vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
      access: 'access-1',
      refresh: 'refresh-2',
    });
    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
    vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(DEMO_BUSINESSES);
    vi.spyOn(notificationsApi, 'listNotifications').mockResolvedValue({
      items: DEMO_NOTIFICATIONS,
      pagination: { count: 1, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
    });
    vi.spyOn(notificationsApi, 'getNotificationPreferences').mockResolvedValue({
      id: 'pref-1',
      in_app_enabled: true,
      email_enabled: true,
      push_enabled: false,
      financial_alerts_enabled: true,
      overdue_invoice_alerts_enabled: true,
      credit_readiness_alerts_enabled: true,
      cashflow_risk_alerts_enabled: true,
      preferred_language: 'en',
      updated_at: '2026-12-21T10:00:00Z',
    });
    const markSpy = vi.spyOn(notificationsApi, 'markNotificationRead').mockResolvedValue({
      ...DEMO_NOTIFICATIONS[0],
      is_read: true,
      read_at: '2026-12-21T12:00:00Z',
    });

    const { Wrapper } = createTestWrapper('/notifications');
    render(
      <Routes>
        <Route path="/notifications" element={<NotificationsPage />} />
      </Routes>,
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(screen.getByText('Invoice SPC-2026-101 is overdue')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /mark as read/i }));
    await waitFor(() => {
      expect(markSpy).toHaveBeenCalledWith(DEMO_NOTIFICATIONS[0].id);
    });
  });
});
