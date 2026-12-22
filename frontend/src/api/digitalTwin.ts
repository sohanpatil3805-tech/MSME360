import type { ForecastConfidence, RescuePriority, StressSeverity } from './businessStress';
import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';
import type { HealthEvidence } from './financialHealth';

export type HorizonMonths = 3 | 6 | 12;
export type ScenarioEffect = 'BETTER' | 'WORSE' | 'NEUTRAL';
export type CostLineKey = 'materials' | 'salaries' | 'utilities' | 'logistics' | 'other';

interface Basis {
  currency: string;
  has_records: boolean;
  assessment_period: { date_from: string; date_to: string; balances_as_of: string };
  data_quality: {
    score: number | null;
    records_checked: number;
    months_recorded: number;
    months_expected: number;
  };
  limitations: string[];
  engine_version: string;
  calculated_at: string;
}

interface TwinBasis extends Basis {
  status: 'READY' | 'INSUFFICIENT_DATA';
  reason: string;
  horizon_months: HorizonMonths;
  confidence: ForecastConfidence | null;
  confidence_reason: string;
  assumptions: string[];
}

export interface ScoreValue {
  score: number | null;
  category: { code: string; label: string };
}

export interface ProjectedMonth {
  period: string;
  revenue: string;
  expenses: string;
  operating_profit: string;
  cash_inflow: string;
  cash_outflow: string;
  loan_repayments: string;
  net_cash_flow: string;
  cumulative_net_cash_flow: string;
}

export interface Projection {
  months: ProjectedMonth[];
  cash_needed: string;
  received_after_period: string;
}

export interface TwinBaseline extends TwinBasis {
  horizon_options: Array<{ months: HorizonMonths; available: boolean; reason: string }>;
  data_availability: Array<{ key: string; label: string; available: boolean; detail: string }>;
  recent_monthly_average: {
    months: string[];
    revenue: string | null;
    expenses: string | null;
    operating_profit: string | null;
    net_cash_flow: string | null;
  };
  balances: {
    receivables: string | null;
    payables: string | null;
    monthly_loan_repayments: string | null;
    bank_balance: string | null;
  };
  cost_lines: Array<{
    key: CostLineKey;
    label: string;
    available: boolean;
    monthly_average: string | null;
  }>;
  payment_delay_available: boolean;
  current_scores: { financial_health: ScoreValue; business_stress: ScoreValue };
  projection: Projection | null;
}

export interface SimulationRequest {
  horizon_months: HorizonMonths;
  revenue_change_percent: string;
  expense_change_percent: string;
  material_cost_change_percent?: string;
  salary_change_percent?: string;
  utility_change_percent?: string;
  logistics_change_percent?: string;
  payment_delay_days: number;
  new_loan?: { amount: string; annual_interest_rate: string; tenure_months: number };
}

export interface ComparisonRow {
  key: string;
  label: string;
  available: boolean;
  baseline: string | null;
  scenario: string | null;
  difference: string | null;
  difference_percent: number | null;
  direction: 'UP' | 'DOWN' | 'SAME' | null;
  effect: ScenarioEffect | null;
  basis: 'FORECAST' | 'TODAYS_BALANCE';
  confidence: ForecastConfidence | null;
}

export interface LoanResult {
  amount: string;
  annual_interest_rate: number;
  tenure_months: number;
  repayment_frequency: 'MONTHLY';
  emi: string;
  total_interest: string;
  total_repayment: string;
  final_instalment: string;
  repaid_in_period: string | null;
  debt_cover: number | null;
  debt_pressure: StressSeverity | null;
  note: string;
}

interface ScoreImpact {
  status: 'ESTIMATED' | 'NOT_COMPARABLE' | 'INSUFFICIENT_DATA';
  baseline: ScoreValue;
  scenario: ScoreValue;
  difference: number | null;
  method: string;
}

export interface HealthImpact extends ScoreImpact {
  components: Array<{
    key: string;
    title: string;
    baseline: number | null;
    scenario: number | null;
  }>;
  drivers: Array<{
    key: string;
    title: string;
    effect: ScenarioEffect;
    baseline_score: number;
    scenario_score: number;
    explanation: string;
  }>;
  note: string;
}

export interface StressImpact extends ScoreImpact {
  changed_indicators: Array<{
    key: string;
    title: string;
    baseline_severity: StressSeverity;
    scenario_severity: StressSeverity;
    effect: ScenarioEffect;
    new_warning: boolean;
    explanation: string;
  }>;
}

export interface GrowthAdvice {
  code: string;
  area: string;
  kind: 'OPPORTUNITY' | 'WARNING';
  title: string;
  description: string;
  reason: string;
  expected_direction: string;
  priority: RescuePriority;
  suggested_action: string;
  confidence: 'LOW' | 'MEDIUM' | 'HIGH';
  metric: HealthEvidence;
  evidence: HealthEvidence[];
}

export interface SimulationResult extends TwinBasis {
  scenario: {
    revenue_change_percent: number;
    expense_change_percent: number;
    cost_changes: Partial<Record<CostLineKey, number>>;
    payment_delay_days: number;
    has_new_loan: boolean;
    is_baseline: boolean;
  };
  not_applied: string[];
  comparison: ComparisonRow[];
  projection: { baseline: Projection; scenario: Projection } | null;
  contributions: Array<{
    key: string;
    label: string;
    net_cash_effect: string;
    profit_effect: string;
    explanation: string;
  }>;
  warnings: Array<{ code: string; title: string; severity: StressSeverity; explanation: string }>;
  loan: LoanResult | null;
  score_impact: { financial_health: HealthImpact; business_stress: StressImpact };
  advice: GrowthAdvice[];
}

export interface GrowthAdvisorData extends Basis {
  opportunities: GrowthAdvice[];
  warnings: GrowthAdvice[];
}

export function getTwinBaseline(
  businessId: string,
  horizon: HorizonMonths,
  signal?: AbortSignal,
): Promise<TwinBaseline> {
  return requestData<TwinBaseline>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.digitalTwinBaseline(businessId),
    params: { horizon },
    signal,
  });
}

export function runSimulation(
  businessId: string,
  scenario: SimulationRequest,
): Promise<SimulationResult> {
  return requestData<SimulationResult>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.digitalTwinSimulate(businessId),
    data: scenario,
  });
}

export function getGrowthAdvice(
  businessId: string,
  signal?: AbortSignal,
): Promise<GrowthAdvisorData> {
  return requestData<GrowthAdvisorData>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.growthAdvisor(businessId),
    signal,
  });
}
