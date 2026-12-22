import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';

export type CashflowPeriod =
  | '7d'
  | '30d'
  | '90d'
  | '180d'
  | 'current_month'
  | 'previous_month'
  | 'all'
  | 'custom';

export interface CashflowDateParams {
  period?: CashflowPeriod;
  date_from?: string;
  date_to?: string;
}

export interface CategoryTotal {
  category: string;
  amount: string;
  count: number;
  share_percent?: number;
}

export interface CashflowSummary {
  currency: string;
  period: string;
  date_from: string | null;
  date_to: string | null;
  transaction_count: number;
  total_inflows: string;
  total_outflows: string;
  net_cash_movement: string;
  total_revenue: string;
  total_expenses: string;
  net_operating_profit: string;
  available_cash_balance: string | null;
  available_cash_reason: string;
  previous_period: {
    date_from: string;
    date_to: string;
    total_inflows: string;
    total_outflows: string;
    net_cash_movement: string;
    transaction_count: number;
  } | null;
  period_changes: {
    inflows_pct: number | null;
    outflows_pct: number | null;
    net_movement_pct: number | null;
  } | null;
  top_inflow_categories: CategoryTotal[];
  top_outflow_categories: CategoryTotal[];
}

export interface CashflowTrendPoint {
  period: string;
  inflow: string;
  outflow: string;
  net_cash_flow: string;
  revenue: string;
  expenses: string;
  transaction_count: number;
}

export interface CashflowTrends {
  currency: string;
  period: string;
  granularity: 'daily' | 'weekly' | 'monthly';
  date_from: string | null;
  date_to: string | null;
  series: CashflowTrendPoint[];
}

export interface CashflowCategories {
  currency: string;
  period: string;
  inflows: CategoryTotal[];
  outflows: CategoryTotal[];
  expenses: CategoryTotal[];
}

export interface AgeingBucket {
  bucket: string;
  amount: string;
  count: number;
  tone: 'ok' | 'brand' | 'warn' | 'danger';
}

export interface PartyExposure {
  party_id: string;
  party_name: string;
  outstanding_amount: string;
  total_billed: string;
  invoice_count: number;
  exposure_percent: number;
}

export interface OverdueInvoiceBrief {
  id: string;
  invoice_number: string;
  party_name: string;
  due_date: string;
  days_overdue: number;
  outstanding_amount: string;
  payment_status: string;
}

export interface InvoiceSideSummary {
  currency: string;
  invoice_type: 'CUSTOMER_INVOICE' | 'SUPPLIER_INVOICE';
  invoice_count: number;
  open_invoice_count: number;
  total_billed: string;
  total_outstanding: string;
  overdue_amount: string;
  current_amount: string;
  status_counts: Record<string, number>;
  billed_by_status: Array<{ status: string; count: number; amount: string }>;
  ageing: AgeingBucket[];
  exposure: PartyExposure[];
  oldest_overdue: OverdueInvoiceBrief[];
}

export interface WorkingCapitalSummary {
  currency: string;
  receivables: string;
  payables: string;
  inventory_value_at_cost: string | null;
  inventory_valued_skus: number;
  inventory_total_skus: number;
  available_cash: string | null;
  current_loan_portion: string | null;
  current_assets: string | null;
  current_liabilities: string | null;
  net_working_capital: string | null;
  status: string;
  explanation: string;
  unavailable_metrics: Array<{ metric: string; reason: string }>;
}

export interface CashflowIndicator {
  code: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  explanation: string;
  supporting_values: Record<string, string | number>;
  date_range: { date_from: string | null; date_to: string | null; period: string };
  recommended_action: string;
}

export function getCashflowSummary(
  businessId: string,
  params: CashflowDateParams = {},
  signal?: AbortSignal,
): Promise<CashflowSummary> {
  return requestData<CashflowSummary>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.cashflowSummary(businessId),
    params,
    signal,
  });
}

export function getCashflowTrends(
  businessId: string,
  params: CashflowDateParams & { granularity?: 'monthly' } = {},
  signal?: AbortSignal,
): Promise<CashflowTrends> {
  return requestData<CashflowTrends>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.cashflowTrends(businessId),
    params,
    signal,
  });
}

export function getCashflowCategories(
  businessId: string,
  params: CashflowDateParams = {},
  signal?: AbortSignal,
): Promise<CashflowCategories> {
  return requestData<CashflowCategories>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.cashflowCategories(businessId),
    params,
    signal,
  });
}

export function getReceivablesSummary(
  businessId: string,
  signal?: AbortSignal,
): Promise<InvoiceSideSummary> {
  return requestData<InvoiceSideSummary>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.receivablesSummary(businessId),
    signal,
  });
}

export function getPayablesSummary(
  businessId: string,
  signal?: AbortSignal,
): Promise<InvoiceSideSummary> {
  return requestData<InvoiceSideSummary>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.payablesSummary(businessId),
    signal,
  });
}

export function getWorkingCapitalSummary(
  businessId: string,
  signal?: AbortSignal,
): Promise<WorkingCapitalSummary> {
  return requestData<WorkingCapitalSummary>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.workingCapitalSummary(businessId),
    signal,
  });
}

export function getCashflowIndicators(
  businessId: string,
  params: CashflowDateParams = {},
  signal?: AbortSignal,
): Promise<CashflowIndicator[]> {
  return requestData<CashflowIndicator[]>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.cashflowIndicators(businessId),
    params,
    signal,
  });
}
