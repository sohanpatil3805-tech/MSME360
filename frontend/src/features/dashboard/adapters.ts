import type { AgeingBucketPoint } from '../../components/charts/ReceivablesAgeingChart';
import type { CashInflowOutflowPoint } from '../../components/charts/CashInflowOutflowChart';
import type { CustomerExposurePoint } from '../../components/charts/CustomerExposureChart';
import type { InvoiceStatusBucket } from '../../components/charts/InvoicePaymentStatusChart';
import type { RevenueExpensePoint } from '../../components/charts/RevenueVsExpensesChart';
import type { ReportingPeriod } from '../../components/ui/DateRangeSelector';
import type { Customer, FinancialTransaction, Invoice } from '../../types/api';
import { parseDecimalDisplay } from '../../utils/currency';

// Live totals come from the server (see useDashboardTotals), because a page of rows is not the
// full ledger. The functions here that add up rows are for demo mode, which has every record.

function getPeriodCutoffDate(period: ReportingPeriod, referenceDate: Date): string | null {
  if (period === 'all') return null;
  // same as the server: 30d means today and the 29 days before it
  const days = period === '30d' ? 29 : period === '90d' ? 89 : 179;
  const cutoff = new Date(referenceDate);
  cutoff.setDate(cutoff.getDate() - days);
  return cutoff.toISOString().slice(0, 10);
}

export function filterTransactionsByPeriod(
  transactions: FinancialTransaction[],
  period: ReportingPeriod,
  referenceDate = new Date(),
): FinancialTransaction[] {
  const included = transactions.filter((tx) => tx.reconciliation_status !== 'EXCLUDED');
  const cutoff = getPeriodCutoffDate(period, referenceDate);
  if (!cutoff) return included;
  const today = referenceDate.toISOString().slice(0, 10);
  return included.filter((tx) => tx.transaction_date >= cutoff && tx.transaction_date <= today);
}

export function buildLedgerMetrics(transactions: FinancialTransaction[]) {
  let totalInflow = 0;
  let totalOutflow = 0;
  let totalRevenue = 0;
  let totalExpenses = 0;

  for (const tx of transactions) {
    const amt = parseDecimalDisplay(tx.amount);
    if (tx.direction === 'CREDIT') {
      totalInflow += amt;
      if (tx.transaction_type !== 'LOAN_DISBURSEMENT' && tx.transaction_type !== 'OWNER_CONTRIBUTION' && tx.transaction_type !== 'BANK_TRANSFER') {
        totalRevenue += amt;
      }
    } else {
      totalOutflow += amt;
      if (tx.transaction_type !== 'OWNER_DRAW' && tx.transaction_type !== 'BANK_TRANSFER') {
        totalExpenses += amt;
      }
    }
  }

  return {
    totalRevenue,
    totalExpenses,
    netProfit: totalRevenue - totalExpenses,
    totalInflow,
    totalOutflow,
    netCashFlow: totalInflow - totalOutflow,
  };
}

export interface ExpenseBreakdownPoint {
  category: string;
  amount: number;
  count: number;
  sharePercent: number;
}

// keeps the largest categories and adds up the rest as "Other"
export function groupSmallCategories(
  sorted: ExpenseBreakdownPoint[],
  maxCategories = 7,
): ExpenseBreakdownPoint[] {
  if (sorted.length <= maxCategories) return sorted;

  const top = sorted.slice(0, maxCategories - 1);
  const rest = sorted.slice(maxCategories - 1);
  const total = sorted.reduce((sum, item) => sum + item.amount, 0);
  const otherAmount = rest.reduce((sum, item) => sum + item.amount, 0);

  return [
    ...top,
    {
      category: 'Other',
      amount: Number(otherAmount.toFixed(2)),
      count: rest.reduce((sum, item) => sum + item.count, 0),
      sharePercent: Number(((otherAmount / total) * 100).toFixed(1)),
    },
  ];
}

export function toExpenseBreakdown(
  rows: Array<{ category: string; amount: string; count: number; share_percent?: number }>,
): ExpenseBreakdownPoint[] {
  return groupSmallCategories(
    rows.map((row) => ({
      category: row.category,
      amount: parseDecimalDisplay(row.amount),
      count: row.count,
      sharePercent: row.share_percent ?? 0,
    })),
  );
}

export function buildExpenseBreakdown(
  transactions: FinancialTransaction[],
  maxCategories = 7,
): ExpenseBreakdownPoint[] {
  const map = new Map<string, { amount: number; count: number }>();

  for (const tx of transactions) {
    if (tx.direction !== 'DEBIT') continue;
    if (tx.transaction_type === 'OWNER_DRAW' || tx.transaction_type === 'BANK_TRANSFER') continue;
    const rawCategory = tx.category?.trim() || 'Uncategorized';
    const current = map.get(rawCategory) ?? { amount: 0, count: 0 };
    current.amount += parseDecimalDisplay(tx.amount);
    current.count += 1;
    map.set(rawCategory, current);
  }

  const totalExpenses = Array.from(map.values()).reduce((sum, item) => sum + item.amount, 0);
  if (totalExpenses <= 0) return [];

  const sorted = Array.from(map.entries())
    .map(([category, stats]) => ({
      category,
      amount: Number(stats.amount.toFixed(2)),
      count: stats.count,
      sharePercent: Number(((stats.amount / totalExpenses) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.amount - a.amount);

  return groupSmallCategories(sorted, maxCategories);
}

export function buildPayablesSummary(invoices: Invoice[]) {
  const openPayables = invoices.filter(
    (inv) =>
      inv.invoice_type === 'SUPPLIER_INVOICE' &&
      inv.payment_status !== 'PAID' &&
      inv.payment_status !== 'CANCELLED' &&
      parseDecimalDisplay(inv.outstanding_amount) > 0,
  );

  const outstandingTotal = openPayables.reduce(
    (sum, inv) => sum + parseDecimalDisplay(inv.outstanding_amount),
    0,
  );

  return {
    outstandingTotal: Number(outstandingTotal.toFixed(2)),
    openPayablesCount: openPayables.length,
  };
}

export function buildMonthlyTransactionSeries(
  transactions: FinancialTransaction[],
): {
  revenueVsExpenses: RevenueExpensePoint[];
  cashFlow: CashInflowOutflowPoint[];
} {
  const map = new Map<
    string,
    { revenue: number; expenses: number; inflow: number; outflow: number }
  >();

  for (const tx of transactions) {
    const monthKey = tx.transaction_date.slice(0, 7); // YYYY-MM
    const entry = map.get(monthKey) ?? { revenue: 0, expenses: 0, inflow: 0, outflow: 0 };
    const amt = parseDecimalDisplay(tx.amount);

    if (tx.direction === 'CREDIT') {
      entry.inflow += amt;
      if (
        tx.transaction_type !== 'LOAN_DISBURSEMENT' &&
        tx.transaction_type !== 'OWNER_CONTRIBUTION' &&
        tx.transaction_type !== 'BANK_TRANSFER'
      ) {
        entry.revenue += amt;
      }
    } else {
      entry.outflow += amt;
      if (tx.transaction_type !== 'OWNER_DRAW' && tx.transaction_type !== 'BANK_TRANSFER') {
        entry.expenses += amt;
      }
    }
    map.set(monthKey, entry);
  }

  const sortedMonths = Array.from(map.keys()).sort();
  return {
    revenueVsExpenses: sortedMonths.map((period) => ({
      period,
      revenue: Number(map.get(period)!.revenue.toFixed(2)),
      expenses: Number(map.get(period)!.expenses.toFixed(2)),
    })),
    cashFlow: sortedMonths.map((period) => {
      const row = map.get(period)!;
      return {
        period,
        inflow: Number(row.inflow.toFixed(2)),
        outflow: Number(row.outflow.toFixed(2)),
        netCashFlow: Number((row.inflow - row.outflow).toFixed(2)),
      };
    }),
  };
}

export function buildReceivablesSummary(
  invoices: Invoice[],
  customers: Customer[],
  assessmentDateIso = new Date().toISOString().slice(0, 10),
) {
  const customerMap = new Map(customers.map((c) => [c.id, c.name]));
  const openReceivables = invoices.filter(
    (inv) =>
      inv.invoice_type === 'CUSTOMER_INVOICE' &&
      inv.payment_status !== 'PAID' &&
      inv.payment_status !== 'CANCELLED' &&
      parseDecimalDisplay(inv.outstanding_amount) > 0,
  );

  const outstandingTotal = openReceivables.reduce(
    (sum, inv) => sum + parseDecimalDisplay(inv.outstanding_amount),
    0,
  );

  const buckets: Record<string, AgeingBucketPoint> = {
    not_due: { bucket: 'Not yet due', amount: 0, count: 0, tone: 'ok' },
    d1_30: { bucket: '1–30 days', amount: 0, count: 0, tone: 'brand' },
    d31_60: { bucket: '31–60 days', amount: 0, count: 0, tone: 'warn' },
    d61_90: { bucket: '61–90 days', amount: 0, count: 0, tone: 'warn' },
    d90_plus: { bucket: '90+ days', amount: 0, count: 0, tone: 'danger' },
  };

  const exposureMap = new Map<
    string,
    { customerId: string; customerName: string; outstandingReceivables: number; totalBilled: number }
  >();

  const assessmentMs = new Date(`${assessmentDateIso}T00:00:00Z`).getTime();

  for (const inv of invoices) {
    if (inv.invoice_type !== 'CUSTOMER_INVOICE' || inv.payment_status === 'CANCELLED') continue;
    const custId = inv.customer || 'unassigned';
    const custName = inv.customer ? customerMap.get(inv.customer) || 'Customer' : 'Unassigned';
    const current = exposureMap.get(custId) ?? {
      customerId: custId,
      customerName: custName,
      outstandingReceivables: 0,
      totalBilled: 0,
    };
    current.totalBilled += parseDecimalDisplay(inv.total_amount);
    current.outstandingReceivables += parseDecimalDisplay(inv.outstanding_amount);
    exposureMap.set(custId, current);
  }

  for (const inv of openReceivables) {
    const dueMs = new Date(`${inv.due_date}T00:00:00Z`).getTime();
    const diffDays = Math.floor((assessmentMs - dueMs) / 86_400_000);
    const outstanding = parseDecimalDisplay(inv.outstanding_amount);

    const key =
      diffDays <= 0
        ? 'not_due'
        : diffDays <= 30
          ? 'd1_30'
          : diffDays <= 60
            ? 'd31_60'
            : diffDays <= 90
              ? 'd61_90'
              : 'd90_plus';
    buckets[key].amount += outstanding;
    buckets[key].count += 1;
  }

  const ageingSeries: AgeingBucketPoint[] = Object.values(buckets).map((b) => ({
    ...b,
    amount: Number(b.amount.toFixed(2)),
  }));

  const exposureSeries: CustomerExposurePoint[] = Array.from(exposureMap.values())
    .filter((c) => c.outstandingReceivables > 0)
    .sort((a, b) => b.outstandingReceivables - a.outstandingReceivables)
    .slice(0, 8)
    .map((c) => ({
      ...c,
      outstandingReceivables: Number(c.outstandingReceivables.toFixed(2)),
      totalBilled: Number(c.totalBilled.toFixed(2)),
    }));

  return {
    outstandingTotal,
    openReceivablesCount: openReceivables.length,
    ageingSeries,
    exposureSeries,
  };
}

export function emptyInvoiceStatusBuckets() {
  return {
    PAID: { status: 'PAID', label: 'Paid', count: 0, amount: 0, color: '#15803d' },
    PARTIALLY_PAID: {
      status: 'PARTIALLY_PAID',
      label: 'Partially Paid',
      count: 0,
      amount: 0,
      color: '#b45309',
    },
    OVERDUE: { status: 'OVERDUE', label: 'Overdue', count: 0, amount: 0, color: '#b91c1c' },
    UNPAID_CURRENT: {
      status: 'UNPAID_CURRENT',
      label: 'Unpaid (Not Due)',
      count: 0,
      amount: 0,
      color: '#0f5f73',
    },
  };
}

export function buildInvoiceStatusDistribution(
  invoices: Invoice[],
  assessmentDateIso = new Date().toISOString().slice(0, 10),
): InvoiceStatusBucket[] {
  const buckets = emptyInvoiceStatusBuckets();

  for (const inv of invoices) {
    if (inv.payment_status === 'CANCELLED') continue;
    const total = parseDecimalDisplay(inv.total_amount);

    if (inv.payment_status === 'PAID') {
      buckets.PAID.count += 1;
      buckets.PAID.amount += total;
    } else if (inv.payment_status === 'PARTIALLY_PAID') {
      buckets.PARTIALLY_PAID.count += 1;
      buckets.PARTIALLY_PAID.amount += total;
    } else if (
      inv.payment_status === 'OVERDUE' ||
      (inv.payment_status === 'UNPAID' && inv.due_date < assessmentDateIso)
    ) {
      buckets.OVERDUE.count += 1;
      buckets.OVERDUE.amount += total;
    } else {
      buckets.UNPAID_CURRENT.count += 1;
      buckets.UNPAID_CURRENT.amount += total;
    }
  }

  return Object.values(buckets).map((b) => ({
    ...b,
    amount: Number(b.amount.toFixed(2)),
  }));
}
