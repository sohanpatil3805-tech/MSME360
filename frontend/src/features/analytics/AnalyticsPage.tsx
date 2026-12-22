import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, TrendingUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  getAnalyticsOverview,
  getCashflowForecast,
  getCustomerAnalytics,
  getExpenseAnalytics,
  getForecastAccuracy,
  getRevenueForecast,
  getSupplierAnalytics,
  type AnalyticsPeriod,
  type ForecastConfidence,
  type ForecastHorizon,
} from '../../api/analytics';
import { ChartCard } from '../../components/charts/ChartCard';
import { ExpenseBreakdownChart } from '../../components/charts/ExpenseBreakdownChart';
import { RevenueVsExpensesChart } from '../../components/charts/RevenueVsExpensesChart';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { CurrencyDisplay } from '../../components/ui/CurrencyDisplay';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { INPUT_CLASSES } from '../../components/ui/FormField';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, type StatusTone } from '../../components/ui/StatusBadge';
import { SummaryStatStrip } from '../../components/ui/SummaryStatStrip';
import { useBusiness } from '../../hooks/useBusiness';
import { formatCurrencyFull, parseDecimalDisplay } from '../../utils/currency';
import { formatEnumLabel } from '../../utils/format';

function confidenceTone(conf: ForecastConfidence): StatusTone {
  if (conf === 'HIGHER') return 'positive';
  if (conf === 'MODERATE') return 'brand';
  if (conf === 'LOW') return 'warn';
  return 'neutral';
}

export function AnalyticsPage() {
  const { t } = useTranslation();
  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const [period, setPeriod] = useState<AnalyticsPeriod>('12m');
  const [horizon, setHorizon] = useState<ForecastHorizon>('90d');

  const params = useMemo(() => ({ period }), [period]);

  const ovQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'analytics-overview', params],
    queryFn: ({ signal }) => getAnalyticsOverview(selectedBusinessId!, params, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const expQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'analytics-expenses', params],
    queryFn: ({ signal }) => getExpenseAnalytics(selectedBusinessId!, params, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const custQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'analytics-customers'],
    queryFn: ({ signal }) => getCustomerAnalytics(selectedBusinessId!, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const suppQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'analytics-suppliers'],
    queryFn: ({ signal }) => getSupplierAnalytics(selectedBusinessId!, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const revForecastQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'forecast-revenue', horizon],
    queryFn: ({ signal }) => getRevenueForecast(selectedBusinessId!, horizon, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const cfForecastQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'forecast-cashflow', horizon],
    queryFn: ({ signal }) => getCashflowForecast(selectedBusinessId!, horizon, signal),
    enabled: Boolean(selectedBusinessId),
  });
  const accQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'forecast-accuracy'],
    queryFn: ({ signal }) => getForecastAccuracy(selectedBusinessId!, signal),
    enabled: Boolean(selectedBusinessId),
  });

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<BarChart3 className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const ov = ovQuery.data;
  const currency = ov?.currency || selectedBusiness?.preferred_currency || 'INR';

  const revVsExpSeries = (ov?.monthly_series ?? []).map((p) => ({
    period: p.period,
    revenue: parseDecimalDisplay(p.revenue),
    expenses: parseDecimalDisplay(p.expenses),
  }));

  const expCats = (expQuery.data?.categories ?? []).slice(0, 7).map((c) => ({
    category: c.category,
    amount: parseDecimalDisplay(c.amount),
    count: c.count,
    sharePercent: c.share_percent,
  }));

  const rf = revForecastQuery.data;
  const cf = cfForecastQuery.data;
  const acc = accQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Analytics & Forecasting"
        subtitle={`Historical performance, category trends, and transparent statistical projections for ${selectedBusiness?.business_name || 'your business'}.`}
      />

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
        <select
          aria-label="Analytics period"
          value={period}
          onChange={(e) => setPeriod(e.target.value as AnalyticsPeriod)}
          className={`${INPUT_CLASSES} sm:w-52`}
        >
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="6m">Last 6 months</option>
          <option value="12m">Last 12 months</option>
          <option value="current_fy">Current financial year</option>
          <option value="previous_fy">Previous financial year</option>
        </select>

        <select
          aria-label="Forecast horizon"
          value={horizon}
          onChange={(e) => setHorizon(e.target.value as ForecastHorizon)}
          className={`${INPUT_CLASSES} sm:w-44`}
        >
          <option value="30d">Forecast: 30 days</option>
          <option value="60d">Forecast: 60 days</option>
          <option value="90d">Forecast: 90 days</option>
          <option value="6m">Forecast: 6 months</option>
        </select>
      </div>

      {ovQuery.error && <ErrorState error={ovQuery.error as Error} />}

      {/* A. Overview */}
      {ovQuery.isLoading ? (
        <div className="rounded-xl border border-border bg-surface p-5">
          <LoadingSkeleton lines={3} />
        </div>
      ) : (
        <SummaryStatStrip
          items={[
            {
              label: 'Total Revenue',
              value: formatCurrencyFull(ov?.total_revenue ?? 0, currency),
              sublabel:
                ov?.revenue_growth_percent != null
                  ? `${ov.revenue_growth_percent > 0 ? '+' : ''}${ov.revenue_growth_percent}% vs prior period`
                  : `Avg/mo: ${formatCurrencyFull(ov?.avg_monthly_revenue ?? 0, currency)}`,
              tone: 'positive',
            },
            {
              label: 'Total Expenses',
              value: formatCurrencyFull(ov?.total_expenses ?? 0, currency),
              sublabel:
                ov?.expense_growth_percent != null
                  ? `${ov.expense_growth_percent > 0 ? '+' : ''}${ov.expense_growth_percent}% vs prior period`
                  : `Avg/mo: ${formatCurrencyFull(ov?.avg_monthly_expenses ?? 0, currency)}`,
              tone: 'warn',
            },
            {
              label: 'Net Operating Profit',
              value: formatCurrencyFull(ov?.net_profit ?? 0, currency),
              sublabel:
                ov?.profit_margin_percent != null
                  ? `Margin: ${ov.profit_margin_percent}% (Gross profit/COGS unavailable)`
                  : 'Gross profit unavailable (no COGS)',
              tone: parseDecimalDisplay(ov?.net_profit) >= 0 ? 'brand' : 'danger',
            },
            {
              label: 'Net Cash Movement',
              value: formatCurrencyFull(ov?.net_cash_movement ?? 0, currency),
              sublabel: `${ov?.transaction_count ?? 0} transactions analysed`,
            },
          ]}
        />
      )}

      {/* B & C. Revenue vs Expenses + Expense Breakdown */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          title="Revenue vs Expenses Trend"
          subtitle="Monthly actuals from recorded operating transactions"
          isLoading={ovQuery.isLoading}
          error={ovQuery.error as Error | null}
          onRetry={() => void ovQuery.refetch()}
          isEmpty={revVsExpSeries.length === 0}
          emptyTitle="No historical data in selected period"
          emptyBody="Record transactions to analyze monthly revenue and expense trends."
        >
          <RevenueVsExpensesChart data={revVsExpSeries} currency={currency} />
        </ChartCard>

        <ChartCard
          title="Expense Breakdown by Category"
          subtitle={
            expQuery.data
              ? `Top 3 categories: ${expQuery.data.top_3_concentration_percent}% of spending`
              : 'Category-level operating debits'
          }
          isLoading={expQuery.isLoading}
          error={expQuery.error as Error | null}
          onRetry={() => void expQuery.refetch()}
          isEmpty={expCats.length === 0}
          emptyTitle="No expense records in selected period"
          emptyBody="Recorded expense transactions will appear here."
        >
          <ExpenseBreakdownChart data={expCats} currency={currency} />
        </ChartCard>
      </section>

      {/* D. Customer & Supplier Concentration */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-ink">Top Customers (Linked Receipts)</h3>
            <CurrencyDisplay
              amount={custQuery.data?.total_linked_customer_receipts ?? 0}
              currency={currency}
              className="text-xs font-semibold text-positive"
            />
          </CardHeader>
          <CardBody>
            {(custQuery.data?.top_customers_by_receipts ?? []).length === 0 ? (
              <p className="py-4 text-center text-xs text-ink-subtle">
                No customer-linked receipts recorded.
              </p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {custQuery.data!.top_customers_by_receipts.slice(0, 5).map((c) => (
                  <div key={c.customer_id} className="flex items-center justify-between py-2">
                    <span className="truncate font-medium text-ink">{c.customer_name}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-ink-subtle">{c.share_percent}%</span>
                      <CurrencyDisplay amount={c.total_received} currency={currency} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-sm font-semibold text-ink">Top Suppliers (Linked Payments)</h3>
            <CurrencyDisplay
              amount={suppQuery.data?.total_linked_supplier_payments ?? 0}
              currency={currency}
              className="text-xs font-semibold text-warn"
            />
          </CardHeader>
          <CardBody>
            {(suppQuery.data?.top_suppliers_by_payments ?? []).length === 0 ? (
              <p className="py-4 text-center text-xs text-ink-subtle">
                No supplier-linked payments recorded.
              </p>
            ) : (
              <div className="divide-y divide-border text-xs">
                {suppQuery.data!.top_suppliers_by_payments.slice(0, 5).map((s) => (
                  <div key={s.supplier_id} className="flex items-center justify-between py-2">
                    <span className="truncate font-medium text-ink">{s.supplier_name}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-ink-subtle">{s.share_percent}%</span>
                      <CurrencyDisplay amount={s.total_paid} currency={currency} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </section>

      {/* E & F. Revenue & Cash-flow Forecasting */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-brand" />
              <div>
                <h3 className="text-sm font-semibold text-ink">Revenue Forecast</h3>
                <p className="text-xs text-ink-subtle">
                  {rf?.method ? formatEnumLabel(rf.method) : 'Statistical projection'}
                </p>
              </div>
            </div>
            {rf && (
              <StatusBadge tone={confidenceTone(rf.confidence)}>
                {formatEnumLabel(rf.confidence)}
              </StatusBadge>
            )}
          </CardHeader>
          <CardBody className="space-y-3 text-xs">
            {revForecastQuery.isLoading ? (
              <LoadingSkeleton lines={4} />
            ) : rf?.status !== 'READY' ? (
              <EmptyState
                icon={<TrendingUp className="h-5 w-5" />}
                title="Not enough historical data"
                body={rf?.message || 'Not enough historical data to generate a reliable forecast.'}
              />
            ) : (
              <>
                <p className="text-ink-muted">{rf.confidence_reason}</p>
                <div className="divide-y divide-border rounded-lg border border-border">
                  {rf.forecast.map((pt) => (
                    <div key={pt.period} className="flex items-center justify-between px-3 py-2">
                      <span className="font-mono font-medium text-ink">{pt.period}</span>
                      <div className="text-right">
                        <CurrencyDisplay
                          amount={pt.predicted_revenue}
                          currency={currency}
                          className="font-semibold text-brand"
                        />
                        <p className="text-[10px] text-ink-subtle">
                          Range: {formatCurrencyFull(pt.lower_bound, currency)} –{' '}
                          {formatCurrencyFull(pt.upper_bound, currency)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
                {acc?.status === 'EVALUATED' && acc.mae && (
                  <p className="rounded-lg bg-canvas px-3 py-2 text-[11px] text-ink-muted">
                    Backtest MAE ({acc.evaluated_months} months):{' '}
                    <strong className="text-ink">{formatCurrencyFull(acc.mae, currency)}</strong>
                  </p>
                )}
              </>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-positive" />
              <div>
                <h3 className="text-sm font-semibold text-ink">Projected Net Cash Movement</h3>
                <p className="text-xs text-ink-subtle">Not a bank balance prediction</p>
              </div>
            </div>
            {cf && (
              <StatusBadge tone={confidenceTone(cf.confidence)}>
                {formatEnumLabel(cf.confidence)}
              </StatusBadge>
            )}
          </CardHeader>
          <CardBody className="space-y-3 text-xs">
            {cfForecastQuery.isLoading ? (
              <LoadingSkeleton lines={4} />
            ) : cf?.status !== 'READY' ? (
              <EmptyState
                icon={<TrendingUp className="h-5 w-5" />}
                title="Not enough historical data"
                body={cf?.message || 'Not enough historical data to generate a reliable forecast.'}
              />
            ) : (
              <>
                <p className="text-ink-muted">{cf.opening_cash_note}</p>
                <div className="divide-y divide-border rounded-lg border border-border">
                  {cf.forecast.map((pt) => (
                    <div key={pt.period} className="flex items-center justify-between px-3 py-2">
                      <span className="font-mono font-medium text-ink">{pt.period}</span>
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] text-positive">
                          +{formatCurrencyFull(pt.projected_inflow, currency)}
                        </span>
                        <span className="text-[11px] text-danger">
                          −{formatCurrencyFull(pt.projected_outflow, currency)}
                        </span>
                        <CurrencyDisplay
                          amount={pt.projected_net_cash_movement}
                          currency={currency}
                          className="font-semibold text-ink"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardBody>
        </Card>
      </section>
    </div>
  );
}
