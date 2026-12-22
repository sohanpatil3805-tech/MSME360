import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import { apiClient } from '../api/client';
import * as passportApi from '../api/creditPassport';
import type { CreditPassport } from '../api/creditPassport';
import type { HealthComponent, HealthRisk } from '../api/financialHealth';
import { NormalizedApiError } from '../api/types';
import { CreditPassportPage } from '../features/credit-passport/CreditPassportPage';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';

const period = { date_from: '2025-12-01', date_to: '2026-11-30' };

function makeComponent(key: string, title: string, changes: Partial<HealthComponent> = {}) {
  return {
    key,
    title,
    status: 'ASSESSED' as const,
    score: 60,
    weight_percent: 20,
    effective_weight_percent: 20,
    contribution: 12,
    evidence_percent: 100,
    metrics: [
      {
        key: `${key}_metric`,
        title: `${title} check`,
        status: 'ASSESSED' as const,
        value: 5,
        unit: 'percent',
        score: 60,
        weight_percent: 100,
        scores_zero_at: 0,
        scores_full_at: 10,
        formula: 'a / b',
        explanation: `${title} explained.`,
        points: 12,
        max_points: 20,
        evidence: [],
      },
    ],
    ...changes,
  };
}

function makeRisk(code: string, title: string, severity: HealthRisk['severity']): HealthRisk {
  return {
    code,
    title,
    severity,
    component: 'profitability',
    explanation: `${title} explained.`,
    evidence: [{ label: `${title} amount`, value: '1200.00', unit: 'money' }],
    period,
    suggested_action: `Act on ${title}.`,
  };
}

const passport: CreditPassport = {
  currency: 'INR',
  profile_status: { code: 'COMPLETE', label: 'Records complete' },
  business_profile: {
    business_name: 'Asha Looms',
    business_code: 'DEMO-X-1',
    business_type: 'Partnership Firm',
    industry: 'Textiles & Apparel',
    registration_type: 'Udyam / MSME Registered',
    gstin_recorded: true,
    pan_recorded: false,
    city: 'Pune',
    state: 'Maharashtra',
    country: 'India',
    establishment_date: null,
    years_operating: null,
    annual_turnover_range: null,
    employee_count_range: '6 - 20',
    is_fictional: true,
    completeness: { percent: 83, missing_fields: ['Establishment date', 'Annual turnover range'] },
  },
  financial_summary: {
    ...period,
    balances_as_of: '2026-12-22',
    transaction_count: 24,
    months_with_data: 12,
    revenue: '1200000.00',
    expenses: '900000.00',
    average_monthly_revenue: '100000.00',
    average_monthly_expenses: '75000.00',
    cash_inflow: '1250000.00',
    cash_outflow: '900000.00',
    net_cash_movement: '350000.00',
    monthly_series: [
      {
        period: '2026-11',
        revenue: '101000.00',
        expenses: '71000.00',
        inflow: '102000.00',
        outflow: '72000.00',
        net_cash_flow: '30000.00',
      },
    ],
    receivables: {
      invoice_count: 10,
      open_invoice_count: 4,
      total_billed: '500000.00',
      outstanding: '81000.00',
      overdue: '21000.00',
      status_counts: { PAID: 6, OVERDUE: 4, DISPUTED: 0 },
      ageing: [],
    },
    payables: null,
    loans: {
      loan_count: 2,
      open_loan_count: 2,
      outstanding: '640000.00',
      loans_without_balance: 1,
      status_counts: { ACTIVE: 2 },
    },
    notes: ['It is not accounting profit.'],
  },
  financial_health: {
    currency: 'INR',
    status: 'READY',
    overall_score: 63.4,
    score_scale: { min: 0, max: 100 },
    score_range: { lowest: 63.4, highest: 63.4 },
    category: { code: 'NEEDS_ATTENTION', label: 'Needs attention' },
    category_bands: [],
    summary: 'The score is 63.4 out of 100.',
    withheld_reasons: [],
    confidence: 'MODERATE',
    components: [
      makeComponent('cash_flow', 'Cash Flow Health'),
      makeComponent('revenue_stability', 'Revenue Stability'),
      makeComponent('profitability', 'Profitability'),
      makeComponent('debt_burden', 'Debt and Liability Burden', {
        status: 'NOT_ASSESSED',
        score: null,
        contribution: null,
        effective_weight_percent: null,
      }),
      makeComponent('receivables_payables', 'Receivables and Payables'),
      makeComponent('data_reliability', 'Financial Data Reliability'),
    ],
    positive_factors: [
      {
        metric: 'operating_margin',
        component: 'profitability',
        title: 'Operating margin',
        score: 90,
        points: 9,
        max_points: 10,
        explanation: 'The business kept 25% of revenue.',
        evidence: [],
      },
    ],
    negative_factors: [],
    risk_indicators: [
      makeRisk('OPERATING_LOSS', 'Operating at a loss', 'CRITICAL'),
      makeRisk('LIQUIDITY_SHORTAGE', 'Possible cash shortage', 'WARNING'),
      makeRisk('INCOMPLETE_RECORDS', 'Some records are missing', 'INFO'),
    ],
    recommendations: [
      {
        code: 'REVIEW_LOAN_REPAYMENTS',
        title: 'Review loan repayment obligations',
        component: 'debt_burden',
        priority: 'HIGH',
        explanation: 'Repayments are high.',
        evidence: [],
        suggested_action: 'List every loan.',
        points_available: 4,
      },
    ],
    data_completeness: {
      percent: 85,
      months_recorded: 12,
      months_expected: 12,
      records_checked: 34,
      customer_invoices: 10,
      supplier_invoices: 0,
      loans: 2,
      missing_information: [
        {
          component: 'receivables_payables',
          metric: 'overdue_payables',
          title: 'Overdue share of payables',
          reason: 'No supplier invoices are recorded.',
        },
      ],
    },
    assessment_period: { ...period, balances_as_of: '2026-12-22' },
    limitations: ['The bank balance is not recorded.'],
    engine_version: 'e',
    config_version: '1.0.0',
    input_fingerprint: 'abc',
    calculated_at: '2026-12-22T10:00:00Z',
  },
  indicator_kinds: {
    OPERATING_LOSS: 'FINANCIAL_WEAKNESS',
    LIQUIDITY_SHORTAGE: 'POTENTIAL_RISK',
    INCOMPLETE_RECORDS: 'MISSING_INFORMATION',
  },
  evidence: [
    {
      key: 'cash_movement',
      title: 'Cash inflow and outflow',
      source: 'Transactions',
      period,
      availability: 'AVAILABLE',
      summary: 'Recorded money in and out.',
      relevance: 'Bills are paid from cash.',
      figures: [{ label: 'Cash in', value: '1250000.00', unit: 'money' }],
    },
    {
      key: 'payables',
      title: 'Outstanding payables',
      source: 'Supplier invoices',
      period: { date_from: null, date_to: '2026-12-22' },
      availability: 'UNAVAILABLE',
      summary: 'No supplier invoices are recorded.',
      relevance: 'Money owed to suppliers.',
      figures: [],
    },
  ],
  disclaimer: 'It is not a credit rating and does not promise a loan.',
  generated_at: '2026-12-22T10:00:00Z',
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
            <CreditPassportPage />
          </MemoryRouter>
        </BusinessProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

async function renderLoaded(changes: Partial<CreditPassport> = {}) {
  const spy = vi
    .spyOn(passportApi, 'getCreditPassport')
    .mockResolvedValue({ ...passport, ...changes });
  const view = renderPage();
  await screen.findByRole('article');
  return { ...view, spy };
}

const section = (name: string) => within(screen.getByRole('region', { name }));

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

describe('Phase 19: Credit Passport page', () => {
  it('shows the business, period and fictional label from the API', async () => {
    const { spy } = await renderLoaded();

    expect(screen.getByRole('heading', { name: 'Financial Credit Passport' })).toBeInTheDocument();
    expect(screen.getByText('Asha Looms')).toBeInTheDocument();
    expect(screen.getByText('Fictional demo data')).toBeInTheDocument();
    expect(screen.getByText('Records complete')).toBeInTheDocument();
    expect(screen.getAllByText('01 Dec 2025 to 30 Nov 2026').length).toBeGreaterThan(0);
    expect(spy).toHaveBeenCalledWith(DEMO_BUSINESSES[0].id, expect.anything());
  });

  it('calls the business credit passport endpoint', async () => {
    const request = vi
      .spyOn(apiClient, 'request')
      .mockResolvedValue({ data: { success: true, data: passport, meta: {} } });
    await passportApi.getCreditPassport('biz-1');
    expect(request.mock.calls[0][0]).toMatchObject({
      method: 'GET',
      url: '/businesses/biz-1/credit-passport/',
    });
  });

  it('says which profile details are missing', async () => {
    await renderLoaded();
    const profile = section('Business Profile');
    expect(profile.getByText('Textiles & Apparel')).toBeInTheDocument();
    expect(profile.getByText('GSTIN')).toBeInTheDocument();
    expect(profile.getAllByText('Not recorded')).toHaveLength(2);
    expect(profile.getByText(/Establishment date, Annual turnover range/)).toBeInTheDocument();
  });

  it('shows the Phase 18 score, category and disclaimer', async () => {
    await renderLoaded();
    const health = section('Financial Health Overview');
    expect(
      health.getByRole('img', { name: 'Financial health score 63.4 out of 100, Needs attention' }),
    ).toBeInTheDocument();
    expect(health.getByText('This is not a credit rating')).toBeInTheDocument();
    expect(health.getByText(passport.disclaimer)).toBeInTheDocument();
    expect(health.queryByText(/Possible range/)).not.toBeInTheDocument();
  });

  it('shows a provisional assessment with its range', async () => {
    await renderLoaded({
      profile_status: { code: 'PROVISIONAL', label: 'Provisional' },
      financial_health: {
        ...passport.financial_health,
        overall_score: 94.7,
        score_range: { lowest: 52.5, highest: 97 },
        category: { code: 'PROVISIONAL', label: 'Provisional' },
      },
    });
    expect(screen.getAllByText('Provisional')).toHaveLength(2);
    expect(screen.getByText(/52.5 to 97/)).toBeInTheDocument();
  });

  it('shows totals, balances and a note for missing invoices', async () => {
    await renderLoaded();
    const performance = section('Financial Performance');
    expect(performance.getByText('₹12,00,000.00')).toBeInTheDocument();
    expect(performance.getByText('₹3,50,000.00')).toBeInTheDocument();
    expect(performance.getByText('₹81,000.00')).toBeInTheDocument();
    expect(performance.getByText(/Paid 6, Overdue 4/)).toBeInTheDocument();
    expect(performance.getByText('No invoices of this kind are recorded.')).toBeInTheDocument();
    expect(performance.getByText(/Balance missing for 1/)).toBeInTheDocument();
    expect(performance.getByText('₹1,01,000.00')).toBeInTheDocument();
  });

  it('never shows unrecorded money as zero', async () => {
    await renderLoaded({
      financial_summary: {
        ...passport.financial_summary,
        revenue: null,
        expenses: null,
        average_monthly_revenue: null,
        average_monthly_expenses: null,
        net_cash_movement: null,
        monthly_series: [],
        receivables: null,
        loans: null,
      },
    });
    const performance = section('Financial Performance');
    expect(performance.getAllByText('Not recorded')).toHaveLength(5);
    expect(performance.queryByText('₹0.00')).not.toBeInTheDocument();
    expect(performance.getByText(/does not prove that the business has no debt/)).toBeInTheDocument();
  });

  it('shows all six components with weight and contribution', async () => {
    await renderLoaded();
    const breakdown = section('Score Breakdown');
    expect(breakdown.getAllByRole('meter')).toHaveLength(6);
    expect(breakdown.getAllByText(/adds 12 of 20 points/)).toHaveLength(5);
    expect(breakdown.getByText('Not assessed, not enough records')).toBeInTheDocument();
    expect(breakdown.getByText('Profitability explained.')).toBeInTheDocument();
  });

  it('shows evidence with source, period, value and availability', async () => {
    await renderLoaded();
    const evidence = section('Financial Evidence');
    expect(
      evidence.getByText(/Source: Transactions\. 01 Dec 2025 to 30 Nov 2026/),
    ).toBeInTheDocument();
    expect(evidence.getByText('₹12,50,000.00')).toBeInTheDocument();
    expect(evidence.getByText(/As of 22 Dec 2026/)).toBeInTheDocument();
    expect(evidence.getByText('Unavailable')).toBeInTheDocument();
    expect(evidence.getAllByText('Why it matters:')).toHaveLength(2);
  });

  it('keeps weaknesses, potential risks and missing records apart', async () => {
    await renderLoaded();
    const strengths = section('Financial Strengths and Risks');
    expect(strengths.getByText('The business kept 25% of revenue.')).toBeInTheDocument();
    const names = strengths.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual([
      'Positive indicators',
      'Financial weaknesses',
      'Operating at a loss',
      'Potential risks',
      'Possible cash shortage',
      'Missing or unreliable information',
      'Some records are missing',
    ]);
    expect(strengths.getByText('Critical')).toBeInTheDocument();
    expect(strengths.getByText('Act on Operating at a loss.')).toBeInTheDocument();
  });

  it('still shows a risk the server did not group', async () => {
    await renderLoaded({ indicator_kinds: {} });
    expect(screen.getByText('Operating at a loss')).toBeInTheDocument();
  });

  it('links each recommendation to the page where it can be worked on', async () => {
    await renderLoaded();
    const roadmap = section('Improvement Roadmap');
    expect(roadmap.getByText('High priority')).toBeInTheDocument();
    expect(roadmap.getByRole('link', { name: 'Open loans' })).toHaveAttribute('href', '/loans');
    expect(roadmap.getByText(/does not guarantee a higher score/)).toBeInTheDocument();
  });

  it('shows missing data and limitations', async () => {
    await renderLoaded();
    const data = section('Data Completeness');
    expect(data.getByText('No supplier invoices are recorded.')).toBeInTheDocument();
    expect(data.getByText('The bank balance is not recorded.')).toBeInTheDocument();
    expect(data.getByText(/its weight is shared among the other checks/)).toBeInTheDocument();
  });

  it('prints the same page with every detail opened', async () => {
    const { container } = await renderLoaded();
    const print = vi.fn();
    vi.stubGlobal('print', print);
    await userEvent.click(screen.getByRole('button', { name: 'Print or save as PDF' }));
    expect(print).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();

    const title = document.title;
    const closed = () => container.querySelectorAll('details:not([open])').length;
    const before = closed();
    expect(before).toBeGreaterThan(6);
    fireEvent(window, new Event('beforeprint'));
    expect(closed()).toBe(0);
    expect(document.title).toBe('Credit Passport - Asha Looms');
    fireEvent(window, new Event('afterprint'));
    expect(closed()).toBe(before);
    expect(document.title).toBe(title);
  });

  it('shows a loading state', async () => {
    vi.spyOn(passportApi, 'getCreditPassport').mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(
      await screen.findByRole('status', { name: 'Loading credit passport' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /print/i })).not.toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    const spy = vi
      .spyOn(passportApi, 'getCreditPassport')
      .mockRejectedValueOnce(
        new NormalizedApiError({ message: 'Server problem', code: 'INTERNAL_ERROR', status: 500 }),
      )
      .mockResolvedValue(passport);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /retry|try again/i }));
    expect(await screen.findByRole('article')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('shows an empty state when the business has no records', async () => {
    vi.spyOn(passportApi, 'getCreditPassport').mockResolvedValue({
      ...passport,
      financial_health: {
        ...passport.financial_health,
        overall_score: null,
        data_completeness: {
          ...passport.financial_health.data_completeness,
          records_checked: 0,
          loans: 0,
        },
      },
    });
    renderPage();
    expect(await screen.findByText('No financial records yet')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /print/i })).not.toBeInTheDocument();
  });

  it('translates the section titles', async () => {
    await renderLoaded();
    changeAppLanguage('mr');
    expect(await screen.findByText('हे क्रेडिट रेटिंग नाही')).toBeInTheDocument();
  });
});
