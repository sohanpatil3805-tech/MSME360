function segment(value: string): string {
  return encodeURIComponent(value);
}

/**
 * Centralized route definitions matching backend /api/v1/ endpoints in API_DESIGN.md.
 */
export const API_ENDPOINTS = {
  health: '/health/',
  auth: {
    register: '/auth/register/',
    login: '/auth/login/',
    tokenRefresh: '/auth/token/refresh/',
    logout: '/auth/logout/',
    me: '/auth/me/',
  },
  businesses: {
    list: '/businesses/',
    detail: (businessId: string) => `/businesses/${segment(businessId)}/`,
    members: (businessId: string) => `/businesses/${segment(businessId)}/members/`,
    transactions: (businessId: string) => `/businesses/${segment(businessId)}/transactions/`,
    transactionDetail: (businessId: string, txId: string) =>
      `/businesses/${segment(businessId)}/transactions/${segment(txId)}/`,
    dataSources: (businessId: string) => `/businesses/${segment(businessId)}/data-sources/`,
    imports: (businessId: string) => `/businesses/${segment(businessId)}/imports/`,
    importUpload: (businessId: string) => `/businesses/${segment(businessId)}/imports/upload/`,
    importDetail: (businessId: string, importId: string) =>
      `/businesses/${segment(businessId)}/imports/${segment(importId)}/`,
    importMapping: (businessId: string, importId: string) =>
      `/businesses/${segment(businessId)}/imports/${segment(importId)}/mapping/`,
    importValidate: (businessId: string, importId: string) =>
      `/businesses/${segment(businessId)}/imports/${segment(importId)}/validate/`,
    importPreview: (businessId: string, importId: string) =>
      `/businesses/${segment(businessId)}/imports/${segment(importId)}/preview/`,
    importConfirm: (businessId: string, importId: string) =>
      `/businesses/${segment(businessId)}/imports/${segment(importId)}/confirm/`,
    qualitySummary: (businessId: string) =>
      `/businesses/${segment(businessId)}/quality/summary/`,
    qualityAnalyse: (businessId: string) =>
      `/businesses/${segment(businessId)}/quality/analyse/`,
    qualityFindings: (businessId: string) =>
      `/businesses/${segment(businessId)}/quality/findings/`,
    qualityFindingDetail: (businessId: string, findingId: string) =>
      `/businesses/${segment(businessId)}/quality/findings/${segment(findingId)}/`,
    reconciliationSummary: (businessId: string) =>
      `/businesses/${segment(businessId)}/reconciliation/summary/`,
    reconciliationFindings: (businessId: string) =>
      `/businesses/${segment(businessId)}/reconciliation/findings/`,
    reconciliationRun: (businessId: string) =>
      `/businesses/${segment(businessId)}/reconciliation/run/`,
    cashflowSummary: (businessId: string) =>
      `/businesses/${segment(businessId)}/cashflow/summary/`,
    cashflowTrends: (businessId: string) =>
      `/businesses/${segment(businessId)}/cashflow/trends/`,
    cashflowCategories: (businessId: string) =>
      `/businesses/${segment(businessId)}/cashflow/categories/`,
    cashflowIndicators: (businessId: string) =>
      `/businesses/${segment(businessId)}/cashflow/indicators/`,
    workingCapitalSummary: (businessId: string) =>
      `/businesses/${segment(businessId)}/working-capital/summary/`,
    receivablesSummary: (businessId: string) =>
      `/businesses/${segment(businessId)}/receivables/summary/`,
    receivablesAgeing: (businessId: string) =>
      `/businesses/${segment(businessId)}/receivables/ageing/`,
    payablesSummary: (businessId: string) =>
      `/businesses/${segment(businessId)}/payables/summary/`,
    payablesAgeing: (businessId: string) =>
      `/businesses/${segment(businessId)}/payables/ageing/`,
    analyticsOverview: (businessId: string) =>
      `/businesses/${segment(businessId)}/analytics/overview/`,
    analyticsRevenue: (businessId: string) =>
      `/businesses/${segment(businessId)}/analytics/revenue/`,
    analyticsExpenses: (businessId: string) =>
      `/businesses/${segment(businessId)}/analytics/expenses/`,
    analyticsCustomers: (businessId: string) =>
      `/businesses/${segment(businessId)}/analytics/customers/`,
    analyticsSuppliers: (businessId: string) =>
      `/businesses/${segment(businessId)}/analytics/suppliers/`,
    forecastRevenue: (businessId: string) =>
      `/businesses/${segment(businessId)}/analytics/forecast/revenue/`,
    forecastCashflow: (businessId: string) =>
      `/businesses/${segment(businessId)}/analytics/forecast/cashflow/`,
    forecastAccuracy: (businessId: string) =>
      `/businesses/${segment(businessId)}/analytics/forecast/accuracy/`,
    financialHealth: (businessId: string) =>
      `/businesses/${segment(businessId)}/analytics/financial-health/`,
    creditPassport: (businessId: string) =>
      `/businesses/${segment(businessId)}/credit-passport/`,
    cashflowRescue: (businessId: string) =>
      `/businesses/${segment(businessId)}/cashflow-rescue/`,
    stressRadar: (businessId: string) => `/businesses/${segment(businessId)}/stress-radar/`,
    digitalTwinBaseline: (businessId: string) =>
      `/businesses/${segment(businessId)}/digital-twin/baseline/`,
    digitalTwinSimulate: (businessId: string) =>
      `/businesses/${segment(businessId)}/digital-twin/simulate/`,
    growthAdvisor: (businessId: string) =>
      `/businesses/${segment(businessId)}/growth-advisor/`,
    inventory: (businessId: string) => `/businesses/${segment(businessId)}/inventory/`,
    inventoryDetail: (businessId: string, itemId: string) =>
      `/businesses/${segment(businessId)}/inventory/${segment(itemId)}/`,
    inventoryMovements: (businessId: string, itemId: string) =>
      `/businesses/${segment(businessId)}/inventory/${segment(itemId)}/movements/`,
    loans: (businessId: string) => `/businesses/${segment(businessId)}/loans/`,
    loanDetail: (businessId: string, loanId: string) =>
      `/businesses/${segment(businessId)}/loans/${segment(loanId)}/`,
    invoices: (businessId: string) => `/businesses/${segment(businessId)}/invoices/`,
    invoiceDetail: (businessId: string, invoiceId: string) =>
      `/businesses/${segment(businessId)}/invoices/${segment(invoiceId)}/`,
    invoicePayments: (businessId: string, invoiceId: string) =>
      `/businesses/${segment(businessId)}/invoices/${segment(invoiceId)}/payments/`,
    customers: (businessId: string) => `/businesses/${segment(businessId)}/customers/`,
    customerDetail: (businessId: string, customerId: string) =>
      `/businesses/${segment(businessId)}/customers/${segment(customerId)}/`,
    suppliers: (businessId: string) => `/businesses/${segment(businessId)}/suppliers/`,
    supplierDetail: (businessId: string, supplierId: string) =>
      `/businesses/${segment(businessId)}/suppliers/${segment(supplierId)}/`,
  },
  notifications: {
    list: '/notifications/',
    markRead: (notificationId: string) => `/notifications/${segment(notificationId)}/read/`,
    preferences: '/notifications/preferences/',
  },
} as const;

export const NON_REFRESHABLE_ENDPOINTS = new Set<string>([
  API_ENDPOINTS.auth.login,
  API_ENDPOINTS.auth.register,
  API_ENDPOINTS.auth.tokenRefresh,
  API_ENDPOINTS.auth.logout,
  API_ENDPOINTS.health,
]);
