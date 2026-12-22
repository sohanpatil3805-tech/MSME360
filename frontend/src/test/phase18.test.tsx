import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as client from '../api/client';
import * as healthApi from '../api/financialHealth';
import type { FinancialHealth, HealthComponent, HealthMetric } from '../api/financialHealth';
import { NAV_GROUPS, ROUTES } from '../app/routes';
import { FinancialHealthPage } from '../features/financial-health/FinancialHealthPage';
import { formatEvidence, scoreTone } from '../features/financial-health/helpers';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';

const margin: HealthMetric = {
  key: 'operating_margin',
  title: 'Operating margin before loan repayments',
  status: 'ASSESSED',
  value: 14,
  unit: 'percent',
  score: 80,
  weight_percent: 50,
  scores_zero_at: -10,
  scores_full_at: 20,
  formula: '(revenue - expenses excluding loan repayments) / revenue * 100',
  explanation: 'The business kept 14.0% of revenue after operating expenses.',
  points: 9.4,
  max_points: 11.76,
  evidence: [{ label: 'Revenue', value: '5200000.00', unit: 'money' }],
};

function makeComponent(changes: Partial<HealthComponent>): HealthComponent {
  return {
    key: 'profitability',
    title: 'Profitability',
    status: 'ASSESSED',
    score: 80,
    weight_percent: 20,
    effective_weight_percent: 23.53,
    contribution: 18.82,
    evidence_percent: 100,
    metrics: [margin],
    ...changes,
  };
}

const health: FinancialHealth = {
  currency: 'INR',
  status: 'READY',
  overall_score: 63.4,
  score_scale: { min: 0, max: 100 },
  score_range: { lowest: 63.4, highest: 63.4 },
  category: { code: 'NEEDS_ATTENTION', label: 'Needs attention' },
  category_bands: [],
  summary: 'The score is 63.4 out of 100 (needs attention).',
  withheld_reasons: [],
  confidence: 'MODERATE',
  components: [
    makeComponent({}),
    makeComponent({
      key: 'receivables_payables',
      title: 'Receivables and Payables',
      score: 32,
      contribution: 3.76,
      metrics: [],
    }),
    makeComponent({
      key: 'debt_burden',
      title: 'Debt and Liability Burden',
      status: 'NOT_ASSESSED',
      score: null,
      contribution: null,
      effective_weight_percent: null,
      evidence_percent: 0,
      metrics: [],
    }),
  ],
  positive_factors: [
    {
      metric: margin.key,
      component: 'profitability',
      title: margin.title,
      score: 80,
      points: 9.4,
      max_points: 11.76,
      explanation: 'Margin is a strength here.',
      evidence: [],
    },
  ],
  negative_factors: [],
  risk_indicators: [
    {
      code: 'HIGH_OVERDUE_RECEIVABLES',
      title: 'Elevated Overdue Receivables',
      severity: 'CRITICAL',
      component: 'receivables_payables',
      explanation: 'Overdue customer invoices total 300000.00 INR.',
      evidence: [{ label: 'Overdue receivables', value: '300000.00', unit: 'money' }],
      period: { date_from: '2026-09-24', date_to: '2026-12-22' },
      suggested_action: 'Follow up on the oldest invoices.',
    },
  ],
  recommendations: [
    {
      code: 'COLLECT_OVERDUE_INVOICES',
      title: 'Collect overdue customer invoices',
      component: 'receivables_payables',
      priority: 'HIGH',
      explanation: '90.0% of the open customer balance is past its due date.',
      evidence: [{ label: 'Average delay', value: 21, unit: 'days' }],
      suggested_action: 'Call the customers with the oldest invoices.',
      points_available: 4.12,
    },
  ],
  data_completeness: {
    percent: 85,
    months_recorded: 8,
    months_expected: 12,
    records_checked: 140,
    customer_invoices: 30,
    supplier_invoices: 12,
    loans: 0,
    missing_information: [
      {
        component: 'debt_burden',
        metric: 'debt_service_cover',
        title: 'Debt service cover',
        reason: 'No usable loan instalment or recorded repayment was found.',
      },
    ],
  },
  assessment_period: {
    date_from: '2025-12-01',
    date_to: '2026-11-30',
    balances_as_of: '2026-12-22',
  },
  limitations: ['It is not a credit bureau score.'],
  engine_version: 'financial-health-1.0.0',
  config_version: '1.0.0',
  input_fingerprint: 'abc123',
  calculated_at: '2026-12-22T10:00:00Z',
};

const insufficient: FinancialHealth = {
  ...health,
  status: 'INSUFFICIENT_DATA',
  overall_score: null,
  score_range: null,
  category: { code: 'INSUFFICIENT_DATA', label: 'Not enough data' },
  summary: 'No overall score is given. At least 3 complete months are needed, found 1.',
  withheld_reasons: ['At least 3 complete months are needed, found 1.'],
  confidence: 'INSUFFICIENT_DATA',
  positive_factors: [],
  risk_indicators: [],
  recommendations: [],
};

function renderPage() {
  window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
  vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({ access: 'a', refresh: 'r' });
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
  vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue([DEMO_BUSINESSES[0]]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter>
            <FinancialHealthPage />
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

describe('Phase 18: Financial Health page', () => {
  it('shows the score, category, period and completeness from the API', async () => {
    const spy = vi.spyOn(healthApi, 'getFinancialHealth').mockResolvedValue(health);
    renderPage();

    expect(
      await screen.findByRole('img', {
        name: 'Financial health score 63.4 out of 100, Needs attention',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Data completeness' })).toHaveAttribute(
      'aria-valuenow',
      '85',
    );
    expect(screen.getByText(/01 Dec 2025 to 30 Nov 2026/)).toBeInTheDocument();
    expect(screen.getByText('It is not a credit bureau score.')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith(DEMO_BUSINESSES[0].id, expect.anything());
  });

  it('says the score is not a credit rating', async () => {
    vi.spyOn(healthApi, 'getFinancialHealth').mockResolvedValue(health);
    renderPage();

    expect(await screen.findByText('This is not a credit rating')).toBeInTheDocument();
    expect(screen.getByText('Creditworthiness')).toBeInTheDocument();
    expect(screen.queryByText(/Possible range/)).not.toBeInTheDocument();
  });

  it('shows a high score with missing records as provisional with its range', async () => {
    vi.spyOn(healthApi, 'getFinancialHealth').mockResolvedValue({
      ...health,
      overall_score: 94.7,
      score_range: { lowest: 52.5, highest: 97 },
      category: { code: 'PROVISIONAL', label: 'Provisional' },
      confidence: 'LOW',
    });
    renderPage();

    expect(
      await screen.findByRole('img', {
        name: 'Financial health score 94.7 out of 100, Provisional',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Possible range once records are complete: 52.5 to 97/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Strong')).not.toBeInTheDocument();
  });

  it('shows component scores, contributions and the calculation behind them', async () => {
    vi.spyOn(healthApi, 'getFinancialHealth').mockResolvedValue(health);
    renderPage();

    const meter = await screen.findByRole('meter', { name: 'Profitability score' });
    expect(meter).toHaveAttribute('aria-valuetext', '80 out of 100');
    expect(screen.getByText(/adds 18.82 of 23.53 points/)).toBeInTheDocument();
    expect(screen.getByText(/Calculated as: \(revenue - expenses/)).toBeInTheDocument();
    expect(screen.getByText('₹52,00,000.00')).toBeInTheDocument();
    expect(screen.getByText('Margin is a strength here.')).toBeInTheDocument();
  });

  it('does not show a component without data as zero', async () => {
    vi.spyOn(healthApi, 'getFinancialHealth').mockResolvedValue(health);
    renderPage();

    const meter = await screen.findByRole('meter', { name: 'Debt and Liability Burden score' });
    expect(meter).toHaveAttribute('aria-valuetext', 'Not assessed');
    expect(meter).toBeEmptyDOMElement();
    expect(screen.getByText('Not assessed, not enough records')).toBeInTheDocument();
    expect(screen.getByText(/No usable loan instalment/)).toBeInTheDocument();
  });

  it('shows risks with severity, evidence and action', async () => {
    vi.spyOn(healthApi, 'getFinancialHealth').mockResolvedValue(health);
    renderPage();

    const risk = (await screen.findByText('Elevated Overdue Receivables')).closest('li')!;
    expect(within(risk).getByText('Critical')).toBeInTheDocument();
    expect(within(risk).getByText('₹3,00,000.00')).toBeInTheDocument();
    expect(within(risk).getByText(/24 Sept? 2026 to 22 Dec 2026/)).toBeInTheDocument();
    expect(within(risk).getByText('Follow up on the oldest invoices.')).toBeInTheDocument();
  });

  it('shows prioritised recommendations', async () => {
    vi.spyOn(healthApi, 'getFinancialHealth').mockResolvedValue(health);
    renderPage();

    const item = (await screen.findByText('Collect overdue customer invoices')).closest('li')!;
    expect(within(item).getByText('High priority')).toBeInTheDocument();
    expect(within(item).getByText(/4.12 points not earned/)).toBeInTheDocument();
    expect(within(item).getByText('21 days')).toBeInTheDocument();
  });

  it('shows a loading state first', async () => {
    vi.spyOn(healthApi, 'getFinancialHealth').mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(
      await screen.findByRole('status', { name: 'Loading financial health assessment' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Overall assessment')).not.toBeInTheDocument();
  });

  it('shows the error and loads again on retry', async () => {
    const spy = vi
      .spyOn(healthApi, 'getFinancialHealth')
      .mockRejectedValueOnce(new Error('Server is down'))
      .mockResolvedValue(health);
    renderPage();

    expect(await screen.findByText('Server is down')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Overall assessment')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('shows an empty state when there are no records', async () => {
    vi.spyOn(healthApi, 'getFinancialHealth').mockResolvedValue({
      ...insufficient,
      data_completeness: { ...health.data_completeness, records_checked: 0, loans: 0 },
    });
    renderPage();
    expect(await screen.findByText('No financial records yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Import records' })).toHaveAttribute(
      'href',
      ROUTES.DATA_SOURCES,
    );
  });

  it('gives no number when the data is not enough', async () => {
    vi.spyOn(healthApi, 'getFinancialHealth').mockResolvedValue(insufficient);
    renderPage();
    expect(
      await screen.findByRole('img', { name: 'Financial health score not available' }),
    ).toHaveTextContent('N/A');
    expect(screen.getByText('Not enough data')).toBeInTheDocument();
    expect(screen.getByText(/found 1/)).toBeInTheDocument();
    expect(screen.getByText(/No risk rule was triggered/)).toBeInTheDocument();
  });

  it('calls the business-scoped endpoint', async () => {
    const spy = vi.spyOn(client, 'requestData').mockResolvedValue(health);
    await healthApi.getFinancialHealth('biz 1');
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        url: '/businesses/biz%201/analytics/financial-health/',
      }),
    );
  });

  it('is no longer marked as coming soon in the menu', () => {
    const item = NAV_GROUPS.flatMap((g) => g.items).find(
      (i) => i.to === ROUTES.INTELLIGENCE_FINANCIAL_HEALTH,
    );
    expect(item?.comingSoon).toBeUndefined();
  });

  it('formats evidence and tones', () => {
    expect(formatEvidence({ label: 'x', value: 12.5, unit: 'percent' }, 'INR')).toBe('12.5%');
    expect(scoreTone(null)).toBe('neutral');
    expect(scoreTone(70)).toBe('positive');
    expect(scoreTone(69.9)).toBe('warn');
    expect(scoreTone(44.9)).toBe('danger');
  });
});
