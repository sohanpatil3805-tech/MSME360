import { useQuery } from '@tanstack/react-query';
import {
  getCashflowCategories,
  getCashflowSummary,
  getCashflowTrends,
  getPayablesSummary,
  getReceivablesSummary,
  type CashflowCategories,
  type CashflowSummary,
  type CashflowTrends,
  type InvoiceSideSummary,
} from '../../api/cashflow';
import type { CashInflowOutflowPoint } from '../../components/charts/CashInflowOutflowChart';
import type { CustomerExposurePoint } from '../../components/charts/CustomerExposureChart';
import type { InvoiceStatusBucket } from '../../components/charts/InvoicePaymentStatusChart';
import type { AgeingBucketPoint } from '../../components/charts/ReceivablesAgeingChart';
import type { RevenueExpensePoint } from '../../components/charts/RevenueVsExpensesChart';
import type { ReportingPeriod } from '../../components/ui/DateRangeSelector';
import { DEMO_CUSTOMERS, DEMO_INVOICES, DEMO_TRANSACTIONS } from '../../fixtures/demoData';
import { useAuth } from '../../hooks/useAuth';
import { parseDecimalDisplay } from '../../utils/currency';
import {
  buildExpenseBreakdown,
  buildInvoiceStatusDistribution,
  buildLedgerMetrics,
  buildMonthlyTransactionSeries,
  buildPayablesSummary,
  buildReceivablesSummary,
  emptyInvoiceStatusBuckets,
  filterTransactionsByPeriod,
  toExpenseBreakdown,
  type ExpenseBreakdownPoint,
} from './adapters';

export interface LedgerTotals {
  transactionCount: number;
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  totalInflow: number;
  totalOutflow: number;
  netCashFlow: number;
  revenueVsExpenses: RevenueExpensePoint[];
  cashFlow: CashInflowOutflowPoint[];
  expenseBreakdown: ExpenseBreakdownPoint[];
}

export interface InvoiceTotals {
  invoiceCount: number;
  receivables: number;
  openReceivablesCount: number;
  payables: number;
  openPayablesCount: number;
  overdueInvoiceCount: number;
  ageing: AgeingBucketPoint[];
  exposure: CustomerExposurePoint[];
  statusSeries: InvoiceStatusBucket[];
}

export const EMPTY_LEDGER_TOTALS: LedgerTotals = {
  transactionCount: 0,
  totalRevenue: 0,
  totalExpenses: 0,
  netProfit: 0,
  totalInflow: 0,
  totalOutflow: 0,
  netCashFlow: 0,
  revenueVsExpenses: [],
  cashFlow: [],
  expenseBreakdown: [],
};

export const EMPTY_INVOICE_TOTALS: InvoiceTotals = {
  invoiceCount: 0,
  receivables: 0,
  openReceivablesCount: 0,
  payables: 0,
  openPayablesCount: 0,
  overdueInvoiceCount: 0,
  ageing: [],
  exposure: [],
  statusSeries: [],
};

const MAX_CUSTOMERS_SHOWN = 8;

function toLedgerTotals(
  summary: CashflowSummary,
  trends: CashflowTrends,
  categories: CashflowCategories,
): LedgerTotals {
  return {
    transactionCount: summary.transaction_count,
    totalRevenue: parseDecimalDisplay(summary.total_revenue),
    totalExpenses: parseDecimalDisplay(summary.total_expenses),
    netProfit: parseDecimalDisplay(summary.net_operating_profit),
    totalInflow: parseDecimalDisplay(summary.total_inflows),
    totalOutflow: parseDecimalDisplay(summary.total_outflows),
    netCashFlow: parseDecimalDisplay(summary.net_cash_movement),
    revenueVsExpenses: trends.series.map((row) => ({
      period: row.period,
      revenue: parseDecimalDisplay(row.revenue),
      expenses: parseDecimalDisplay(row.expenses),
    })),
    cashFlow: trends.series.map((row) => ({
      period: row.period,
      inflow: parseDecimalDisplay(row.inflow),
      outflow: parseDecimalDisplay(row.outflow),
      netCashFlow: parseDecimalDisplay(row.net_cash_flow),
    })),
    expenseBreakdown: toExpenseBreakdown(categories.expenses),
  };
}

function toInvoiceTotals(
  receivables: InvoiceSideSummary,
  payables: InvoiceSideSummary,
): InvoiceTotals {
  const billed = [...receivables.billed_by_status, ...payables.billed_by_status];
  return {
    invoiceCount: receivables.invoice_count + payables.invoice_count,
    receivables: parseDecimalDisplay(receivables.total_outstanding),
    openReceivablesCount: receivables.open_invoice_count,
    payables: parseDecimalDisplay(payables.total_outstanding),
    openPayablesCount: payables.open_invoice_count,
    overdueInvoiceCount:
      (receivables.status_counts.OVERDUE ?? 0) + (payables.status_counts.OVERDUE ?? 0),
    ageing: receivables.ageing.map((row) => ({ ...row, amount: parseDecimalDisplay(row.amount) })),
    exposure: receivables.exposure.slice(0, MAX_CUSTOMERS_SHOWN).map((row) => ({
      customerId: row.party_id,
      customerName: row.party_name,
      outstandingReceivables: parseDecimalDisplay(row.outstanding_amount),
      totalBilled: parseDecimalDisplay(row.total_billed),
    })),
    statusSeries: Object.values(emptyInvoiceStatusBuckets()).map((bucket) => {
      const rows = billed.filter((row) => row.status === bucket.status);
      return {
        ...bucket,
        count: rows.reduce((sum, row) => sum + row.count, 0),
        amount: rows.reduce((sum, row) => sum + parseDecimalDisplay(row.amount), 0),
      };
    }),
  };
}

function demoLedgerTotals(businessId: string, period: ReportingPeriod): LedgerTotals {
  const rows = filterTransactionsByPeriod(
    DEMO_TRANSACTIONS.filter((tx) => tx.business === businessId),
    period,
  );
  return {
    transactionCount: rows.length,
    ...buildLedgerMetrics(rows),
    ...buildMonthlyTransactionSeries(rows),
    expenseBreakdown: buildExpenseBreakdown(rows),
  };
}

function demoInvoiceTotals(businessId: string): InvoiceTotals {
  const rows = DEMO_INVOICES.filter(
    (inv) => inv.business === businessId && inv.payment_status !== 'CANCELLED',
  );
  const receivables = buildReceivablesSummary(rows, DEMO_CUSTOMERS);
  const payables = buildPayablesSummary(rows);
  return {
    invoiceCount: rows.length,
    receivables: receivables.outstandingTotal,
    openReceivablesCount: receivables.openReceivablesCount,
    payables: payables.outstandingTotal,
    openPayablesCount: payables.openPayablesCount,
    overdueInvoiceCount: rows.filter((inv) => inv.payment_status === 'OVERDUE').length,
    ageing: receivables.ageingSeries,
    exposure: receivables.exposureSeries,
    statusSeries: buildInvoiceStatusDistribution(rows),
  };
}

// The keys start like the list queries, so saving a transaction or invoice refreshes these too.
export function useLedgerTotals(businessId: string | null, period: ReportingPeriod) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: [
      'business',
      businessId,
      'transactions',
      'totals',
      period,
      isDemoMode ? 'demo' : 'live',
    ],
    queryFn: async ({ signal }) => {
      if (isDemoMode) return demoLedgerTotals(businessId!, period);
      const [summary, trends, categories] = await Promise.all([
        getCashflowSummary(businessId!, { period }, signal),
        getCashflowTrends(businessId!, { period, granularity: 'monthly' }, signal),
        getCashflowCategories(businessId!, { period }, signal),
      ]);
      return toLedgerTotals(summary, trends, categories);
    },
    enabled: Boolean(businessId),
  });
}

export function useInvoiceTotals(businessId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'invoices', 'totals', isDemoMode ? 'demo' : 'live'],
    queryFn: async ({ signal }) => {
      if (isDemoMode) return demoInvoiceTotals(businessId!);
      const [receivables, payables] = await Promise.all([
        getReceivablesSummary(businessId!, signal),
        getPayablesSummary(businessId!, signal),
      ]);
      return toInvoiceTotals(receivables, payables);
    },
    enabled: Boolean(businessId),
  });
}
