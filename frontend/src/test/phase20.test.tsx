import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as stressApi from '../api/businessStress';
import type {
  BusinessStress,
  CashflowRescue,
  RescueRecommendation,
  StressIndicator,
} from '../api/businessStress';
import { apiClient } from '../api/client';
import { NormalizedApiError } from '../api/types';
import { NAV_GROUPS, ROUTES } from '../app/routes';
import { CashflowRescuePage } from '../features/business-stress/CashflowRescuePage';
import { StressRadarPage } from '../features/business-stress/StressRadarPage';
import { rescueTone, stressLabel, stressTone, workLink } from '../features/business-stress/helpers';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';

const basis = {
  currency: 'INR',
  has_records: true,
  assessment_period: {
    date_from: '2025-12-01',
    date_to: '2026-11-30',
    balances_as_of: '2026-12-22',
  },
  data_quality: { score: 91, records_checked: 40, months_recorded: 12, months_expected: 12 },
  limitations: ['Suggestions are not guaranteed results.'],
  engine_version: '1.0.0',
  calculated_at: '2026-12-22T10:00:00Z',
};

function makeIndicator(changes: Partial<StressIndicator>): StressIndicator {
  return {
    key: 'REVENUE_DECLINE',
    title: 'Revenue decline',
    status: 'ASSESSED',
    severity: 'HIGH',
    value: -30,
    unit: 'percent',
    comparison: {
      current_label: 'Last 3 months',
      current: '70000.00',
      previous_label: '3 months before',
      previous: '100000.00',
      unit: 'money',
    },
    detection_rule: {
      measures: 'Change in revenue',
      thresholds: [
        { severity: 'LOW', minimum: 5 },
        { severity: 'HIGH', minimum: 20 },
      ],
    },
    explanation: 'Revenue fell 30%.',
    evidence: [{ label: 'Revenue now', value: '70000.00', unit: 'money' }],
    recommended_action: 'Contact regular customers.',
    weight_percent: 12,
    contribution: 9.8,
    ...changes,
  };
}

const stress: BusinessStress = {
  ...basis,
  status: 'READY',
  overall_score: 61.5,
  score_scale: { min: 0, max: 100, higher_is: 'worse' },
  category: { code: 'HIGH', label: 'High stress' },
  category_bands: [
    { code: 'CRITICAL', label: 'Critical stress', minimum: 75 },
    { code: 'HEALTHY', label: 'Healthy', minimum: 0 },
  ],
  category_raised: false,
  coverage_percent: 92,
  summary: 'The stress score is 61.5 out of 100.',
  counts: { critical: 3, high: 2, moderate: 1, low: 0, healthy: 3, not_assessed: 1 },
  indicators: [
    makeIndicator({}),
    makeIndicator({
      key: 'CUSTOMER_CONCENTRATION',
      title: 'Customer concentration',
      severity: 'HEALTHY',
      value: 12,
      comparison: null,
      explanation: 'No customer is too large.',
      recommended_action: 'Look for more customers.',
      contribution: 0,
    }),
    makeIndicator({
      key: 'CASH_RESERVES',
      title: 'Declining cash reserves',
      status: 'UNAVAILABLE',
      severity: null,
      value: null,
      comparison: null,
      explanation: 'The bank balance is not stored.',
      evidence: [],
      contribution: null,
    }),
    makeIndicator({
      key: 'FORECAST_SHORTFALL',
      title: 'Forecast cash shortage',
      status: 'INSUFFICIENT_DATA',
      severity: null,
      value: null,
      comparison: null,
      explanation: 'At least 3 months are needed.',
      evidence: [],
      contribution: null,
    }),
  ],
  major_factors: [
    {
      key: 'REVENUE_DECLINE',
      title: 'Revenue decline',
      severity: 'HIGH',
      contribution: 9.8,
      explanation: 'Revenue fell 30%.',
    },
  ],
  priority_actions: [
    { indicator: 'REVENUE_DECLINE', severity: 'HIGH', action: 'Contact regular customers.' },
  ],
  monthly_trend: [
    {
      period: '2026-11',
      revenue: '70000.00',
      expenses: '50000.00',
      net_cash_movement: '20000.00',
      cumulative_net_movement: '20000.00',
    },
  ],
  financial_health: { score: 38.2, category: { code: 'AT_RISK', label: 'At risk' } },
};

function makeRecommendation(changes: Partial<RescueRecommendation>): RescueRecommendation {
  return {
    id: 'collect-1',
    code: 'COLLECT_FROM_CUSTOMER',
    category: 'COLLECTIONS',
    title: 'Collect overdue payment from Asha Stores',
    description: 'Two invoices are overdue.',
    reason: 'The oldest is 90 days overdue.',
    potential_impact: 'Up to this amount could come in.',
    suggested_action: 'Call the customer.',
    amount: '45000.00',
    due_date: '2026-11-10',
    priority: 'CRITICAL',
    priority_score: 81.2,
    priority_factors: [
      { key: 'timing', label: 'Timing', score: 75, weight: 45, detail: '90 days overdue.' },
    ],
    confidence: 'HIGH',
    evidence: [{ label: 'Average days overdue', value: 90, unit: 'days' }],
    related: [
      { type: 'invoice', id: 'i1', label: 'C-101', amount: '45000.00', detail: '90 days overdue' },
    ],
    related_total: 1,
    ...changes,
  };
}

const rescue: CashflowRescue = {
  ...basis,
  liquidity: { status: 'CRITICAL', explanation: 'Set by the worst check.', checks: [] },
  available_cash: { amount: null, status: 'UNAVAILABLE', reason: 'The bank balance is not stored.' },
  upcoming_payments: {
    days: 30,
    overdue_bills: '20000.00',
    bills_due: '5000.00',
    loan_instalments_due: '7000.00',
    total: '32000.00',
    percent_of_monthly_inflow: 160,
    severity: 'CRITICAL',
  },
  projected_net_movement: { amount: '-15000.00', confidence: 'LOW', reason: '' },
  overdue_receivables: { amount: '45000.00', invoice_count: 2 },
  counts: { total: 2, critical: 1, high: 0, medium: 1, low: 0 },
  risks: [
    {
      code: 'OVERDUE_INVOICES',
      title: 'Overdue invoices',
      status: 'DETECTED',
      severity: 'HIGH',
      explanation: 'Overdue invoices are high.',
      evidence: [],
    },
    {
      code: 'LOW_CASH_BALANCE',
      title: 'Low cash balance',
      status: 'UNAVAILABLE',
      severity: null,
      explanation: 'No bank balance.',
      evidence: [],
    },
  ],
  recommendations: [
    makeRecommendation({}),
    makeRecommendation({
      id: 'loan-1',
      code: 'TALK_TO_LENDER',
      category: 'PAYMENTS',
      title: 'Talk to Town Bank about the overdue loan',
      amount: null,
      due_date: '2026-12-28',
      priority: 'MEDIUM',
      related: [],
    }),
  ],
  priority_method: {
    weights: { timing: 45, amount: 35, cash_pressure: 20 },
    minimums: [{ priority: 'CRITICAL', minimum: 75 }],
    confidence_factors: { HIGH: 1 },
  },
};

function renderPage(page: ReactElement) {
  window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
  vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({ access: 'a', refresh: 'r' });
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
  vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue([DEMO_BUSINESSES[0]]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter>{page}</MemoryRouter>
        </BusinessProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const region = (name: string) => within(screen.getByRole('region', { name }));

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

describe('Phase 20: Stress Radar page', () => {
  async function renderStress(changes: Partial<BusinessStress> = {}) {
    const spy = vi
      .spyOn(stressApi, 'getBusinessStress')
      .mockResolvedValue({ ...stress, ...changes });
    renderPage(<StressRadarPage />);
    await screen.findByRole('region', { name: 'Overall stress' });
    return spy;
  }

  it('shows the score, category, counts and that higher is worse', async () => {
    const spy = await renderStress();
    expect(spy).toHaveBeenCalledWith(DEMO_BUSINESSES[0].id, expect.anything());
    const overall = region('Overall stress');
    expect(
      overall.getByRole('img', { name: 'Business stress score 61.5 out of 100, High stress' }),
    ).toBeInTheDocument();
    expect(overall.getByText('Critical').nextSibling).toHaveTextContent('3');
    expect(overall.getByText('High').nextSibling).toHaveTextContent('2');
    expect(overall.getByText(/A higher stress score is worse/)).toHaveTextContent('38.2 (At risk)');
  });

  it('shows value, comparison, rule, evidence and action of an indicator', async () => {
    await renderStress();
    const card = within(screen.getByRole('listitem', { name: 'Revenue decline' }));
    expect(card.getByText('High')).toBeInTheDocument();
    expect(card.getByText('-30%')).toBeInTheDocument();
    expect(card.getByText('3 months before').nextSibling).toHaveTextContent('₹1,00,000.00');
    expect(card.getByText(/Low 5%, High 20%/)).toBeInTheDocument();
    expect(card.getByText('Revenue now')).toBeInTheDocument();
    expect(card.getByText('Contact regular customers.')).toBeInTheDocument();
  });

  it('gives no advice for healthy indicators and no value for missing data', async () => {
    await renderStress();
    const healthy = within(screen.getByRole('listitem', { name: 'Customer concentration' }));
    expect(healthy.queryByText('Look for more customers.')).not.toBeInTheDocument();
    const reserves = within(screen.getByRole('listitem', { name: 'Declining cash reserves' }));
    expect(reserves.getByText('Not available')).toBeInTheDocument();
    expect(reserves.queryByText('0%')).not.toBeInTheDocument();
    const forecast = within(screen.getByRole('listitem', { name: 'Forecast cash shortage' }));
    expect(forecast.getByText('Not enough data')).toBeInTheDocument();
  });

  it('shows main reasons, charts and limitations', async () => {
    await renderStress();
    expect(region('Main Reasons and Actions').getByText(/adds 9.8 points/)).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Revenue and Expenses by Month' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/This is not your bank balance/)).toBeInTheDocument();
    expect(screen.getByText(basis.limitations[0])).toBeInTheDocument();
  });

  it('shows indicators even when there is no overall score', async () => {
    await renderStress({
      overall_score: null,
      status: 'INSUFFICIENT_DATA',
      category: { code: 'INSUFFICIENT_DATA', label: 'Not enough data' },
      major_factors: [],
      priority_actions: [],
      monthly_trend: [],
    });
    expect(
      screen.getByRole('img', { name: 'Business stress score not available' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('No complete month yet')).toHaveLength(2);
    expect(screen.getByRole('listitem', { name: 'Revenue decline' })).toBeInTheDocument();
  });
});

describe('Phase 20: Cashflow Rescue page', () => {
  async function renderRescue(changes: Partial<CashflowRescue> = {}) {
    const spy = vi
      .spyOn(stressApi, 'getCashflowRescue')
      .mockResolvedValue({ ...rescue, ...changes });
    renderPage(<CashflowRescuePage />);
    await screen.findByRole('region', { name: 'Suggested Actions' });
    return spy;
  }

  it('shows the cash summary without inventing a bank balance', async () => {
    const spy = await renderRescue();
    expect(spy).toHaveBeenCalledWith(DEMO_BUSINESSES[0].id, expect.anything());
    const summary = region('Cash summary');
    expect(summary.getByText('Critical')).toBeInTheDocument();
    expect(summary.getByText('Not recorded')).toBeInTheDocument();
    expect(summary.getByText('₹32,000.00')).toBeInTheDocument();
    expect(summary.getByText(/₹20,000.00 already overdue/)).toBeInTheDocument();
    expect(summary.getByText('-₹15,000.00')).toBeInTheDocument();
    expect(summary.getByText('Overdue invoices: 2')).toBeInTheDocument();
    expect(summary.getByText('Critical: 1, high: 0')).toBeInTheDocument();
  });

  it('shows everything about a recommendation', async () => {
    await renderRescue();
    const item = within(
      screen.getByRole('listitem', { name: 'Collect overdue payment from Asha Stores' }),
    );
    expect(item.getByText(/overdue since 10 Nov 2026/)).toBeInTheDocument();
    expect(screen.getByText(/, due 28 Dec 2026/)).toBeInTheDocument();
    expect(item.getByText('Critical priority')).toBeInTheDocument();
    expect(item.getAllByText('₹45,000.00')).toHaveLength(2);
    expect(item.getByText('The oldest is 90 days overdue.')).toBeInTheDocument();
    expect(item.getByText('Call the customer.')).toBeInTheDocument();
    expect(item.getByText('Up to this amount could come in.')).toBeInTheDocument();
    expect(item.getByText('90 days')).toBeInTheDocument();
    expect(item.getByText(/Invoice C-101, 90 days overdue/)).toBeInTheDocument();
    expect(item.getByText('Priority score 81.2 out of 100')).toBeInTheDocument();
    expect(item.getByRole('link', { name: 'Open invoices' })).toHaveAttribute('href', '/invoices');
  });

  it('filters by priority', async () => {
    await renderRescue();
    const user = userEvent.setup();
    const filter = screen.getByRole('combobox', { name: /Priority/ });
    await user.selectOptions(filter, 'MEDIUM');
    expect(screen.queryByText('Call the customer.', { selector: 'h3' })).not.toBeInTheDocument();
    expect(screen.queryByText(/from Asha Stores/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open loans' })).toHaveAttribute('href', '/loans');
    await user.selectOptions(filter, 'LOW');
    expect(screen.getByText('No suggested action has this priority.')).toBeInTheDocument();
  });

  it('shows found and unavailable checks', async () => {
    await renderRescue();
    const checks = region('Cash Flow Checks');
    expect(checks.getByText('Detected: High')).toBeInTheDocument();
    expect(checks.getByText('Not available')).toBeInTheDocument();
  });

  it('says so when nothing needs an action', async () => {
    await renderRescue({
      recommendations: [],
      counts: { total: 0, critical: 0, high: 0, medium: 0, low: 0 },
    });
    expect(screen.getByText(/do not show a problem that needs an action/)).toBeInTheDocument();
  });
});

describe('Phase 20: states of both pages', () => {
  const pages = [
    ['Business Stress Radar', 'getBusinessStress', <StressRadarPage />, stress],
    ['Cashflow Rescue', 'getCashflowRescue', <CashflowRescuePage />, rescue],
  ] as const;

  it.each(pages)('%s shows loading', async (title, name, page) => {
    vi.spyOn(stressApi, name).mockReturnValue(new Promise<never>(() => {}));
    renderPage(page);
    expect(await screen.findByRole('status', { name: `Loading ${title}` })).toBeInTheDocument();
  });

  it.each(pages)('%s shows an error and can retry', async (_title, name, page) => {
    const spy = vi.spyOn(stressApi, name).mockRejectedValue(
      new NormalizedApiError({ message: 'Server is down', code: 'SERVER_ERROR', status: 500 }),
    );
    renderPage(page);
    await userEvent.click(await screen.findByRole('button', { name: /retry|try again/i }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
  });

  it.each(pages)('%s shows an empty state', async (_title, name, page, data) => {
    vi.spyOn(stressApi, name).mockResolvedValue({ ...data, has_records: false } as never);
    renderPage(page);
    expect(await screen.findByText('No financial records yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Import records' })).toBeInTheDocument();
  });
});

describe('Phase 20: API and navigation', () => {
  it('calls the business endpoints', async () => {
    const request = vi
      .spyOn(apiClient, 'request')
      .mockResolvedValue({ data: { success: true, data: {}, meta: {} } });
    await stressApi.getBusinessStress('biz 1');
    await stressApi.getCashflowRescue('biz 1');
    expect(request.mock.calls.map(([config]) => config.url)).toEqual([
      '/businesses/biz%201/stress-radar/',
      '/businesses/biz%201/cashflow-rescue/',
    ]);
  });

  it('is no longer marked as coming soon in the menu', () => {
    const items = NAV_GROUPS.flatMap((g) => g.items);
    for (const route of [ROUTES.INTELLIGENCE_STRESS_RADAR, ROUTES.INTELLIGENCE_CASHFLOW_RESCUE]) {
      expect(items.find((i) => i.to === route)?.comingSoon).toBeUndefined();
    }
  });

  it('picks tones, labels and links', () => {
    expect(stressTone('HIGH')).toBe('danger');
    expect(stressTone('HEALTHY')).toBe('positive');
    expect(stressTone(null)).toBe('neutral');
    expect(stressLabel(null)).toBe('Not enough data');
    expect(rescueTone('MEDIUM')).toBe('warn');
    expect(workLink(makeRecommendation({ code: 'REVIEW_EXPENSE', category: 'COSTS' })).to).toBe(
      '/transactions',
    );
  });
});
