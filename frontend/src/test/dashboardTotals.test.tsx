import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as cashflowApi from '../api/cashflow';
import * as financialDataApi from '../api/financialData';
import * as invoicesApi from '../api/invoices';
import * as notificationsApi from '../api/notifications';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { filterTransactionsByPeriod, toExpenseBreakdown } from '../features/dashboard/adapters';
import { useInvoiceTotals, useLedgerTotals } from '../features/dashboard/useDashboardTotals';
import { DEMO_BUSINESSES, DEMO_TRANSACTIONS, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';
import { invoiceSide, ledgerResponses } from './dashboardTotals';

const BUSINESS_ID = DEMO_BUSINESSES[0].id;

// 260 sales of 1000 rupees, 20 in each of 13 months
const LEDGER = Array.from({ length: 260 }, (_, index) => {
  const month = Math.floor(index / 20);
  const day = month === 0 ? '2025-12-05' : `2026-${String(month).padStart(2, '0')}-05`;
  return {
    ...DEMO_TRANSACTIONS[0],
    id: `tx-${index}`,
    transaction_date: day,
    transaction_type: 'SALES' as const,
    direction: 'CREDIT' as const,
    amount: '1000.00',
  };
});

function page(count: number) {
  return { count, page: 1, page_size: 5, total_pages: 52, next: null, previous: null };
}

function mockApis() {
  window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
  vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({ access: 'a', refresh: 'r' });
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
  vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue([DEMO_BUSINESSES[0]]);
  vi.spyOn(notificationsApi, 'listNotifications').mockResolvedValue({
    items: [],
    pagination: page(0),
  });
  vi.spyOn(financialDataApi, 'listInventoryItems').mockResolvedValue({
    items: [],
    pagination: page(0),
  });
  const full = ledgerResponses(LEDGER);
  const recent = ledgerResponses(LEDGER.slice(-120));
  const responses = {
    transactions: vi
      .spyOn(financialDataApi, 'listTransactions')
      .mockResolvedValue({ items: LEDGER.slice(0, 5), pagination: page(260) }),
    invoices: vi.spyOn(invoicesApi, 'listInvoices'),
    summary: vi
      .spyOn(cashflowApi, 'getCashflowSummary')
      .mockImplementation(async (_id, params) =>
        params?.period === '180d' ? recent.summary : full.summary,
      ),
    trends: vi.spyOn(cashflowApi, 'getCashflowTrends').mockResolvedValue(full.trends),
    categories: vi.spyOn(cashflowApi, 'getCashflowCategories').mockResolvedValue({
      ...full.categories,
      expenses: Array.from({ length: 9 }, (_, index) => ({
        category: `CATEGORY_${index}`,
        amount: '100.00',
        count: 1,
        share_percent: 11.1,
      })),
    }),
    receivables: vi.spyOn(cashflowApi, 'getReceivablesSummary').mockResolvedValue({
      ...invoiceSide('CUSTOMER_INVOICE', []),
      invoice_count: 125,
      open_invoice_count: 120,
      total_outstanding: '12000.00',
      status_counts: { OVERDUE: 10 },
      billed_by_status: [{ status: 'OVERDUE', count: 30, amount: '3000.00' }],
    }),
    payables: vi.spyOn(cashflowApi, 'getPayablesSummary').mockResolvedValue({
      ...invoiceSide('SUPPLIER_INVOICE', []),
      invoice_count: 3,
      status_counts: { OVERDUE: 2 },
      billed_by_status: [{ status: 'OVERDUE', count: 2, amount: '500.00' }],
    }),
  };
  return responses;
}

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <BusinessProvider>{children}</BusinessProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

function renderDashboard() {
  return render(
    <Providers>
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={{ openCreateBusiness: () => {} }} />}>
            <Route path="/" element={<DashboardPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </Providers>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

describe('Dashboard totals with more than 100 transactions', () => {
  it('shows the full ledger total while the list only has 5 rows', async () => {
    const apis = mockApis();
    renderDashboard();

    const kpis = within(await screen.findByRole('region', { name: 'Key financial metrics' }));
    expect((await kpis.findAllByText('₹2,60,000.00')).length).toBeGreaterThan(0);
    expect(kpis.getByText('260 transactions, All records')).toBeInTheDocument();
    expect(kpis.getByText('₹12,000.00')).toBeInTheDocument();
    expect(kpis.getByText('120 open customer invoices')).toBeInTheDocument();
    expect(screen.getByText('12 overdue invoice(s)')).toBeInTheDocument();

    expect(apis.transactions).toHaveBeenCalledWith(
      BUSINESS_ID,
      { page: 1, page_size: 5 },
      expect.anything(),
    );
    expect(apis.invoices).not.toHaveBeenCalled();
  });

  it('asks the server again when the period changes', async () => {
    const apis = mockApis();
    renderDashboard();
    await screen.findByText('260 transactions, All records');

    await userEvent.selectOptions(screen.getByLabelText('Reporting period'), '180d');
    expect(await screen.findByText('120 transactions, Last 6 months')).toBeInTheDocument();
    expect(apis.summary).toHaveBeenLastCalledWith(
      BUSINESS_ID,
      { period: '180d' },
      expect.anything(),
    );
    expect(apis.trends).toHaveBeenLastCalledWith(
      BUSINESS_ID,
      { period: '180d', granularity: 'monthly' },
      expect.anything(),
    );
    expect(apis.categories).toHaveBeenLastCalledWith(
      BUSINESS_ID,
      { period: '180d' },
      expect.anything(),
    );
  });

  it('passes the monthly rows, expenses and invoice groups to the charts unchanged', async () => {
    mockApis();
    const { result } = renderHook(
      () => ({ ledger: useLedgerTotals(BUSINESS_ID, 'all'), bills: useInvoiceTotals(BUSINESS_ID) }),
      { wrapper: Providers },
    );
    await waitFor(() => {
      expect(result.current.ledger.data).toBeDefined();
      expect(result.current.bills.data).toBeDefined();
    });

    const ledger = result.current.ledger.data!;
    expect(ledger.revenueVsExpenses).toHaveLength(13);
    expect(ledger.revenueVsExpenses.reduce((sum, row) => sum + row.revenue, 0)).toBe(260000);
    // 9 categories become 6 and "Other", the sum stays the same
    expect(ledger.expenseBreakdown).toHaveLength(7);
    expect(ledger.expenseBreakdown[6]).toMatchObject({ category: 'Other', amount: 300, count: 3 });
    expect(ledger.expenseBreakdown.reduce((sum, row) => sum + row.amount, 0)).toBe(900);

    const overdue = result.current.bills.data!.statusSeries.find((row) => row.status === 'OVERDUE');
    expect(overdue).toMatchObject({ count: 32, amount: 3500 });
  });

  it('keeps the category sum equal to total expenses when there are many categories', () => {
    const rows = Array.from({ length: 12 }, (_, index) => ({
      category: `CATEGORY_${index}`,
      amount: '100.10',
      count: 1,
      share_percent: 8.3,
    }));
    const points = toExpenseBreakdown(rows);
    expect(points).toHaveLength(7);
    expect(points.reduce((sum, row) => sum + row.amount, 0)).toBeCloseTo(1201.2, 2);
  });

  it('uses the same period and exclusion rules in demo mode as the server', () => {
    const today = new Date('2026-12-15T12:00:00Z');
    const row = (day: string, status = 'RECONCILED') =>
      ({ ...LEDGER[0], transaction_date: day, reconciliation_status: status }) as (typeof LEDGER)[0];
    const rows = [
      row('2026-11-15'),
      row('2026-11-16'),
      row('2026-12-15'),
      row('2026-12-16'),
      row('2026-12-01', 'EXCLUDED'),
    ];
    const days = filterTransactionsByPeriod(rows, '30d', today).map((tx) => tx.transaction_date);
    expect(days).toEqual(['2026-11-16', '2026-12-15']);
    expect(filterTransactionsByPeriod(rows, 'all', today)).toHaveLength(4);
  });
});
