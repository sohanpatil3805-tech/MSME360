import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as cashflowApi from '../api/cashflow';
import { CashFlowPage } from '../features/cashflow/CashFlowPage';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';

function setupAuthenticated() {
  window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
  vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
    access: 'access-1',
    refresh: 'refresh-2',
  });
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
  vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue([DEMO_BUSINESSES[0]]);
  vi.spyOn(cashflowApi, 'getCashflowSummary').mockResolvedValue({
    currency: 'INR',
    period: 'all',
    date_from: null,
    date_to: null,
    transaction_count: 163,
    total_inflows: '4500000.00',
    total_outflows: '3100000.00',
    net_cash_movement: '1400000.00',
    total_revenue: '4500000.00',
    total_expenses: '2900000.00',
    net_operating_profit: '1600000.00',
    available_cash_balance: null,
    available_cash_reason: 'Opening bank balance is not verified.',
    previous_period: null,
    period_changes: null,
    top_inflow_categories: [{ category: 'SALES_REVENUE', amount: '4500000.00', count: 35 }],
    top_outflow_categories: [{ category: 'SALARIES_AND_PAYROLL', amount: '1200000.00', count: 12 }],
  });
  vi.spyOn(cashflowApi, 'getCashflowTrends').mockResolvedValue({
    currency: 'INR',
    period: 'all',
    granularity: 'monthly',
    date_from: null,
    date_to: null,
    series: [
      {
        period: '2026-11',
        inflow: '400000.00',
        outflow: '280000.00',
        net_cash_flow: '120000.00',
        revenue: '400000.00',
        expenses: '260000.00',
        transaction_count: 14,
      },
    ],
  });
  vi.spyOn(cashflowApi, 'getCashflowCategories').mockResolvedValue({
    currency: 'INR',
    period: 'all',
    inflows: [{ category: 'SALES_REVENUE', amount: '4500000.00', count: 35, share_percent: 100 }],
    expenses: [{ category: 'RENT', amount: '2900000.00', count: 12, share_percent: 100 }],
    outflows: [{ category: 'SALARIES_AND_PAYROLL', amount: '1200000.00', count: 12, share_percent: 38.7 }],
  });
  vi.spyOn(cashflowApi, 'getReceivablesSummary').mockResolvedValue({
    currency: 'INR',
    invoice_type: 'CUSTOMER_INVOICE',
    invoice_count: 40,
    open_invoice_count: 8,
    total_billed: '6000000.00',
    total_outstanding: '905000.00',
    overdue_amount: '250000.00',
    current_amount: '655000.00',
    status_counts: { PAID: 22, PARTIALLY_PAID: 6, OVERDUE: 4, UNPAID: 8, DISPUTED: 0 },
    billed_by_status: [],
    ageing: [
      { bucket: 'Not yet due', amount: '655000.00', count: 4, tone: 'ok' },
      { bucket: '1–30 days', amount: '250000.00', count: 4, tone: 'brand' },
    ],
    exposure: [
      {
        party_id: 'c1',
        party_name: 'Bharat Mobility Systems (Demo)',
        outstanding_amount: '410000.00',
        total_billed: '1200000.00',
        invoice_count: 5,
        exposure_percent: 45.3,
      },
    ],
    oldest_overdue: [],
  });
  vi.spyOn(cashflowApi, 'getPayablesSummary').mockResolvedValue({
    currency: 'INR',
    invoice_type: 'SUPPLIER_INVOICE',
    invoice_count: 20,
    open_invoice_count: 4,
    total_billed: '1500000.00',
    total_outstanding: '320000.00',
    overdue_amount: '80000.00',
    current_amount: '240000.00',
    status_counts: { PAID: 12, PARTIALLY_PAID: 4, OVERDUE: 2, UNPAID: 2, DISPUTED: 0 },
    billed_by_status: [],
    ageing: [{ bucket: 'Not yet due', amount: '240000.00', count: 2, tone: 'ok' }],
    exposure: [],
    oldest_overdue: [],
  });
  vi.spyOn(cashflowApi, 'getWorkingCapitalSummary').mockResolvedValue({
    currency: 'INR',
    receivables: '905000.00',
    payables: '320000.00',
    inventory_value_at_cost: '485000.00',
    inventory_valued_skus: 18,
    inventory_total_skus: 18,
    available_cash: null,
    current_loan_portion: null,
    current_assets: null,
    current_liabilities: null,
    net_working_capital: null,
    status: 'PARTIAL_DATA',
    explanation: 'Complete NWC requires verified cash and current loan portion.',
    unavailable_metrics: [
      { metric: 'available_cash', reason: 'Opening bank balance is not verified.' },
    ],
  });
  vi.spyOn(cashflowApi, 'getCashflowIndicators').mockResolvedValue([
    {
      code: 'CUSTOMER_CONCENTRATION_RISK',
      severity: 'WARNING',
      title: 'High Receivable Concentration',
      explanation: 'Bharat Mobility Systems (Demo) accounts for 45.3% of receivables.',
      supporting_values: { exposure_percent: 45.3 },
      date_range: { date_from: null, date_to: null, period: '90d' },
      recommended_action: 'Diversify credit exposure.',
    },
  ]);
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={['/cashflow']}>
            <Routes>
              <Route path="/cashflow" element={<CashFlowPage />} />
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

describe('Phase 16: Cash-flow & Working-capital Intelligence UI', () => {
  it('renders cash-flow summary, working-capital partial status, and risk indicators', async () => {
    setupAuthenticated();
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('₹45,00,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹31,00,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹14,00,000.00')).toBeInTheDocument();
    expect(screen.getByText('Partial Data')).toBeInTheDocument();
    expect(screen.getByText('₹4,85,000.00')).toBeInTheDocument();
    expect(screen.getByText('High Receivable Concentration')).toBeInTheDocument();
    expect(screen.getByText('Operating Expense Categories')).toBeInTheDocument();
    expect(screen.getByText(/^Total expenses ₹29,00,000.00\./)).toBeInTheDocument();

    // Switching period refetches with new window
    await user.selectOptions(screen.getByLabelText('Select cash-flow period'), '30d');
    await waitFor(() => {
      expect(cashflowApi.getCashflowSummary).toHaveBeenCalledWith(
        DEMO_BUSINESSES[0].id,
        { period: '30d' },
        expect.anything(),
      );
    });
  });
});
