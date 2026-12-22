import { ROUTES } from '../../app/routes';

export const ROADMAP_LINKS = {
  COLLECT_OVERDUE_INVOICES: { to: ROUTES.INVOICES, label: 'Open invoices' },
  REDUCE_PAYABLES: { to: ROUTES.INVOICES, label: 'Open invoices' },
  REDUCE_EXPENSES: { to: ROUTES.TRANSACTIONS, label: 'Open transactions' },
  STABILISE_CASH_FLOW: { to: ROUTES.CASHFLOW, label: 'Open cash flow' },
  IMPROVE_REVENUE_CONSISTENCY: { to: ROUTES.ANALYTICS, label: 'Open analytics' },
  REVIEW_LOAN_REPAYMENTS: { to: ROUTES.LOANS, label: 'Open loans' },
  COMPLETE_RECORDS: { to: ROUTES.DATA_QUALITY, label: 'Open data quality' },
};
