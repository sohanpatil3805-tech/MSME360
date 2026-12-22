import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as analyticsApi from '../api/analytics';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import { AnalyticsPage } from '../features/analytics/AnalyticsPage';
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
  vi.spyOn(analyticsApi, 'getAnalyticsOverview').mockResolvedValue({
    currency: 'INR',
    period: '12m',
    date_from: '2025-12-23',
    date_to: '2026-12-22',
    total_revenue: '5200000.00',
    total_expenses: '3800000.00',
    gross_profit: null,
    gross_profit_reason: 'COGS not tracked.',
    net_profit: '1400000.00',
    profit_margin_percent: 26.9,
    net_cash_movement: '1100000.00',
    revenue_growth_percent: 12.4,
    expense_growth_percent: 5.1,
    avg_monthly_revenue: '433333.33',
    avg_monthly_expenses: '316666.67',
    average_months: 12,
    best_period: null,
    weakest_period: null,
    months_with_data: 12,
    transaction_count: 163,
    granularity: 'monthly',
    monthly_series: [
      {
        period: '2026-11',
        inflow: '450000.00',
        outflow: '320000.00',
        net_cash_flow: '130000.00',
        revenue: '450000.00',
        expenses: '300000.00',
        transaction_count: 14,
      },
    ],
  });
  vi.spyOn(analyticsApi, 'getExpenseAnalytics').mockResolvedValue({
    currency: 'INR',
    categories: [{ category: 'PAYROLL', amount: '1200000.00', count: 12, share_percent: 31.6 }],
    top_3_concentration_percent: 68.4,
    change_insights: [],
  });
  vi.spyOn(analyticsApi, 'getCustomerAnalytics').mockResolvedValue({
    currency: 'INR',
    total_linked_customer_receipts: '2500000.00',
    top_customers_by_receipts: [
      {
        customer_id: 'c1',
        customer_name: 'Bharat Mobility (Demo)',
        total_received: '900000.00',
        transaction_count: 6,
        share_percent: 36,
      },
    ],
    outstanding_receivables: '400000.00',
    overdue_receivables: '100000.00',
  });
  vi.spyOn(analyticsApi, 'getSupplierAnalytics').mockResolvedValue({
    currency: 'INR',
    total_linked_supplier_payments: '1100000.00',
    top_suppliers_by_payments: [],
    outstanding_payables: '200000.00',
    overdue_payables: '50000.00',
  });
  vi.spyOn(analyticsApi, 'getRevenueForecast').mockResolvedValue({
    currency: 'INR',
    horizon: '90d',
    status: 'READY',
    message: 'Statistical projection',
    method: 'DAMPENED_LINEAR_TREND_WMA',
    confidence: 'MODERATE',
    confidence_reason: 'Based on 12 months of history.',
    assumptions: [],
    historical: [],
    forecast: [
      {
        period: '2027-01',
        predicted_revenue: '470000.00',
        lower_bound: '410000.00',
        upper_bound: '530000.00',
      },
    ],
  });
  vi.spyOn(analyticsApi, 'getCashflowForecast').mockResolvedValue({
    currency: 'INR',
    horizon: '90d',
    status: 'READY',
    message: 'Projected net cash movement',
    method: 'DAMPENED_LINEAR_TREND_WMA',
    confidence: 'MODERATE',
    confidence_reason: 'Based on 12 months of history.',
    opening_cash_note: 'Opening bank balance is unavailable.',
    assumptions: [],
    historical: [],
    forecast: [
      {
        period: '2027-01',
        projected_inflow: '460000.00',
        projected_outflow: '330000.00',
        projected_net_cash_movement: '130000.00',
      },
    ],
  });
  vi.spyOn(analyticsApi, 'getForecastAccuracy').mockResolvedValue({
    status: 'EVALUATED',
    currency: 'INR',
    evaluated_months: 9,
    mae: '42500.00',
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={['/analytics']}>
            <Routes>
              <Route path="/analytics" element={<AnalyticsPage />} />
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

describe('Phase 17: Financial Analytics & Forecasting UI', () => {
  it('shows the monthly average with the number of months it was divided by', async () => {
    setupAuthenticated();
    const yearly = await analyticsApi.getAnalyticsOverview('b');
    vi.spyOn(analyticsApi, 'getAnalyticsOverview').mockImplementation(async (_id, params) =>
      params?.period === '90d'
        ? {
            ...yearly,
            total_revenue: '1709921.41',
            avg_monthly_revenue: '581605.92',
            average_months: 2.94,
            granularity: 'weekly',
          }
        : yearly,
    );
    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText('Average ₹4,33,333.33 per month over 12 months. +12.4% vs prior period'),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Monthly actuals/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Analytics period'), '90d');
    expect(
      await screen.findByText(/^Average ₹5,81,605.92 per month over 2.94 months/),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Weekly actuals/)).toBeInTheDocument();
  });

  it('renders overview, customers, revenue/cashflow forecasts, MAE, and horizon switching', async () => {
    setupAuthenticated();
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('₹52,00,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹38,00,000.00')).toBeInTheDocument();
    expect(screen.getByText('Bharat Mobility (Demo)')).toBeInTheDocument();
    expect(screen.getByText('₹4,70,000.00')).toBeInTheDocument();
    expect(screen.getByText(/Backtest MAE/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Forecast horizon'), '6m');
    await waitFor(() => {
      expect(analyticsApi.getRevenueForecast).toHaveBeenCalledWith(
        DEMO_BUSINESSES[0].id,
        '6m',
        expect.anything(),
      );
    });
  });
});
