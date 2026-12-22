import type { Business } from '../types/api';

/**
 * Authoritative list of backend API endpoints NOT yet implemented.
 * Do not fabricate responses for these endpoints on the frontend;
 * document them here and show honest empty/pending states in the UI.
 */
export const MISSING_DASHBOARD_ENDPOINTS = [
  {
    key: 'cashBalanceTrend',
    proposedPath: '/api/v1/businesses/{businessId}/analytics/cash-flow/forecasts/',
    purpose: 'Verified opening cash balance, historical cash balance trend, and forward cash-flow forecasts.',
    targetPhase: 'Analytics / Forecasting',
  },
] as const;

export interface BusinessProfileCompletion {
  percent: number;
  completedCount: number;
  totalCount: number;
  missingFields: string[];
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
