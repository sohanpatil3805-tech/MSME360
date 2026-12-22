import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as cashflowApi from '../api/cashflow';
import { calculateBusinessProfileCompletion } from '../api/dashboard';
import * as financialDataApi from '../api/financialData';
import * as invoicesApi from '../api/invoices';
import * as notificationsApi from '../api/notifications';
import { NormalizedApiError } from '../api/types';
import { ExpenseBreakdownChart } from '../components/charts/ExpenseBreakdownChart';
import { AppShell } from '../components/layout/AppShell';
import { ProtectedRoute } from '../components/layout/ProtectedRoute';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import {
  buildExpenseBreakdown,
  buildLedgerMetrics,
  buildPayablesSummary,
} from '../features/dashboard/adapters';
import {
  DEMO_BUSINESSES,
  DEMO_CUSTOMERS,
  DEMO_INVENTORY,
  DEMO_INVOICES,
  DEMO_NOTIFICATIONS,
  DEMO_TRANSACTIONS,
  DEMO_USER,
} from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';
import type { Business, FinancialTransaction, Invoice } from '../types/api';
import { invoiceSide, ledgerResponses } from './dashboardTotals';

const EMPTY_PAGINATION = {
  count: 0,
  page: 1,
  page_size: 100,
  total_pages: 1,
  next: null,
  previous: null,
};

function setupAuthenticatedMocks(overrides?: {
  businesses?: Business[];
  transactions?: FinancialTransaction[];
  invoices?: Invoice[];
}) {
  window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
  vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
    access: 'access-1',
    refresh: 'refresh-2',
  });
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
  vi.spyOn(authApi, 'logoutAccount').mockResolvedValue(undefined);
  vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(
    overrides?.businesses ?? [DEMO_BUSINESSES[0]],
  );
  vi.spyOn(financialDataApi, 'listTransactions').mockResolvedValue({
    items: overrides?.transactions ?? DEMO_TRANSACTIONS,
    pagination: {
      ...EMPTY_PAGINATION,
      count: (overrides?.transactions ?? DEMO_TRANSACTIONS).length,
    },
  });
  vi.spyOn(invoicesApi, 'listInvoices').mockResolvedValue({
    items: overrides?.invoices ?? DEMO_INVOICES,
    pagination: {
      ...EMPTY_PAGINATION,
      count: (overrides?.invoices ?? DEMO_INVOICES).length,
    },
  });
  const ledger = ledgerResponses(overrides?.transactions ?? DEMO_TRANSACTIONS);
  vi.spyOn(cashflowApi, 'getCashflowSummary').mockResolvedValue(ledger.summary);
  vi.spyOn(cashflowApi, 'getCashflowTrends').mockResolvedValue(ledger.trends);
  vi.spyOn(cashflowApi, 'getCashflowCategories').mockResolvedValue(ledger.categories);
  const invoices = overrides?.invoices ?? DEMO_INVOICES;
  vi.spyOn(cashflowApi, 'getReceivablesSummary').mockResolvedValue(
    invoiceSide('CUSTOMER_INVOICE', invoices),
  );
  vi.spyOn(cashflowApi, 'getPayablesSummary').mockResolvedValue(
    invoiceSide('SUPPLIER_INVOICE', invoices),
  );
  vi.spyOn(invoicesApi, 'listCustomers').mockResolvedValue(DEMO_CUSTOMERS);
  vi.spyOn(financialDataApi, 'listInventoryItems').mockResolvedValue({
    items: DEMO_INVENTORY,
    pagination: { ...EMPTY_PAGINATION, count: DEMO_INVENTORY.length },
  });
  vi.spyOn(notificationsApi, 'listNotifications').mockResolvedValue({
    items: DEMO_NOTIFICATIONS,
    pagination: { ...EMPTY_PAGINATION, count: DEMO_NOTIFICATIONS.length },
  });
}

function renderDashboardApp(initialRoute = '/dashboard') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={[initialRoute]}>
            <Routes>
              <Route path="/login" element={<div>Login Page</div>} />
              <Route element={<ProtectedRoute />}>
                <Route path="/" element={<AppShell />}>
                  <Route path="dashboard" element={<DashboardPage />} />
                  <Route path="transactions" element={<div>Transactions Page</div>} />
                  <Route path="business-profile" element={<div>Business Profile Page</div>} />
                  <Route path="settings" element={<div>Settings Page</div>} />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </BusinessProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

describe('Phase 11: Dashboard integration & visual polish', () => {
  it('redirects unauthenticated users from /dashboard to /login', async () => {
    renderDashboardApp('/dashboard');
    expect(await screen.findByText('Login Page')).toBeInTheDocument();
  });

  it('renders all 6 core KPI cards, business overview, and expense breakdown with live API data', async () => {
    setupAuthenticatedMocks();
    renderDashboardApp('/dashboard');

    const kpiSection = await screen.findByRole('region', { name: /key financial metrics/i });
    expect(within(kpiSection).getByText('Total Revenue')).toBeInTheDocument();
    expect(within(kpiSection).getByText('Total Expenses')).toBeInTheDocument();
    expect(within(kpiSection).getByText('Net Profit')).toBeInTheDocument();
    expect(within(kpiSection).getByText('Available Cash Balance')).toBeInTheDocument();
    expect(within(kpiSection).getByText('Outstanding Receivables')).toBeInTheDocument();
    expect(within(kpiSection).getByText('Outstanding Payables')).toBeInTheDocument();

    await waitFor(() => {
      expect(within(kpiSection).getByText('₹27,55,000.00')).toBeInTheDocument();
    });
    expect(within(kpiSection).getByText('₹19,20,000.00')).toBeInTheDocument();
    expect(within(kpiSection).getByText('₹8,35,000.00')).toBeInTheDocument();
    expect(within(kpiSection).getByText('₹9,05,000.00')).toBeInTheDocument();
    expect(within(kpiSection).getByText('Requires opening balance & bank feed')).toBeInTheDocument();

    // Business Overview card
    expect(screen.getByText('Business Overview')).toBeInTheDocument();
    expect(screen.getByText(/Pune, Maharashtra/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /manage profile/i })).toHaveAttribute(
      'href',
      '/business-profile',
    );
    expect(screen.getByRole('progressbar', { name: /business profile completion/i })).toBeInTheDocument();

    // Expense breakdown section
    expect(screen.getByText('Expense Breakdown')).toBeInTheDocument();
  });

  it('shows honest empty states when a business has no transactions or invoices', async () => {
    setupAuthenticatedMocks({ transactions: [], invoices: [] });
    renderDashboardApp('/dashboard');

    expect(await screen.findByText('No monthly transaction history yet')).toBeInTheDocument();
    expect(screen.getByText('No financial records yet')).toBeInTheDocument();
    expect(screen.getByText('No expense records yet')).toBeInTheDocument();
    expect(screen.getByText('No active invoices recorded')).toBeInTheDocument();
    expect(screen.getByText('No recent transactions')).toBeInTheDocument();
  });

  it('renders loading skeletons while business-scoped queries are pending', async () => {
    setupAuthenticatedMocks();
    vi.spyOn(cashflowApi, 'getCashflowSummary').mockImplementation(() => new Promise(() => {}));
    vi.spyOn(cashflowApi, 'getReceivablesSummary').mockImplementation(() => new Promise(() => {}));

    renderDashboardApp('/dashboard');

    const kpiSection = await screen.findByRole('region', { name: /key financial metrics/i });
    expect(kpiSection.querySelectorAll('[aria-busy="true"]').length).toBeGreaterThan(0);
  });

  it('displays error banner and KPI unavailable states on API failure and retries cleanly', async () => {
    setupAuthenticatedMocks();
    const summarySpy = vi
      .spyOn(cashflowApi, 'getCashflowSummary')
      .mockRejectedValueOnce(
        new NormalizedApiError({
          message: 'Internal server error while loading transactions.',
          code: 'INTERNAL_ERROR',
          status: 500,
          requestId: 'req_dash_500',
        }),
      )
      .mockResolvedValueOnce(ledgerResponses(DEMO_TRANSACTIONS).summary);

    const user = userEvent.setup();
    renderDashboardApp('/dashboard');

    expect(await screen.findByText('Some dashboard data could not be loaded')).toBeInTheDocument();
    expect(
      screen.getAllByText('Internal server error while loading transactions.').length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(3);

    const retryButtons = screen.getAllByRole('button', { name: /retry/i });
    await user.click(retryButtons[0]);

    await waitFor(() => {
      expect(summarySpy).toHaveBeenCalledTimes(2);
    });
    const kpiSection = await screen.findByRole('region', { name: /key financial metrics/i });
    expect(await within(kpiSection).findByText('₹27,55,000.00')).toBeInTheDocument();
  });

  it('supports sidebar navigation, mobile drawer toggle, and logout from sidebar', async () => {
    setupAuthenticatedMocks();
    const logoutSpy = vi.spyOn(authApi, 'logoutAccount').mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderDashboardApp('/dashboard');
    await screen.findByRole('region', { name: /key financial metrics/i });

    // Open mobile navigation drawer
    await user.click(screen.getByRole('button', { name: /open navigation menu/i }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: /close navigation menu/i })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /close navigation menu/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Navigate via sidebar link
    const nav = screen.getByRole('navigation', { name: /main navigation/i });
    await user.click(within(nav).getByRole('link', { name: /transactions/i }));
    expect(await screen.findByText('Transactions Page')).toBeInTheDocument();

    // Logout from sidebar footer
    await user.click(screen.getByRole('button', { name: /sign out/i }));
    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Login Page')).toBeInTheDocument();
  });

  it('computes netProfit, payables summary, expense breakdown, and profile completion accurately', () => {
    const metrics = buildLedgerMetrics(DEMO_TRANSACTIONS);
    expect(metrics.netProfit).toBe(metrics.totalRevenue - metrics.totalExpenses);

    const payables = buildPayablesSummary(DEMO_INVOICES);
    expect(payables.openPayablesCount).toBeGreaterThanOrEqual(0);
    expect(typeof payables.outstandingTotal).toBe('number');

    const breakdown = buildExpenseBreakdown(DEMO_TRANSACTIONS);
    expect(breakdown.length).toBeGreaterThan(0);
    expect(breakdown[0].amount).toBeGreaterThanOrEqual(breakdown[breakdown.length - 1].amount);
    const sumShare = breakdown.reduce((s, item) => s + item.sharePercent, 0);
    expect(sumShare).toBeGreaterThan(99);
    expect(sumShare).toBeLessThanOrEqual(101);

    const { container } = render(
      <div style={{ width: 500, height: 280 }}>
        <ExpenseBreakdownChart data={breakdown} />
      </div>,
    );
    expect(container.querySelector('.recharts-responsive-container')).toBeInTheDocument();

    const fullCompletion = calculateBusinessProfileCompletion(DEMO_BUSINESSES[0]);
    expect(fullCompletion.percent).toBeGreaterThan(50);
    expect(fullCompletion.totalCount).toBe(12);

    const sparseBiz: Business = {
      ...DEMO_BUSINESSES[0],
      gstin: null,
      has_pan: false,
      pan_masked: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      establishment_date: null,
      annual_turnover_range: 'UNDISCLOSED',
      employee_count_range: 'UNDISCLOSED',
      industry: 'OTHER',
    };
    const sparseCompletion = calculateBusinessProfileCompletion(sparseBiz);
    expect(sparseCompletion.percent).toBeLessThan(fullCompletion.percent);
    expect(sparseCompletion.missingFields).toContain('GSTIN or PAN');
    expect(sparseCompletion.missingFields).toContain('City');
  });
});
