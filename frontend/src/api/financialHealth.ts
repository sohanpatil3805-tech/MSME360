import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';

export type HealthCategoryCode =
  | 'STRONG'
  | 'HEALTHY'
  | 'NEEDS_ATTENTION'
  | 'AT_RISK'
  | 'PROVISIONAL'
  | 'INSUFFICIENT_DATA';
export type HealthConfidence = 'HIGH' | 'MODERATE' | 'LOW' | 'INSUFFICIENT_DATA';
export type AssessmentStatus = 'ASSESSED' | 'PARTIAL' | 'NOT_ASSESSED';
export type RiskSeverity = 'INFO' | 'WARNING' | 'CRITICAL';
export type AdvicePriority = 'HIGH' | 'MEDIUM' | 'LOW';

export interface HealthEvidence {
  label: string;
  value: string | number;
  unit: string;
}

export interface HealthMetric {
  key: string;
  title: string;
  status: AssessmentStatus;
  value: number | null;
  unit: string;
  score: number | null;
  weight_percent: number;
  scores_zero_at: number;
  scores_full_at: number;
  formula: string;
  explanation: string;
  points: number | null;
  max_points: number | null;
  evidence: HealthEvidence[];
}

export interface HealthComponent {
  key: string;
  title: string;
  status: AssessmentStatus;
  score: number | null;
  weight_percent: number;
  effective_weight_percent: number | null;
  contribution: number | null;
  evidence_percent: number;
  metrics: HealthMetric[];
}

export interface HealthFactor {
  metric: string;
  component: string;
  title: string;
  score: number;
  points: number | null;
  max_points: number | null;
  explanation: string;
  evidence: HealthEvidence[];
}

export interface HealthRisk {
  code: string;
  title: string;
  severity: RiskSeverity;
  component: string;
  explanation: string;
  evidence: HealthEvidence[];
  period: { date_from: string | null; date_to: string | null };
  suggested_action: string;
}

export interface HealthRecommendation {
  code: string;
  title: string;
  component: string;
  priority: AdvicePriority;
  explanation: string;
  evidence: HealthEvidence[];
  suggested_action: string;
  points_available: number | null;
}

export interface FinancialHealth {
  currency: string;
  status: 'READY' | 'INSUFFICIENT_DATA';
  overall_score: number | null;
  score_scale: { min: number; max: number };
  score_range: { lowest: number; highest: number } | null;
  category: { code: HealthCategoryCode; label: string };
  category_bands: Array<{ code: HealthCategoryCode; label: string; minimum: number }>;
  summary: string;
  withheld_reasons: string[];
  confidence: HealthConfidence;
  components: HealthComponent[];
  positive_factors: HealthFactor[];
  negative_factors: HealthFactor[];
  risk_indicators: HealthRisk[];
  recommendations: HealthRecommendation[];
  data_completeness: {
    percent: number;
    months_recorded: number;
    months_expected: number;
    records_checked: number;
    customer_invoices: number;
    supplier_invoices: number;
    loans: number;
    missing_information: Array<{
      component: string;
      metric: string;
      title: string;
      reason: string;
    }>;
  };
  assessment_period: { date_from: string; date_to: string; balances_as_of: string };
  limitations: string[];
  engine_version: string;
  config_version: string;
  input_fingerprint: string;
  calculated_at: string;
}

export function getFinancialHealth(
  businessId: string,
  signal?: AbortSignal,
): Promise<FinancialHealth> {
  return requestData<FinancialHealth>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.financialHealth(businessId),
    signal,
  });
}
