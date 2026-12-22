import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';

export type AnalyticsPeriod = '30d' | '90d' | '6m' | '12m' | 'current_fy' | 'previous_fy' | 'custom';
export type ForecastHorizon = '30d' | '60d' | '90d' | '6m';
export type ForecastConfidence = 'INSUFFICIENT_DATA' | 'LOW' | 'MODERATE' | 'HIGHER';

export interface MonthlySeriesPoint {
  period: string;
  inflow: string;
  outflow: string;
  net_cash_flow: string;
  revenue: string;
  expenses: string;
  transaction_count: number;
  mom_growth_percent?: number | null;
}

export interface AnalyticsOverview {
  currency: string;
  period: string;
  date_from: string | null;
  date_to: string | null;
  total_revenue: string;
  total_expenses: string;
  gross_profit: string | null;
  gross_profit_reason: string;
  net_profit: string;
  profit_margin_percent: number | null;
  net_cash_movement: string;
  revenue_growth_percent: number | null;
  expense_growth_percent: number | null;
  avg_monthly_revenue: string;
  avg_monthly_expenses: string;
  average_months: number;
  best_period: MonthlySeriesPoint | null;
  weakest_period: MonthlySeriesPoint | null;
  months_with_data: number;
  transaction_count: number;
  granularity: 'daily' | 'weekly' | 'monthly';
  monthly_series: MonthlySeriesPoint[];
}

export interface ExpenseAnalytics {
  currency: string;
  categories: Array<{ category: string; amount: string; count: number; share_percent: number }>;
  top_3_concentration_percent: number;
  change_insights: string[];
}

export interface CustomerAnalytics {
  currency: string;
  total_linked_customer_receipts: string;
  top_customers_by_receipts: Array<{
    customer_id: string;
    customer_name: string;
    total_received: string;
    transaction_count: number;
    share_percent: number;
  }>;
  outstanding_receivables: string;
  overdue_receivables: string;
}

export interface SupplierAnalytics {
  currency: string;
  total_linked_supplier_payments: string;
  top_suppliers_by_payments: Array<{
    supplier_id: string;
    supplier_name: string;
    total_paid: string;
    transaction_count: number;
    share_percent: number;
  }>;
  outstanding_payables: string;
  overdue_payables: string;
}

export interface RevenueForecast {
  currency: string;
  horizon: string;
  status: 'READY' | 'INSUFFICIENT_DATA';
  message: string;
  method: string | null;
  confidence: ForecastConfidence;
  confidence_reason: string;
  assumptions: string[];
  historical: Array<{ period: string; revenue: string }>;
  forecast: Array<{
    period: string;
    predicted_revenue: string;
    lower_bound: string;
    upper_bound: string;
  }>;
}

export interface CashflowForecast {
  currency: string;
  horizon: string;
  status: 'READY' | 'INSUFFICIENT_DATA';
  message: string;
  method: string | null;
  confidence: ForecastConfidence;
  confidence_reason: string;
  opening_cash_note: string;
  assumptions: string[];
  historical: MonthlySeriesPoint[];
  forecast: Array<{
    period: string;
    projected_inflow: string;
    projected_outflow: string;
    projected_net_cash_movement: string;
  }>;
}

export interface ForecastAccuracy {
  status: 'EVALUATED' | 'INSUFFICIENT_DATA';
  currency?: string;
  message?: string;
  evaluated_months: number;
  mae: string | null;
  limitations?: string;
}

export function getAnalyticsOverview(
  businessId: string,
  params: { period?: AnalyticsPeriod; date_from?: string; date_to?: string } = {},
  signal?: AbortSignal,
): Promise<AnalyticsOverview> {
  return requestData<AnalyticsOverview>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.analyticsOverview(businessId),
    params,
    signal,
  });
}

export function getExpenseAnalytics(
  businessId: string,
  params: { period?: AnalyticsPeriod; date_from?: string; date_to?: string } = {},
  signal?: AbortSignal,
): Promise<ExpenseAnalytics> {
  return requestData<ExpenseAnalytics>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.analyticsExpenses(businessId),
    params,
    signal,
  });
}

export function getCustomerAnalytics(
  businessId: string,
  signal?: AbortSignal,
): Promise<CustomerAnalytics> {
  return requestData<CustomerAnalytics>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.analyticsCustomers(businessId),
    signal,
  });
}

export function getSupplierAnalytics(
  businessId: string,
  signal?: AbortSignal,
): Promise<SupplierAnalytics> {
  return requestData<SupplierAnalytics>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.analyticsSuppliers(businessId),
    signal,
  });
}

export function getRevenueForecast(
  businessId: string,
  horizon: ForecastHorizon = '90d',
  signal?: AbortSignal,
): Promise<RevenueForecast> {
  return requestData<RevenueForecast>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.forecastRevenue(businessId),
    params: { horizon },
    signal,
  });
}

export function getCashflowForecast(
  businessId: string,
  horizon: ForecastHorizon = '90d',
  signal?: AbortSignal,
): Promise<CashflowForecast> {
  return requestData<CashflowForecast>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.forecastCashflow(businessId),
    params: { horizon },
    signal,
  });
}

export function getForecastAccuracy(
  businessId: string,
  signal?: AbortSignal,
): Promise<ForecastAccuracy> {
  return requestData<ForecastAccuracy>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.forecastAccuracy(businessId),
    signal,
  });
}
