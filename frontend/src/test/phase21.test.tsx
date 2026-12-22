import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import { apiClient } from '../api/client';
import * as twinApi from '../api/digitalTwin';
import type {
  ComparisonRow,
  GrowthAdvice,
  GrowthAdvisorData,
  ProjectedMonth,
  SimulationResult,
  TwinBaseline,
} from '../api/digitalTwin';
import { NormalizedApiError } from '../api/types';
import { NAV_GROUPS, ROUTES } from '../app/routes';
import { DigitalTwinPage } from '../features/digital-twin/DigitalTwinPage';
import {
  describeScenario,
  effectTone,
  EMPTY_FORM,
  toRequest,
  validateForm,
} from '../features/digital-twin/helpers';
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
  limitations: ['These are hypothetical estimates.'],
  engine_version: '1.0.0',
  calculated_at: '2026-12-22T10:00:00Z',
};

const twinBasis = {
  ...basis,
  status: 'READY' as const,
  reason: '',
  horizon_months: 6 as const,
  confidence: 'MODERATE' as const,
  confidence_reason: 'The records vary from month to month.',
  assumptions: ['Material purchases follow the revenue change.'],
};

function makeMonth(period: string, net: string): ProjectedMonth {
  return {
    period,
    revenue: '100000.00',
    expenses: '80000.00',
    operating_profit: '20000.00',
    cash_inflow: '100000.00',
    cash_outflow: '90000.00',
    loan_repayments: '10000.00',
    net_cash_flow: net,
    cumulative_net_cash_flow: net,
  };
}

const projection = {
  months: [makeMonth('2027-01', '10000.00')],
  cash_needed: '0.00',
  received_after_period: '0.00',
};

const healthNow = { score: 48.2, category: { code: 'MODERATE', label: 'Moderate' } };
const stressNow = { score: 40, category: { code: 'MODERATE', label: 'Moderate stress' } };

const baseline: TwinBaseline = {
  ...twinBasis,
  horizon_options: [
    { months: 3, available: true, reason: '' },
    { months: 6, available: true, reason: '' },
    { months: 12, available: false, reason: 'Needs 12 recorded months, found 9.' },
  ],
  data_availability: [
    { key: 'bank_balance', label: 'Bank balance', available: false, detail: 'Not stored' },
  ],
  recent_monthly_average: {
    months: ['2026-09', '2026-10', '2026-11'],
    revenue: '110000.00',
    expenses: '70000.00',
    operating_profit: '40000.00',
    net_cash_flow: '30000.00',
  },
  balances: {
    receivables: '45000.00',
    payables: null,
    monthly_loan_repayments: '10000.00',
    bank_balance: null,
  },
  cost_lines: [
    { key: 'materials', label: 'Materials', available: true, monthly_average: '20000.00' },
    { key: 'salaries', label: 'Salaries', available: true, monthly_average: '30000.00' },
    { key: 'utilities', label: 'Utilities', available: true, monthly_average: '5000.00' },
    { key: 'logistics', label: 'Logistics', available: false, monthly_average: null },
    { key: 'other', label: 'Other', available: true, monthly_average: '15000.00' },
  ],
  payment_delay_available: true,
  current_scores: { financial_health: healthNow, business_stress: stressNow },
  projection,
};

function makeRow(changes: Partial<ComparisonRow>): ComparisonRow {
  return {
    key: 'revenue',
    label: 'Revenue',
    available: true,
    baseline: '600000.00',
    scenario: '540000.00',
    difference: '-60000.00',
    difference_percent: -10,
    direction: 'DOWN',
    effect: 'WORSE',
    basis: 'FORECAST',
    confidence: 'MODERATE',
    ...changes,
  };
}

function makeAdvice(changes: Partial<GrowthAdvice>): GrowthAdvice {
  return {
    code: 'WIN_BACK_CUSTOMERS',
    area: 'REVENUE_GROWTH',
    kind: 'OPPORTUNITY',
    title: 'Contact customers who have gone quiet',
    description: 'These customers did not pay in the last 3 months.',
    reason: 'They brought in 40% of the receipts before.',
    expected_direction: 'Revenue may go up.',
    priority: 'HIGH',
    suggested_action: 'Call them.',
    confidence: 'MEDIUM',
    metric: { label: 'Customers without a recent payment', value: 3, unit: 'count' },
    evidence: [{ label: 'Received before', value: '90000.00', unit: 'money' }],
    ...changes,
  };
}

const result: SimulationResult = {
  ...twinBasis,
  scenario: {
    revenue_change_percent: -10,
    expense_change_percent: 0,
    cost_changes: {},
    payment_delay_days: 0,
    has_new_loan: true,
    is_baseline: false,
  },
  not_applied: ['Logistics: no such costs are recorded.'],
  comparison: [
    makeRow({}),
    makeRow({
      key: 'net_cash_flow',
      label: 'Net cash flow',
      baseline: '-5000.00',
      scenario: '3000.00',
      difference: '8000.00',
      difference_percent: null,
      direction: 'UP',
      effect: 'BETTER',
    }),
    makeRow({
      key: 'net_cash_flow_without_loan',
      label: 'Without new loan money',
      baseline: '-5000.00',
      scenario: '-9000.00',
      difference: '-4000.00',
      difference_percent: null,
    }),
    makeRow({
      key: 'payables',
      label: 'You owe suppliers',
      available: false,
      baseline: null,
      scenario: null,
      difference: null,
      difference_percent: null,
      direction: null,
      effect: null,
      basis: 'TODAYS_BALANCE',
      confidence: null,
    }),
  ],
  projection: {
    baseline: projection,
    scenario: { ...projection, received_after_period: '7000.00' },
  },
  contributions: [
    {
      key: 'revenue',
      label: 'Revenue change',
      net_cash_effect: '-48000.00',
      profit_effect: '-48000.00',
      explanation: 'Sales and materials.',
    },
  ],
  warnings: [
    {
      code: 'DEBT_PRESSURE',
      title: 'Loan instalments would be hard to pay',
      severity: 'HIGH',
      explanation: 'The profit would not cover them.',
    },
  ],
  loan: {
    amount: '500000.00',
    annual_interest_rate: 12,
    tenure_months: 24,
    repayment_frequency: 'MONTHLY',
    emi: '23536.74',
    total_interest: '64881.68',
    total_repayment: '564881.68',
    final_instalment: '23536.66',
    repaid_in_period: '117683.70',
    debt_cover: 0.6,
    debt_pressure: 'HIGH',
    note: 'Hypothetical estimate.',
  },
  score_impact: {
    financial_health: {
      status: 'ESTIMATED',
      baseline: healthNow,
      scenario: { score: 41.2, category: { code: 'MODERATE', label: 'Moderate' } },
      difference: -7,
      method: 'All recorded months are recalculated.',
      components: [],
      drivers: [
        {
          key: 'operating_margin',
          title: 'Operating margin',
          effect: 'WORSE',
          baseline_score: 60,
          scenario_score: 40,
          explanation: 'The margin is lower.',
        },
      ],
      note: '',
    },
    business_stress: {
      status: 'ESTIMATED',
      baseline: stressNow,
      scenario: { score: 52, category: { code: 'HIGH', label: 'High stress' } },
      difference: 12,
      method: 'The last 3 months are recalculated.',
      changed_indicators: [
        {
          key: 'REVENUE_DECLINE',
          title: 'Revenue decline',
          baseline_severity: 'HEALTHY',
          scenario_severity: 'MODERATE',
          effect: 'WORSE',
          new_warning: true,
          explanation: 'Revenue fell 10%.',
        },
      ],
    },
  },
  advice: [makeAdvice({ code: 'CLOSE_LOSS', title: 'Get operating costs below revenue' })],
};

const advice: GrowthAdvisorData = {
  ...basis,
  opportunities: [makeAdvice({})],
  warnings: [
    makeAdvice({ code: 'COLLECT', kind: 'WARNING', title: 'Collect overdue customer invoices' }),
  ],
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

function mockApi(
  changes: {
    baseline?: Partial<TwinBaseline>;
    result?: Partial<SimulationResult>;
    advice?: Partial<GrowthAdvisorData>;
  } = {},
) {
  return {
    baseline: vi
      .spyOn(twinApi, 'getTwinBaseline')
      .mockResolvedValue({ ...baseline, ...changes.baseline }),
    simulate: vi
      .spyOn(twinApi, 'runSimulation')
      .mockResolvedValue({ ...result, ...changes.result }),
    advice: vi
      .spyOn(twinApi, 'getGrowthAdvice')
      .mockResolvedValue({ ...advice, ...changes.advice }),
  };
}

async function openPage() {
  renderPage(<DigitalTwinPage />);
  await screen.findByRole('region', { name: 'Try a Scenario' });
}

async function enter(label: string, value: string) {
  const field = screen.getByRole('textbox', { name: label });
  await userEvent.clear(field);
  if (value) await userEvent.type(field, value);
}

const run = () => userEvent.click(screen.getByRole('button', { name: /(Run|Update) simulation/ }));

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

describe('Phase 21: Digital Twin page', () => {
  it('shows the business today and keeps missing values apart from zero', async () => {
    const api = mockApi();
    await openPage();
    expect(api.baseline).toHaveBeenCalledWith(DEMO_BUSINESSES[0].id, 6, expect.anything());
    const today = region('Business today');
    expect(today.getByText('₹1,10,000.00')).toBeInTheDocument();
    expect(today.getByText('You owe suppliers').nextSibling).toHaveTextContent('Not recorded');
    expect(today.getByText('Moderate forecast confidence')).toBeInTheDocument();
    expect(region('Baseline by Month').getByText('2027-01')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Simulation results' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: /12 months/ })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Logistics (%)', hidden: true })).toBeDisabled();
  });

  it('stops wrong values before they are sent', async () => {
    const api = mockApi();
    await openPage();
    await enter('Revenue change (%)', '500');
    expect(screen.getByRole('alert')).toHaveTextContent('from -100 to 200');
    expect(screen.getByRole('button', { name: 'Run simulation' })).toBeDisabled();
    await enter('Revenue change (%)', '-10');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /Add a new loan/ }));
    await enter('Tenure (months)', '');
    expect(screen.getByRole('alert')).toHaveTextContent('whole number');
    expect(api.simulate).not.toHaveBeenCalled();
  });

  it('sends the scenario and shows baseline, scenario and difference', async () => {
    const api = mockApi();
    await openPage();
    await enter('Revenue change (%)', '-10');
    await enter('Customers pay later by (days)', '15');
    await userEvent.click(screen.getByRole('checkbox', { name: /Add a new loan/ }));
    await run();
    const results = within(await screen.findByRole('region', { name: 'Simulation results' }));
    expect(api.simulate).toHaveBeenCalledWith(
      DEMO_BUSINESSES[0].id,
      expect.objectContaining({
        horizon_months: 6,
        revenue_change_percent: '-10',
        payment_delay_days: 15,
        new_loan: { amount: '500000', annual_interest_rate: '12', tenure_months: 24 },
      }),
    );
    expect(results.getByText('Customers pay 15 days later')).toBeInTheDocument();
    expect(results.getByText('Logistics: no such costs are recorded.')).toBeInTheDocument();

    const revenue = within(results.getByRole('row', { name: /^Revenue/ }));
    expect(revenue.getByText('₹6,00,000.00')).toBeInTheDocument();
    expect(revenue.getByText('₹5,40,000.00')).toBeInTheDocument();
    expect(revenue.getByText('-₹60,000.00 (-10%)')).toBeInTheDocument();
    expect(revenue.getByText('Worse')).toBeInTheDocument();
    // the cards leave the loan money out
    expect(results.getByText('Net cash before loan')).toBeInTheDocument();
    expect(results.getByText('-10% from ₹6.00 L')).toBeInTheDocument();
    expect(results.getByText('Down from -₹5,000.00')).toBeInTheDocument();
    // no percentage of a negative baseline
    expect(results.getByRole('row', { name: /^Net cash flow/ })).toHaveTextContent('+₹8,000.00');
    expect(results.getByRole('row', { name: /^You owe suppliers/ })).toHaveTextContent(
      'Not recorded',
    );
    expect(results.getByText(/arrives after these months/)).toHaveTextContent('₹7,000.00');
    expect(region('Baseline and Scenario by Month')).toBeTruthy();
  });

  it('shows loan, warnings, causes and score effects', async () => {
    mockApi();
    await openPage();
    await run();
    const loan = within(await screen.findByRole('region', { name: 'Loan Estimate' }));
    expect(loan.getByText('₹23,536.74')).toBeInTheDocument();
    expect(loan.getByText('₹64,881.68')).toBeInTheDocument();
    expect(loan.getByText('High debt pressure')).toBeInTheDocument();
    expect(
      region('Warnings in This Scenario').getByText('Loan instalments would be hard to pay'),
    ).toBeInTheDocument();
    expect(region('What Causes the Change').getByText('-₹48,000.00')).toBeInTheDocument();
    const health = region('Effect on Financial Health');
    expect(health.getByText('-7 points, worse')).toBeInTheDocument();
    expect(health.getByText(/Operating margin: worse/)).toBeInTheDocument();
    const stress = region('Effect on Business Stress');
    // a higher stress score is worse
    expect(stress.getByText('+12 points, worse')).toBeInTheDocument();
    expect(stress.getByText(/New warning: Revenue decline, from healthy to moderate/)).toBeTruthy();
    expect(region('Advice for This Scenario').getByText(/below revenue/)).toBeInTheDocument();
  });

  it('does not compare scores that are built from different parts', async () => {
    const impact = result.score_impact;
    mockApi({
      result: {
        score_impact: {
          ...impact,
          financial_health: {
            ...impact.financial_health,
            status: 'NOT_COMPARABLE',
            difference: null,
            note: 'The two scores cannot be compared directly.',
          },
        },
      },
    });
    await openPage();
    await run();
    await screen.findByRole('region', { name: 'Simulation results' });
    const health = region('Effect on Financial Health');
    expect(health.getByText('Not comparable')).toBeInTheDocument();
    expect(health.getByText(/cannot be compared/)).toBeInTheDocument();
  });

  it('marks old results, keeps one scenario and resets', async () => {
    const api = mockApi();
    await openPage();
    await enter('Revenue change (%)', '-10');
    await run();
    await screen.findByRole('region', { name: 'Simulation results' });
    expect(screen.queryByText(/You changed the settings/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Keep to compare' }));
    expect(screen.getByRole('columnheader', { name: 'Kept scenario' })).toBeInTheDocument();

    await enter('Revenue change (%)', '20');
    expect(screen.getByText(/You changed the settings/)).toBeInTheDocument();
    await run();
    await waitFor(() => expect(api.simulate).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.queryByText(/You changed the settings/)).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Kept scenario: Revenue -10%')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Reset to baseline' }));
    expect(screen.queryByRole('region', { name: 'Simulation results' })).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Revenue change (%)' })).toHaveValue('0');
    expect(region('Baseline by Month')).toBeTruthy();
  });

  it('does not show a kept scenario of another length', async () => {
    const api = mockApi();
    await openPage();
    await run();
    await userEvent.click(await screen.findByRole('button', { name: 'Keep to compare' }));
    api.simulate.mockResolvedValue({ ...result, horizon_months: 3 });
    await userEvent.selectOptions(screen.getByLabelText('Months to look ahead'), '3');
    await run();
    expect(await screen.findByText(/another number of months/)).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Kept scenario' })).not.toBeInTheDocument();
  });

  it('shows a failed simulation and can try again', async () => {
    const api = mockApi();
    api.simulate.mockRejectedValueOnce(
      new NormalizedApiError({ message: 'Server is down', code: 'SERVER_ERROR', status: 500 }),
    );
    await openPage();
    await run();
    expect(await screen.findByText('Server is down')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(await screen.findByRole('region', { name: 'Simulation results' })).toBeInTheDocument();
  });

  it('still calculates a loan when no forecast is possible', async () => {
    mockApi({
      baseline: {
        status: 'INSUFFICIENT_DATA',
        reason: 'At least 3 months are needed.',
        confidence: null,
        projection: null,
      },
      result: {
        status: 'INSUFFICIENT_DATA',
        reason: 'At least 3 months are needed.',
        comparison: [],
        projection: null,
        contributions: [],
        warnings: [],
        loan: { ...result.loan!, debt_cover: null, debt_pressure: null },
      },
    });
    await openPage();
    expect(screen.getByText('No forecast possible')).toBeInTheDocument();
    await run();
    const loan = within(await screen.findByRole('region', { name: 'Loan Estimate' }));
    expect(loan.getByText('₹23,536.74')).toBeInTheDocument();
    expect(loan.getByText(/Not enough data to compare/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Compared with the Baseline' })).toBeNull();
  });

  it('shows loading, error and empty states', async () => {
    mockApi().baseline.mockReturnValue(new Promise<never>(() => {}));
    const view = renderPage(<DigitalTwinPage />);
    expect(
      await screen.findByRole('status', { name: 'Loading Business Digital Twin' }),
    ).toBeInTheDocument();
    view.unmount();

    const failing = vi.spyOn(twinApi, 'getTwinBaseline').mockRejectedValue(
      new NormalizedApiError({ message: 'Server is down', code: 'SERVER_ERROR', status: 500 }),
    );
    const failed = renderPage(<DigitalTwinPage />);
    const calls = failing.mock.calls.length;
    await userEvent.click(await screen.findByRole('button', { name: /Retry/ }));
    await waitFor(() => expect(failing.mock.calls.length).toBeGreaterThan(calls));
    failed.unmount();

    mockApi({ baseline: { has_records: false } });
    renderPage(<DigitalTwinPage />);
    expect(await screen.findByText('No financial records yet')).toBeInTheDocument();
  });
});

describe('Phase 21: Growth Advisor', () => {
  it('keeps opportunities and warnings apart', async () => {
    mockApi();
    await openPage();
    const good = within(await screen.findByRole('region', { name: 'Growth opportunities' }));
    expect(good.getByText('Contact customers who have gone quiet')).toBeInTheDocument();
    expect(good.getByText('High priority')).toBeInTheDocument();
    expect(good.getByText('Call them.')).toBeInTheDocument();
    expect(good.getByText('They brought in 40% of the receipts before.')).toBeInTheDocument();
    expect(good.getByText('₹90,000.00')).toBeInTheDocument();
    expect(good.getByText('Data confidence: Medium')).toBeInTheDocument();
    expect(good.queryByText(/Collect overdue/)).not.toBeInTheDocument();
    expect(region('Warnings to solve first').getByText(/Collect overdue/)).toBeInTheDocument();
  });

  it('has its own empty and error state', async () => {
    mockApi({ advice: { opportunities: [], warnings: [] } });
    const view = renderPage(<DigitalTwinPage />);
    expect(await screen.findByText(/do not show a clear growth opportunity/)).toBeInTheDocument();
    view.unmount();

    mockApi().advice.mockRejectedValue(new Error('No advice today'));
    await openPage();
    expect(await screen.findByText('No advice today')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run simulation' })).toBeEnabled();
  });
});

describe('Phase 21: API, navigation and helpers', () => {
  it('calls the business endpoints', async () => {
    const request = vi
      .spyOn(apiClient, 'request')
      .mockResolvedValue({ data: { success: true, data: {}, meta: {} } });
    await twinApi.getTwinBaseline('biz 1', 3);
    await twinApi.runSimulation('biz 1', toRequest(EMPTY_FORM));
    await twinApi.getGrowthAdvice('biz 1');
    expect(request.mock.calls.map(([config]) => `${config.method} ${config.url}`)).toEqual([
      'GET /businesses/biz%201/digital-twin/baseline/',
      'POST /businesses/biz%201/digital-twin/simulate/',
      'GET /businesses/biz%201/growth-advisor/',
    ]);
  });

  it('is no longer marked as coming soon in the menu', () => {
    const item = NAV_GROUPS.flatMap((g) => g.items).find(
      (i) => i.to === ROUTES.INTELLIGENCE_DIGITAL_TWIN,
    );
    expect(item).toBeDefined();
    expect(item?.comingSoon).toBeUndefined();
  });

  it('checks the limits of every field', () => {
    expect(validateForm(EMPTY_FORM)).toEqual({});
    const wrong = validateForm({
      ...EMPTY_FORM,
      revenue: 'abc',
      expenses: '1.234',
      delay: '1.5',
      lines: { ...EMPTY_FORM.lines, salaries: '-101' },
      withLoan: true,
      amount: '10',
      rate: '61',
      tenure: '0',
    });
    expect(Object.keys(wrong).sort()).toEqual(
      ['amount', 'delay', 'expenses', 'rate', 'revenue', 'salaries', 'tenure'].sort(),
    );
    // loan values do not matter while no loan is added
    expect(validateForm({ ...EMPTY_FORM, amount: '' })).toEqual({});
  });

  it('describes a scenario and keeps an explicit zero', () => {
    const request = toRequest({
      ...EMPTY_FORM,
      expenses: '8',
      lines: { ...EMPTY_FORM.lines, salaries: '0' },
      withLoan: true,
    });
    expect(request.salary_change_percent).toBe('0');
    expect(request.material_cost_change_percent).toBeUndefined();
    expect(describeScenario(request, 'INR')).toEqual([
      'Operating costs +8%',
      'Salaries 0%',
      'Loan of ₹5,00,000.00 at 12% for 24 months',
    ]);
    expect(effectTone('WORSE')).toBe('danger');
    expect(effectTone(null)).toBe('neutral');
  });
});
