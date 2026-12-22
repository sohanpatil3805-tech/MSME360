import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';
import type { HealthEvidence } from './financialHealth';

export type StressSeverity = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | 'HEALTHY';
export type StressCategoryCode = StressSeverity | 'INSUFFICIENT_DATA';
export type RescuePriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type RescueCategory = 'COLLECTIONS' | 'PAYMENTS' | 'COSTS' | 'INVENTORY';
export type ForecastConfidence = 'LOW' | 'MODERATE' | 'HIGHER';

interface AssessmentBasis {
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

export interface StressIndicator {
  key: string;
  title: string;
  status: 'ASSESSED' | 'INSUFFICIENT_DATA' | 'UNAVAILABLE';
  severity: StressSeverity | null;
  value: number | null;
  unit: string;
  comparison: {
    current_label: string;
    current: string | number;
    previous_label: string;
    previous: string | number;
    unit: string;
  } | null;
  detection_rule: {
    measures: string;
    thresholds: Array<{ severity: StressSeverity; minimum: number }>;
  };
  explanation: string;
  evidence: HealthEvidence[];
  recommended_action: string;
  weight_percent: number;
  contribution: number | null;
}

export interface BusinessStress extends AssessmentBasis {
  status: 'READY' | 'INSUFFICIENT_DATA';
  overall_score: number | null;
  score_scale: { min: number; max: number; higher_is: 'worse' };
  category: { code: StressCategoryCode; label: string };
  category_bands: Array<{ code: StressSeverity; label: string; minimum: number }>;
  category_raised: boolean;
  coverage_percent: number;
  summary: string;
  counts: {
    critical: number;
    high: number;
    moderate: number;
    low: number;
    healthy: number;
    not_assessed: number;
  };
  indicators: StressIndicator[];
  major_factors: Array<{
    key: string;
    title: string;
    severity: StressSeverity;
    contribution: number | null;
    explanation: string;
  }>;
  priority_actions: Array<{ indicator: string; severity: StressSeverity; action: string }>;
  monthly_trend: Array<{
    period: string;
    revenue: string;
    expenses: string;
    net_cash_movement: string;
    cumulative_net_movement: string;
  }>;
  financial_health: { score: number | null; category: { code: string; label: string } };
}

export interface RescueRecommendation {
  id: string;
  code: string;
  category: RescueCategory;
  title: string;
  description: string;
  reason: string;
  potential_impact: string;
  suggested_action: string;
  amount: string | null;
  due_date: string | null;
  priority: RescuePriority;
  priority_score: number;
  priority_factors: Array<{
    key: string;
    label: string;
    score: number;
    weight: number;
    detail: string;
  }>;
  confidence: string;
  evidence: HealthEvidence[];
  related: Array<{
    type: string;
    id: string;
    label: string;
    amount: string | null;
    detail: string;
  }>;
  related_total: number;
}

export interface RescueRisk {
  code: string;
  title: string;
  status: 'DETECTED' | 'NOT_DETECTED' | 'INSUFFICIENT_DATA' | 'UNAVAILABLE';
  severity: StressSeverity | null;
  explanation: string;
  evidence: HealthEvidence[];
}

export interface CashflowRescue extends AssessmentBasis {
  liquidity: {
    status: StressCategoryCode;
    explanation: string;
    checks: Array<{ label: string; severity: StressSeverity | null }>;
  };
  available_cash: { amount: string | null; status: string; reason: string };
  upcoming_payments: {
    days: number;
    overdue_bills: string;
    bills_due: string;
    loan_instalments_due: string;
    total: string;
    percent_of_monthly_inflow: number | null;
    severity: StressSeverity | null;
  };
  projected_net_movement: {
    amount: string | null;
    confidence: ForecastConfidence | null;
    reason: string;
  };
  overdue_receivables: { amount: string; invoice_count: number };
  counts: { total: number; critical: number; high: number; medium: number; low: number };
  risks: RescueRisk[];
  recommendations: RescueRecommendation[];
  priority_method: {
    weights: Record<string, number>;
    minimums: Array<{ priority: RescuePriority; minimum: number }>;
    confidence_factors: Record<string, number>;
  };
}

export function getBusinessStress(
  businessId: string,
  signal?: AbortSignal,
): Promise<BusinessStress> {
  return requestData<BusinessStress>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.stressRadar(businessId),
    signal,
  });
}

export function getCashflowRescue(
  businessId: string,
  signal?: AbortSignal,
): Promise<CashflowRescue> {
  return requestData<CashflowRescue>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.cashflowRescue(businessId),
    signal,
  });
}
