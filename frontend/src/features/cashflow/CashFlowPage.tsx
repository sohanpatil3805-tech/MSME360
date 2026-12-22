import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowDownRight, ArrowUpRight, Scale, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  getCashflowCategories,
  getCashflowIndicators,
  getCashflowSummary,
  getCashflowTrends,
  getPayablesSummary,
  getReceivablesSummary,
  getWorkingCapitalSummary,
  type CashflowPeriod,
} from '../../api/cashflow';
import { CashInflowOutflowChart } from '../../components/charts/CashInflowOutflowChart';
import { ChartCard } from '../../components/charts/ChartCard';
import { ExpenseBreakdownChart } from '../../components/charts/ExpenseBreakdownChart';
import { ReceivablesAgeingChart } from '../../components/charts/ReceivablesAgeingChart';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { CurrencyDisplay } from '../../components/ui/CurrencyDisplay';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { INPUT_CLASSES } from '../../components/ui/FormField';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, toneForStatus } from '../../components/ui/StatusBadge';
import { SummaryStatStrip } from '../../components/ui/SummaryStatStrip';
import { toExpenseBreakdown } from '../dashboard/adapters';
import { useBusiness } from '../../hooks/useBusiness';
import { formatCurrencyFull, parseDecimalDisplay } from '../../utils/currency';
import { formatEnumLabel } from '../../utils/format';

const PERIOD_OPTIONS: Array<{ value: CashflowPeriod; label: string }> = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'current_month', label: 'Current month' },
  { value: 'previous_month', label: 'Previous month' },
  { value: 'all', label: 'All records' },
  { value: 'custom', label: 'Custom range' },
];

export function CashFlowPage() {
  const { t } = useTranslation();
  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const [period, setPeriod] = useState<CashflowPeriod>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const params = useMemo(
    () =>
      period === 'custom'
        ? { period, date_from: dateFrom || undefined, date_to: dateTo || undefined }
        : { period },
    [dateFrom, dateTo, period],
  );

  const summaryQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'cf-summary', params],
    queryFn: ({ signal }) => getCashflowSummary(selectedBusinessId!, params, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const trendsQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'cf-trends', params],
    queryFn: ({ signal }) => getCashflowTrends(selectedBusinessId!, params, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const categoriesQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'cf-categories', params],
    queryFn: ({ signal }) => getCashflowCategories(selectedBusinessId!, params, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const recQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'receivables-summary'],
    queryFn: ({ signal }) => getReceivablesSummary(selectedBusinessId!, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const payQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'payables-summary'],
    queryFn: ({ signal }) => getPayablesSummary(selectedBusinessId!, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const wcQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'working-capital'],
    queryFn: ({ signal }) => getWorkingCapitalSummary(selectedBusinessId!, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const indicatorsQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'cf-indicators', params],
    queryFn: ({ signal }) =>
      getCashflowIndicators(
        selectedBusinessId!,
        period === 'all' ? { period: '90d' } : params,
        signal,
      ),
    enabled: Boolean(selectedBusinessId),
  });

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<TrendingUp className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const currency = summaryQuery.data?.currency || selectedBusiness?.preferred_currency || 'INR';
  const cf = summaryQuery.data;

  const trendSeries = (trendsQuery.data?.series ?? []).map((p) => ({
    period: p.period,
    inflow: parseDecimalDisplay(p.inflow),
    outflow: parseDecimalDisplay(p.outflow),
    netCashFlow: parseDecimalDisplay(p.net_cash_flow),
  }));

  const expenseCategories = toExpenseBreakdown(categoriesQuery.data?.expenses ?? []);

  const recAgeing = (recQuery.data?.ageing ?? []).map((b) => ({
    bucket: b.bucket,
    amount: parseDecimalDisplay(b.amount),
    count: b.count,
    tone: b.tone,
  }));

  const payAgeing = (payQuery.data?.ageing ?? []).map((b) => ({
    bucket: b.bucket,
    amount: parseDecimalDisplay(b.amount),
    count: b.count,
    tone: b.tone,
  }));

  const primaryError = summaryQuery.error || trendsQuery.error || recQuery.error || payQuery.error;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cash-flow & Working-capital Intelligence"
        subtitle={`Server-side financial aggregations across all recorded transactions and invoices for ${selectedBusiness?.business_name || 'your business'}.`}
      />

      {/* Date Range Controls */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
        <select
          aria-label="Select cash-flow period"
          value={period}
          onChange={(e) => setPeriod(e.target.value as CashflowPeriod)}
          className={`${INPUT_CLASSES} sm:w-52`}
        >
          {PERIOD_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {period === 'custom' && (
          <>
            <input
              type="date"
              aria-label="Start date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={`${INPUT_CLASSES} sm:w-44`}
            />
            <input
              type="date"
              aria-label="End date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={`${INPUT_CLASSES} sm:w-44`}
            />
          </>
        )}

        {trendsQuery.data && (
          <StatusBadge tone="brand">
            Granularity: {formatEnumLabel(trendsQuery.data.granularity)}
          </StatusBadge>
        )}
      </div>

      {primaryError && (
        <ErrorState
          error={primaryError as Error}
          onRetry={() => {
            void summaryQuery.refetch();
            void trendsQuery.refetch();
          }}
        />
      )}

      {/* A. Cash-flow Overview */}
      <section aria-label="Cash-flow overview">
        {summaryQuery.isLoading ? (
          <div className="rounded-xl border border-border bg-surface p-5">
            <LoadingSkeleton lines={3} />
          </div>
        ) : (
          <SummaryStatStrip
            items={[
              {
                label: 'Total Cash Inflows',
                value: formatCurrencyFull(cf?.total_inflows ?? 0, currency),
                sublabel:
                  cf?.period_changes?.inflows_pct != null
                    ? `${cf.period_changes.inflows_pct > 0 ? '+' : ''}${cf.period_changes.inflows_pct}% vs prior period`
                    : `${cf?.transaction_count ?? 0} total transactions`,
                tone: 'positive',
              },
              {
                label: 'Total Cash Outflows',
                value: formatCurrencyFull(cf?.total_outflows ?? 0, currency),
                sublabel:
                  cf?.period_changes?.outflows_pct != null
                    ? `${cf.period_changes.outflows_pct > 0 ? '+' : ''}${cf.period_changes.outflows_pct}% vs prior period`
                    : undefined,
                tone: 'warn',
              },
              {
                label: 'Net Cash Movement',
                value: formatCurrencyFull(cf?.net_cash_movement ?? 0, currency),
                sublabel: 'Inflows − Outflows (not audited profit)',
                tone: parseDecimalDisplay(cf?.net_cash_movement) >= 0 ? 'brand' : 'danger',
              },
              {
                label: 'Available Cash Balance',
                value: 'Unavailable',
                sublabel: 'Opening bank balance not verified',
              },
            ]}
          />
        )}
      </section>

      {/* B. Cash-flow Trends & Outflow Categories */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          title="Cash Inflow vs Outflow Trend"
          subtitle="Complete server-side ledger aggregation"
          isLoading={trendsQuery.isLoading}
          error={trendsQuery.error as Error | null}
          onRetry={() => void trendsQuery.refetch()}
          isEmpty={trendSeries.length === 0}
          emptyTitle="No cash movements in selected period"
          emptyBody="Select another date range or record transactions to see cash-flow trends."
        >
          <CashInflowOutflowChart data={trendSeries} currency={currency} />
        </ChartCard>

        <ChartCard
          title="Operating Expense Categories"
          subtitle={`Total expenses ${formatCurrencyFull(cf?.total_expenses ?? 0, currency)}. Loan repayments are included, owner draws and bank transfers are not.`}
          isLoading={categoriesQuery.isLoading}
          error={categoriesQuery.error as Error | null}
          onRetry={() => void categoriesQuery.refetch()}
          isEmpty={expenseCategories.length === 0}
          emptyTitle="No expense records in selected period"
          emptyBody="Recorded expense transactions will appear here."
        >
          <ExpenseBreakdownChart data={expenseCategories} currency={currency} />
        </ChartCard>
      </section>

      {/* C & D. Receivables & Payables */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ArrowUpRight className="h-4 w-4 text-positive" />
              <h3 className="text-sm font-semibold text-ink">Receivables Ageing</h3>
            </div>
            <CurrencyDisplay
              amount={recQuery.data?.total_outstanding ?? 0}
              currency={currency}
              className="text-sm font-bold text-ink"
            />
          </CardHeader>
          <CardBody className="space-y-4">
            <div className="h-56">
              {recQuery.isLoading ? (
                <LoadingSkeleton lines={4} />
              ) : (recQuery.data?.open_invoice_count ?? 0) === 0 ? (
                <EmptyState
                  icon={<ArrowUpRight className="h-5 w-5" />}
                  title="No open receivables"
                  body="All customer invoices are settled or none exist."
                />
              ) : (
                <ReceivablesAgeingChart data={recAgeing} currency={currency} />
              )}
            </div>
            {(recQuery.data?.exposure ?? []).length > 0 && (
              <div className="divide-y divide-border rounded-lg border border-border text-xs">
                {recQuery.data!.exposure.slice(0, 5).map((row) => (
                  <div key={row.party_id} className="flex items-center justify-between px-3 py-2">
                    <span className="truncate font-medium text-ink">{row.party_name}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-ink-subtle">{row.exposure_percent}%</span>
                      <CurrencyDisplay amount={row.outstanding_amount} currency={currency} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ArrowDownRight className="h-4 w-4 text-warn" />
              <h3 className="text-sm font-semibold text-ink">Payables Ageing</h3>
            </div>
            <CurrencyDisplay
              amount={payQuery.data?.total_outstanding ?? 0}
              currency={currency}
              className="text-sm font-bold text-ink"
            />
          </CardHeader>
          <CardBody className="space-y-4">
            <div className="h-56">
              {payQuery.isLoading ? (
                <LoadingSkeleton lines={4} />
              ) : (payQuery.data?.open_invoice_count ?? 0) === 0 ? (
                <EmptyState
                  icon={<ArrowDownRight className="h-5 w-5" />}
                  title="No open payables"
                  body="All supplier invoices are settled or none exist."
                />
              ) : (
                <ReceivablesAgeingChart data={payAgeing} currency={currency} />
              )}
            </div>
            {(payQuery.data?.exposure ?? []).length > 0 && (
              <div className="divide-y divide-border rounded-lg border border-border text-xs">
                {payQuery.data!.exposure.slice(0, 5).map((row) => (
                  <div key={row.party_id} className="flex items-center justify-between px-3 py-2">
                    <span className="truncate font-medium text-ink">{row.party_name}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-ink-subtle">{row.exposure_percent}%</span>
                      <CurrencyDisplay amount={row.outstanding_amount} currency={currency} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </section>

      {/* E. Working Capital */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-brand" />
            <div>
              <h3 className="text-sm font-semibold text-ink">Working-Capital Overview</h3>
              <p className="text-xs text-ink-subtle">
                {wcQuery.data?.explanation || 'Supported balance-sheet components'}
              </p>
            </div>
          </div>
          <StatusBadge tone="warn">Partial Data</StatusBadge>
        </CardHeader>
        <CardBody className="space-y-4">
          {wcQuery.isLoading ? (
            <LoadingSkeleton lines={3} />
          ) : (
            <>
              <SummaryStatStrip
                items={[
                  {
                    label: 'Accounts Receivable',
                    value: formatCurrencyFull(wcQuery.data?.receivables ?? 0, currency),
                    tone: 'brand',
                  },
                  {
                    label: 'Accounts Payable',
                    value: formatCurrencyFull(wcQuery.data?.payables ?? 0, currency),
                    tone: 'warn',
                  },
                  {
                    label: 'Inventory Value (at Cost)',
                    value: wcQuery.data?.inventory_value_at_cost
                      ? formatCurrencyFull(wcQuery.data.inventory_value_at_cost, currency)
                      : 'Unavailable',
                    sublabel: wcQuery.data
                      ? `${wcQuery.data.inventory_valued_skus}/${wcQuery.data.inventory_total_skus} SKUs with unit cost`
                      : undefined,
                  },
                  {
                    label: 'Net Working Capital',
                    value: 'Unavailable',
                    sublabel: 'Requires verified cash & current loan portion',
                  },
                ]}
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(wcQuery.data?.unavailable_metrics ?? []).map((u) => (
                  <div
                    key={u.metric}
                    className="rounded-lg border border-dashed border-border bg-canvas/50 p-3 text-[11px]"
                  >
                    <p className="font-semibold text-ink">{formatEnumLabel(u.metric)}</p>
                    <p className="mt-0.5 text-ink-subtle">{u.reason}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardBody>
      </Card>

      {/* F. Rule-Based Risk Indicators */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-warn" />
            <div>
              <h3 className="text-sm font-semibold text-ink">Rule-Based Risk Indicators</h3>
              <p className="text-xs text-ink-subtle">
                Transparent deterministic checks (not AI predictions or credit scores).
              </p>
            </div>
          </div>
        </CardHeader>
        <CardBody className="space-y-3">
          {indicatorsQuery.isLoading ? (
            <LoadingSkeleton lines={3} />
          ) : (indicatorsQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={<AlertCircle className="h-5 w-5" />}
              title="No active risk indicators"
              body="No threshold-based cash-flow, overdue receivable, or concentration warnings triggered for this period."
            />
          ) : (
            (indicatorsQuery.data ?? []).map((ind) => (
              <div
                key={ind.code}
                className="flex flex-col gap-2 rounded-lg border border-border bg-canvas/60 p-3.5 text-xs sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="space-y-1">
                  <p className="font-semibold text-ink">{ind.title}</p>
                  <p className="text-ink-muted">{ind.explanation}</p>
                  <p className="text-[11px] text-ink-subtle">
                    <strong>Recommended action:</strong> {ind.recommended_action}
                  </p>
                </div>
                <StatusBadge tone={toneForStatus(ind.severity)}>{ind.severity}</StatusBadge>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}
