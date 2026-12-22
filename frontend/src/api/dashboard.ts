import type { Business, Customer, FinancialTransaction, InventoryItem, Invoice, NotificationItem } from '../types/api';
import { listCustomers, listInvoices } from './invoices';
import { listInventoryItems, listTransactions } from './financialData';
import { listNotifications } from './notifications';

/**
 * Authoritative list of backend API endpoints NOT yet implemented.
 * Do not fabricate responses for these endpoints on the frontend;
 * document them here and show honest empty/pending states in the UI.
 */
export const MISSING_DASHBOARD_ENDPOINTS = [
  {
    key: 'dashboardSummary',
    proposedPath: '/api/v1/businesses/{businessId}/dashboard/summary/',
    purpose:
      'Server-side financial aggregates (total revenue, expenses, net profit, period comparisons, receivables, payables, available cash).',
    targetPhase: 'Phase 12+ / Analytics',
  },
  {
    key: 'cashBalanceTrend',
    proposedPath: '/api/v1/businesses/{businessId}/analytics/cash-flow/forecasts/',
    purpose: 'Verified opening cash balance, historical cash balance trend, and forward cash-flow forecasts.',
    targetPhase: 'Analytics / Forecasting',
  },
  {
    key: 'healthAssessment',
    proposedPath: '/api/v1/businesses/{businessId}/health-assessments/latest/',
    purpose: 'Financial health score and dimension-level breakdown (liquidity, solvency, efficiency, margin).',
    targetPhase: 'Financial Health Engine',
  },
  {
    key: 'creditPassport',
    proposedPath: '/api/v1/businesses/{businessId}/credit-passport/',
    purpose: 'Explainable weighted credit readiness score and lender-ready passport summary.',
    targetPhase: 'Credit Passport Engine',
  },
] as const;

export interface DashboardSnapshot {
  transactions: FinancialTransaction[];
  invoices: Invoice[];
  customers: Customer[];
  inventoryItems: InventoryItem[];
  notifications: NotificationItem[];
}

export interface BusinessProfileCompletion {
  percent: number;
  completedCount: number;
  totalCount: number;
  missingFields: string[];
}

/**
 * Fetches all currently available business-scoped records needed by the dashboard
 * through the centralized API client (reusing JWT refresh, error normalization, and AbortSignal).
 */
export async function fetchDashboardSnapshot(
  businessId: string,
  signal?: AbortSignal,
): Promise<DashboardSnapshot> {
  const [txRes, invRes, customers, inventoryRes, notifRes] = await Promise.all([
    listTransactions(businessId, { page: 1, page_size: 100 }, signal),
    listInvoices(businessId, { page: 1, page_size: 100 }, signal),
    listCustomers(businessId, signal),
    listInventoryItems(businessId, { page: 1 }, signal),
    listNotifications({ page: 1 }, signal),
  ]);

  return {
    transactions: txRes.items,
    invoices: invRes.items,
    customers,
    inventoryItems: inventoryRes.items,
    notifications: notifRes.items,
  };
}

/**
 * Reliably calculates business profile completion percentage using only
 * authoritative fields returned by GET /api/v1/businesses/{id}/.
 */
export function calculateBusinessProfileCompletion(
  business: Business,
): BusinessProfileCompletion {
  const checks: Array<{ label: string; filled: boolean }> = [
    { label: 'Business name', filled: Boolean(business.business_name?.trim()) },
    { label: 'Business type', filled: Boolean(business.business_type) },
    { label: 'Industry', filled: Boolean(business.industry && business.industry !== 'OTHER') },
    {
      label: 'Registration type',
      filled: Boolean(business.registration_type),
    },
    { label: 'GSTIN or PAN', filled: Boolean(business.gstin?.trim() || business.has_pan) },
    { label: 'Address', filled: Boolean(business.address?.trim()) },
    { label: 'City', filled: Boolean(business.city?.trim()) },
    { label: 'State', filled: Boolean(business.state?.trim()) },
    { label: 'Pincode', filled: Boolean(business.pincode?.trim()) },
    { label: 'Establishment date', filled: Boolean(business.establishment_date) },
    {
      label: 'Annual turnover range',
      filled: Boolean(
        business.annual_turnover_range && business.annual_turnover_range !== 'UNDISCLOSED',
      ),
    },
    {
      label: 'Employee count range',
      filled: Boolean(
        business.employee_count_range && business.employee_count_range !== 'UNDISCLOSED',
      ),
    },
  ];

  const completedCount = checks.filter((c) => c.filled).length;
  const totalCount = checks.length;
  const missingFields = checks.filter((c) => !c.filled).map((c) => c.label);

  return {
    percent: Math.round((completedCount / totalCount) * 100),
    completedCount,
    totalCount,
    missingFields,
  };
}
