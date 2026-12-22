import type {
  CashflowCategories,
  CashflowSummary,
  CashflowTrends,
  InvoiceSideSummary,
} from '../api/cashflow';
import {
  buildExpenseBreakdown,
  buildLedgerMetrics,
  buildMonthlyTransactionSeries,
} from '../features/dashboard/adapters';
import type { FinancialTransaction, Invoice } from '../types/api';

// Server responses for a small list of records, used to mock the dashboard totals.
export function ledgerResponses(transactions: FinancialTransaction[]) {
  const totals = buildLedgerMetrics(transactions);
  const months = buildMonthlyTransactionSeries(transactions);
  const summary: CashflowSummary = {
    currency: 'INR',
    period: 'all',
    date_from: null,
    date_to: null,
    transaction_count: transactions.length,
    total_inflows: String(totals.totalInflow),
    total_outflows: String(totals.totalOutflow),
    net_cash_movement: String(totals.netCashFlow),
    total_revenue: String(totals.totalRevenue),
    total_expenses: String(totals.totalExpenses),
    net_operating_profit: String(totals.netProfit),
    available_cash_balance: null,
    available_cash_reason: '',
    previous_period: null,
    period_changes: null,
    top_inflow_categories: [],
    top_outflow_categories: [],
  };
  const trends: CashflowTrends = {
    currency: 'INR',
    period: 'all',
    granularity: 'monthly',
    date_from: null,
    date_to: null,
    series: months.cashFlow.map((row, index) => ({
      period: row.period,
      inflow: String(row.inflow),
      outflow: String(row.outflow),
      net_cash_flow: String(row.netCashFlow),
      revenue: String(months.revenueVsExpenses[index].revenue),
      expenses: String(months.revenueVsExpenses[index].expenses),
      transaction_count: 1,
    })),
  };
  const expenses = buildExpenseBreakdown(transactions, 100).map((row) => ({
    category: row.category,
    amount: String(row.amount),
    count: row.count,
    share_percent: row.sharePercent,
  }));
  const categories: CashflowCategories = {
    currency: 'INR',
    period: 'all',
    inflows: [],
    outflows: expenses,
    expenses,
  };
  return { summary, trends, categories };
}

export function invoiceSide(
  type: InvoiceSideSummary['invoice_type'],
  invoices: Invoice[],
): InvoiceSideSummary {
  const rows = invoices.filter(
    (inv) => inv.invoice_type === type && inv.payment_status !== 'CANCELLED',
  );
  const open = rows.filter((inv) => inv.payment_status !== 'PAID');
  const outstanding = open.reduce((sum, inv) => sum + Number(inv.outstanding_amount), 0);
  return {
    currency: 'INR',
    invoice_type: type,
    invoice_count: rows.length,
    open_invoice_count: open.length,
    total_billed: '0.00',
    total_outstanding: String(outstanding),
    overdue_amount: '0.00',
    current_amount: '0.00',
    status_counts: { OVERDUE: rows.filter((inv) => inv.payment_status === 'OVERDUE').length },
    billed_by_status: [],
    ageing: [],
    exposure: [],
    oldest_overdue: [],
  };
}
