import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';
import type { FinancialHealth, HealthEvidence } from './financialHealth';

export type PassportStatusCode = 'COMPLETE' | 'INCOMPLETE' | 'PROVISIONAL' | 'INSUFFICIENT_DATA';
export type EvidenceAvailability = 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE';
export type IndicatorKind = 'FINANCIAL_WEAKNESS' | 'POTENTIAL_RISK' | 'MISSING_INFORMATION';

export interface PassportProfile {
  business_name: string;
  business_code: string;
  business_type: string;
  industry: string;
  registration_type: string;
  gstin_recorded: boolean;
  pan_recorded: boolean;
  city: string | null;
  state: string | null;
  country: string | null;
  establishment_date: string | null;
  years_operating: number | null;
  annual_turnover_range: string | null;
  employee_count_range: string | null;
  is_fictional: boolean;
  completeness: { percent: number; missing_fields: string[] };
}

export interface PassportMonth {
  period: string;
  revenue: string;
  expenses: string;
  inflow: string;
  outflow: string;
  net_cash_flow: string;
}

export interface PassportInvoices {
  invoice_count: number;
  open_invoice_count: number;
  total_billed: string;
  outstanding: string;
  overdue: string;
  status_counts: Record<string, number>;
  ageing: Array<{ bucket: string; amount: string; count: number }>;
}

export interface PassportLoans {
  loan_count: number;
  open_loan_count: number;
  outstanding: string | null;
  loans_without_balance: number;
  status_counts: Record<string, number>;
}

export interface PassportSummary {
  date_from: string;
  date_to: string;
  balances_as_of: string;
  transaction_count: number;
  months_with_data: number;
  revenue: string | null;
  expenses: string | null;
  average_monthly_revenue: string | null;
  average_monthly_expenses: string | null;
  cash_inflow: string | null;
  cash_outflow: string | null;
  net_cash_movement: string | null;
  monthly_series: PassportMonth[];
  receivables: PassportInvoices | null;
  payables: PassportInvoices | null;
  loans: PassportLoans | null;
  notes: string[];
}

export interface PassportEvidence {
  key: string;
  title: string;
  source: string;
  period: { date_from: string | null; date_to: string };
  availability: EvidenceAvailability;
  summary: string;
  relevance: string;
  figures: HealthEvidence[];
}

export interface CreditPassport {
  currency: string;
  profile_status: { code: PassportStatusCode; label: string };
  business_profile: PassportProfile;
  financial_summary: PassportSummary;
  financial_health: FinancialHealth;
  indicator_kinds: Record<string, IndicatorKind>;
  evidence: PassportEvidence[];
  disclaimer: string;
  generated_at: string;
}

export function getCreditPassport(
  businessId: string,
  signal?: AbortSignal,
): Promise<CreditPassport> {
  return requestData<CreditPassport>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.creditPassport(businessId),
    signal,
  });
}
