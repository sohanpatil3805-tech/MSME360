import { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CreditCard,
  FileWarning,
  HeartPulse,
  Plus,
  Receipt,
  RefreshCw,
  Scale,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { CashBalanceTrendChart } from '../../components/charts/CashBalanceTrendChart';
import { CashInflowOutflowChart } from '../../components/charts/CashInflowOutflowChart';
import { ChartCard } from '../../components/charts/ChartCard';
import { CustomerExposureChart } from '../../components/charts/CustomerExposureChart';
import { ExpenseBreakdownChart } from '../../components/charts/ExpenseBreakdownChart';
import { FinancialHealthBreakdownChart } from '../../components/charts/FinancialHealthBreakdownChart';
import { ForecastScenarioChart } from '../../components/charts/ForecastScenarioChart';
import { InvoicePaymentStatusChart } from '../../components/charts/InvoicePaymentStatusChart';
import { ReceivablesAgeingChart } from '../../components/charts/ReceivablesAgeingChart';
import { RevenueVsExpensesChart } from '../../components/charts/RevenueVsExpensesChart';
import { BusinessOverviewCard } from '../../components/dashboard/BusinessOverviewCard';
import { MetricCard } from '../../components/dashboard/MetricCard';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { CurrencyDisplay } from '../../components/ui/CurrencyDisplay';
import { DateRangeSelector, type ReportingPeriod } from '../../components/ui/DateRangeSelector';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StatusBadge, toneForStatus } from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useBusiness } from '../../hooks/useBusiness';
import {
  useCustomersQuery,
  useFinancialHealthQuery,
  useInventoryQuery,
  useInvoicesQuery,
  useNotificationsQuery,
  useTransactionsQuery,
} from '../../hooks/useQueries';
import { formatCurrencyFull, parseDecimalDisplay } from '../../utils/currency';
import { formatDate, formatEnumLabel, formatTimestamp } from '../../utils/format';
import { categoryTone } from '../financial-health/helpers';
import {
  buildExpenseBreakdown,
  buildInvoiceStatusDistribution,
  buildLedgerMetrics,
  buildMonthlyTransactionSeries,
  buildPayablesSummary,
  buildReceivablesSummary,
  filterTransactionsByPeriod,
} from './adapters';

interface ShellContext {
  openCreateBusiness: () => void;
}

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { openCreateBusiness } = useOutletContext<ShellContext>();
  const { user, isDemoMode } = useAuth();
  const {
    selectedBusiness,
    selectedBusinessId,
    isLoading: bizLoading,
    error: bizError,
    refreshBusinesses,
  } = useBusiness();
  const [period, setPeriod] = useState<ReportingPeriod>('all');

  const txQuery = useTransactionsQuery(selectedBusinessId, { page: 1, page_size: 100 });
  const invQuery = useInvoicesQuery(selectedBusinessId, { page: 1, page_size: 100 });
  const custQuery = useCustomersQuery(selectedBusinessId);
  const inventoryQuery = useInventoryQuery(selectedBusinessId, 1);
  const notifQuery = useNotificationsQuery({ page: 1 });
  const healthQuery = useFinancialHealthQuery(selectedBusinessId);
  const health = healthQuery.data;
  const healthScores = (health?.components ?? []).flatMap((c) =>
    c.score === null ? [] : [{ dimension: c.title, score: c.score }],
  );

  const transactions = useMemo(() => txQuery.data?.items ?? [], [txQuery.data]);
  const invoices = useMemo(() => invQuery.data?.items ?? [], [invQuery.data]);
  const customers = useMemo(() => custQuery.data ?? [], [custQuery.data]);
  const inventoryItems = useMemo(() => inventoryQuery.data?.items ?? [], [inventoryQuery.data]);
  const notifications = useMemo(() => notifQuery.data?.items ?? [], [notifQuery.data]);

  const filteredTransactions = useMemo(
    () => filterTransactionsByPeriod(transactions, period),
    [transactions, period],
  );

  const ledgerMetrics = useMemo(
    () => buildLedgerMetrics(filteredTransactions),
    [filteredTransactions],
  );
  const expenseBreakdown = useMemo(
    () => buildExpenseBreakdown(filteredTransactions),
    [filteredTransactions],
  );
  const monthlySeries = useMemo(
    () => buildMonthlyTransactionSeries(filteredTransactions),
    [filteredTransactions],
  );
  const receivablesSummary = useMemo(
    () => buildReceivablesSummary(invoices, customers),
    [invoices, customers],
  );
  const payablesSummary = useMemo(() => buildPayablesSummary(invoices), [invoices]);
  const invoiceStatusSeries = useMemo(
    () => buildInvoiceStatusDistribution(invoices),
    [invoices],
  );

  const hasTransactions = filteredTransactions.length > 0;
  const hasInvoices = invoices.length > 0;
  const currency = selectedBusiness?.preferred_currency || 'INR';

  const dataAvailability =
    hasTransactions && hasInvoices
      ? { label: t('dashboard.dataAvailability.ready'), tone: 'positive' as const }
      : hasTransactions || hasInvoices
        ? { label: t('dashboard.dataAvailability.sparse'), tone: 'warn' as const }
        : { label: t('dashboard.dataAvailability.empty'), tone: 'neutral' as const };

  const lowStockCount = inventoryItems.filter(
    (item) =>
      item.reorder_threshold !== null &&
      parseDecimalDisplay(item.current_stock_quantity) <=
        parseDecimalDisplay(item.reorder_threshold),
  ).length;

  const overdueInvoicesCount = invoices.filter((inv) => inv.payment_status === 'OVERDUE').length;

  const primaryError =
    txQuery.error || invQuery.error || custQuery.error || inventoryQuery.error || notifQuery.error;

  const isRefreshing =
    txQuery.isFetching ||
    invQuery.isFetching ||
    custQuery.isFetching ||
    inventoryQuery.isFetching ||
    notifQuery.isFetching;

  const handleRefreshAll = () => {
    void Promise.all([
      txQuery.refetch(),
      invQuery.refetch(),
      custQuery.refetch(),
      inventoryQuery.refetch(),
      notifQuery.refetch(),
    ]);
  };

  if (bizLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
        <div className="rounded-xl border border-border bg-surface p-5">
          <LoadingSkeleton lines={2} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="rounded-xl border border-border bg-surface p-4">
              <LoadingSkeleton lines={3} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (bizError) {
    return (
      <ErrorState
        error={bizError}
        title="Unable to load business profiles"
        onRetry={() => void refreshBusinesses()}
      />
    );
  }

  if (!selectedBusiness) {
    return (
      <EmptyState
        icon={<Building2 className="h-6 w-6" />}
        title={t('business.createFirstTitle')}
        body={t('business.createFirstSubtitle')}
        action={
          user?.role !== 'LENDER' ? (
            <Button variant="primary" onClick={openCreateBusiness}>
              <Plus className="h-4 w-4" />
              {t('business.createButton')}
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Command Centre Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold tracking-tight text-ink">
              {selectedBusiness.business_name || t('dashboard.title')}
            </h2>
            <StatusBadge tone={dataAvailability.tone}>{dataAvailability.label}</StatusBadge>
            {isDemoMode && <StatusBadge tone="warn">Demo Fixtures</StatusBadge>}
          </div>
          <p className="text-xs text-ink-muted">
            {formatEnumLabel(selectedBusiness.industry)} · {selectedBusiness.business_code} ·{' '}
            {t('dashboard.lastUpdated')}:{' '}
            {formatTimestamp(selectedBusiness.updated_at, i18n.language)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangeSelector value={period} onChange={setPeriod} />
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefreshAll}
            disabled={isRefreshing}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            {t('dashboard.refresh')}
          </Button>
        </div>
      </div>

      {/* Top-level API Error Banner with Retry */}
      {primaryError && (
        <ErrorState
          error={primaryError}
          title="Some dashboard data could not be loaded"
          onRetry={handleRefreshAll}
          retryLabel={t('common.retry')}
        />
      )}

      {/* Row 1: Core Financial KPI Cards (6 required KPIs: 3x2 xl, 2x3 sm, 1 mobile) */}
      <section
        aria-label="Key financial metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        <MetricCard
          label={t('dashboard.kpis.revenue')}
          value={
            hasTransactions ? formatCurrencyFull(ledgerMetrics.totalRevenue, currency) : '—'
          }
          sublabel={
            hasTransactions
              ? `${filteredTransactions.length} loaded ledger rows`
              : 'No transactions recorded yet'
          }
          icon={<ArrowUpRight className="h-4 w-4" />}
          tone="positive"
          tooltip="Sum of recorded operating credit transactions in the loaded window. Server-side aggregates are planned for the analytics API."
          isLoading={txQuery.isLoading}
          error={txQuery.error}
          onRetry={() => void txQuery.refetch()}
          href="/transactions"
        />

        <MetricCard
          label={t('dashboard.kpis.expenses')}
          value={
            hasTransactions ? formatCurrencyFull(ledgerMetrics.totalExpenses, currency) : '—'
          }
          sublabel={
            hasTransactions ? 'Recorded operating debits' : 'No transactions recorded yet'
          }
          icon={<ArrowDownRight className="h-4 w-4" />}
          tone="warn"
          tooltip="Sum of recorded operating debit transactions in the loaded window."
          isLoading={txQuery.isLoading}
          error={txQuery.error}
          onRetry={() => void txQuery.refetch()}
          href="/transactions"
        />

        <MetricCard
          label={t('dashboard.kpis.netProfit')}
          value={hasTransactions ? formatCurrencyFull(ledgerMetrics.netProfit, currency) : '—'}
          deltaLabel={
            hasTransactions
              ? ledgerMetrics.netProfit >= 0
                ? 'Operating surplus (loaded ledger)'
                : 'Operating deficit (loaded ledger)'
              : undefined
          }
          deltaTone={ledgerMetrics.netProfit >= 0 ? 'positive' : 'danger'}
          sublabel={!hasTransactions ? 'No transactions recorded yet' : undefined}
          icon={<TrendingUp className="h-4 w-4" />}
          tone={hasTransactions ? (ledgerMetrics.netProfit >= 0 ? 'ok' : 'danger') : 'neutral'}
          tooltip="Calculated as loaded operating revenue minus loaded operating expenses. Not an audited P&L statement."
          isLoading={txQuery.isLoading}
          error={txQuery.error}
          onRetry={() => void txQuery.refetch()}
          href="/transactions"
        />

        <MetricCard
          label={t('dashboard.kpis.availableCash')}
          icon={<Wallet className="h-4 w-4" />}
          tone="neutral"
          isPendingIntelligence
          pendingText={t('dashboard.kpis.pendingCashAssumptions')}
          sublabel="Opening bank balance is not assumed to be zero."
          tooltip="Requires bank statement ingestion and a verified opening cash balance endpoint."
        />

        <MetricCard
          label={t('dashboard.kpis.outstandingReceivables')}
          value={
            hasInvoices ? formatCurrencyFull(receivablesSummary.outstandingTotal, currency) : '—'
          }
          sublabel={
            hasInvoices
              ? `${receivablesSummary.openReceivablesCount} open customer invoices`
              : 'No customer invoices recorded'
          }
          icon={<FileWarning className="h-4 w-4" />}
          tone={receivablesSummary.outstandingTotal > 0 ? 'brand' : 'ok'}
          tooltip="Total unpaid balance across active customer invoices."
          isLoading={invQuery.isLoading}
          error={invQuery.error}
          onRetry={() => void invQuery.refetch()}
          href="/invoices"
        />

        <MetricCard
          label={t('dashboard.kpis.outstandingPayables')}
          value={
            hasInvoices ? formatCurrencyFull(payablesSummary.outstandingTotal, currency) : '—'
          }
          sublabel={
            hasInvoices
              ? `${payablesSummary.openPayablesCount} open supplier invoices`
              : 'No supplier invoices recorded'
          }
          icon={<Receipt className="h-4 w-4" />}
          tone={payablesSummary.outstandingTotal > 0 ? 'warn' : 'ok'}
          tooltip="Total unpaid balance across active supplier invoices."
          isLoading={invQuery.isLoading}
          error={invQuery.error}
          onRetry={() => void invQuery.refetch()}
          href="/invoices"
        />
      </section>

      {/* Row 2: Business Overview */}
      <BusinessOverviewCard business={selectedBusiness} />

      {/* Row 3: Financial Overview — Revenue vs Expenses + Cash-Flow Summary */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <ChartCard
            title={t('dashboard.charts.revVsExpTitle')}
            subtitle={t('dashboard.charts.revVsExpSub')}
            badge={
              hasTransactions ? <StatusBadge tone="brand">Loaded Ledger</StatusBadge> : undefined
            }
            isLoading={txQuery.isLoading}
            error={txQuery.error}
            onRetry={() => void txQuery.refetch()}
            isEmpty={monthlySeries.revenueVsExpenses.length === 0}
            emptyTitle="No monthly transaction history yet"
            emptyBody="Add debit and credit transactions to plot monthly revenue versus expenses."
          >
            <RevenueVsExpensesChart data={monthlySeries.revenueVsExpenses} currency={currency} />
          </ChartCard>
        </div>

        <Card className="flex flex-col xl:col-span-4">
          <CardHeader>
            <div>
              <h3 className="text-sm font-semibold text-ink">
                {t('dashboard.panels.cashSummary')}
              </h3>
              <p className="mt-0.5 text-xs text-ink-subtle">
                Totals across {filteredTransactions.length} loaded transactions
              </p>
            </div>
          </CardHeader>
          <CardBody className="flex flex-1 flex-col justify-between space-y-4">
            {txQuery.isLoading ? (
              <LoadingSkeleton lines={4} />
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5">
                  <span className="text-xs text-ink-muted">Total Cash Inflows</span>
                  <CurrencyDisplay
                    amount={hasTransactions ? ledgerMetrics.totalInflow : null}
                    currency={currency}
                    className="text-xs font-semibold text-positive"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border bg-canvas/70 px-3.5 py-2.5">
                  <span className="text-xs text-ink-muted">Total Cash Outflows</span>
                  <CurrencyDisplay
                    amount={hasTransactions ? ledgerMetrics.totalOutflow : null}
                    currency={currency}
                    className="text-xs font-semibold text-danger"
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border bg-brand-soft/40 px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-ink">Net Period Cash Flow</span>
                  <CurrencyDisplay
                    amount={hasTransactions ? ledgerMetrics.netCashFlow : null}
                    currency={currency}
                    className="text-xs font-bold text-ink"
                  />
                </div>
              </div>
            )}

            <div className="rounded-lg border border-dashed border-border px-3.5 py-3 text-[11px] leading-relaxed text-ink-subtle">
              Server-side cash-flow forecasting (`/analytics/cash-flow/forecasts/`) and verified
              opening-balance reconciliation are scheduled for a subsequent analytics phase.
            </div>
          </CardBody>
        </Card>
      </section>

      {/* Row 3b: Cash Inflow vs Outflow + Expense Breakdown */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          title={t('dashboard.charts.cashFlowTitle')}
          subtitle={t('dashboard.charts.cashFlowSub')}
          isLoading={txQuery.isLoading}
          error={txQuery.error}
          onRetry={() => void txQuery.refetch()}
          isEmpty={monthlySeries.cashFlow.length === 0}
          emptyTitle="No cash movements recorded"
          emptyBody="Record credit inflows and debit outflows to inspect monthly cash flow."
        >
          <CashInflowOutflowChart data={monthlySeries.cashFlow} currency={currency} />
        </ChartCard>

        <ChartCard
          title={t('dashboard.charts.expenseBreakdownTitle')}
          subtitle={t('dashboard.charts.expenseBreakdownSub')}
          isLoading={txQuery.isLoading}
          error={txQuery.error}
          onRetry={() => void txQuery.refetch()}
          isEmpty={expenseBreakdown.length === 0}
          emptyTitle="No expense records yet"
          emptyBody="Categorized debit transactions will populate your operating expense breakdown."
        >
          <ExpenseBreakdownChart data={expenseBreakdown} currency={currency} />
        </ChartCard>
      </section>

      {/* Row 4: Invoice Status, Receivables Ageing & Customer Exposure */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <ChartCard
          title={t('dashboard.charts.invoiceStatusTitle')}
          subtitle={t('dashboard.charts.invoiceStatusSub')}
          isLoading={invQuery.isLoading}
          error={invQuery.error}
          onRetry={() => void invQuery.refetch()}
          isEmpty={invoices.filter((i) => i.payment_status !== 'CANCELLED').length === 0}
          emptyTitle="No active invoices recorded"
          emptyBody="Create customer or supplier invoices to track payment status distribution."
        >
          <InvoicePaymentStatusChart data={invoiceStatusSeries} currency={currency} />
        </ChartCard>

        <ChartCard
          title={t('dashboard.charts.ageingTitle')}
          subtitle={t('dashboard.charts.ageingSub')}
          isLoading={invQuery.isLoading}
          error={invQuery.error}
          onRetry={() => void invQuery.refetch()}
          isEmpty={receivablesSummary.openReceivablesCount === 0}
          emptyTitle="No open customer receivables"
          emptyBody="Unpaid or partially paid customer invoices appear here bucketed by due date."
        >
          <ReceivablesAgeingChart data={receivablesSummary.ageingSeries} currency={currency} />
        </ChartCard>

        <ChartCard
          title={t('dashboard.charts.exposureTitle')}
          subtitle={t('dashboard.charts.exposureSub')}
          isLoading={invQuery.isLoading || custQuery.isLoading}
          error={invQuery.error || custQuery.error}
          onRetry={() => void invQuery.refetch()}
          isEmpty={receivablesSummary.exposureSeries.length === 0}
          emptyTitle="No outstanding customer exposure"
          emptyBody="Link customer invoices to customers to inspect concentration and exposure."
        >
          <CustomerExposureChart
            data={receivablesSummary.exposureSeries}
            currency={currency}
            onSelectCustomer={(customerId) => navigate(`/invoices?customer=${customerId}`)}
          />
        </ChartCard>
      </section>

      {/* Row 5: Recent Financial Activity + Alerts & Recommended Actions */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <h3 className="text-sm font-semibold text-ink">
                {t('dashboard.panels.recentActivity')}
              </h3>
              <p className="text-xs text-ink-subtle">Latest 5 transactions</p>
            </div>
            <Link to="/transactions" className="text-xs font-medium text-brand hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardBody>
            {txQuery.isLoading ? (
              <LoadingSkeleton lines={5} />
            ) : txQuery.error ? (
              <ErrorState error={txQuery.error} onRetry={() => void txQuery.refetch()} />
            ) : transactions.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-5 w-5" />}
                title="No recent transactions"
                body="Record sales, expenses, or loan repayments in the Transactions workspace."
              />
            ) : (
              <div className="divide-y divide-border/70">
                {transactions.slice(0, 5).map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-ink">
                        {tx.description || formatEnumLabel(tx.transaction_type)}
                      </p>
                      <p className="text-[11px] text-ink-subtle">
                        {formatDate(tx.transaction_date, i18n.language)} ·{' '}
                        {tx.counterparty || tx.category}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge tone={toneForStatus(tx.direction)}>{tx.direction}</StatusBadge>
                      <CurrencyDisplay
                        amount={tx.amount}
                        currency={tx.currency}
                        className="text-xs font-semibold text-ink"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <h3 className="text-sm font-semibold text-ink">
                {t('dashboard.panels.alertsActions')}
              </h3>
              <p className="text-xs text-ink-subtle">Live notifications &amp; ledger status checks</p>
            </div>
            <Link to="/notifications" className="text-xs font-medium text-brand hover:underline">
              {t('notifications.viewAll')}
            </Link>
          </CardHeader>
          <CardBody className="space-y-3">
            {notifQuery.isLoading ? (
              <LoadingSkeleton lines={3} />
            ) : (
              <>
                {overdueInvoicesCount > 0 && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-soft/50 p-3 text-xs text-danger">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">{overdueInvoicesCount} overdue invoice(s)</p>
                      <Link to="/invoices" className="underline">
                        Review overdue invoices
                      </Link>
                    </div>
                  </div>
                )}
                {lowStockCount > 0 && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-warn/25 bg-warn-soft/60 p-3 text-xs text-warn">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        {lowStockCount} inventory SKU(s) at or below reorder threshold
                      </p>
                      <Link to="/inventory" className="underline">
                        Inspect inventory levels
                      </Link>
                    </div>
                  </div>
                )}
                {notifications.slice(0, 3).map((n) => (
                  <div
                    key={n.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-border bg-canvas/60 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">{n.title}</p>
                      <p className="mt-0.5 text-[11px] text-ink-muted">{n.message}</p>
                    </div>
                    <StatusBadge tone={toneForStatus(n.severity)}>{n.severity}</StatusBadge>
                  </div>
                ))}
                {overdueInvoicesCount === 0 && lowStockCount === 0 && notifications.length === 0 && (
                  <EmptyState
                    icon={<AlertCircle className="h-5 w-5" />}
                    title="No active operational alerts"
                    body="Automated stress radar and cash-flow risk alerts connect once analytics endpoints are live."
                  />
                )}
              </>
            )}
          </CardBody>
        </Card>
      </section>

      {/* Row 6: Future Intelligence Visualization Previews (honest pending states) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">
            {t('dashboard.panels.healthCreditPreview')}
          </h3>
          <StatusBadge tone="neutral">{t('common.pendingPhase')}</StatusBadge>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <MetricCard
            label={t('dashboard.kpis.workingCapital')}
            icon={<Scale className="h-4 w-4" />}
            tone="neutral"
            isPendingIntelligence
            pendingText={t('dashboard.kpis.pendingIntelligence')}
            sublabel="DSO / DPO / DIO & trapped capital engine"
          />
          <MetricCard
            label={t('dashboard.kpis.healthScore')}
            icon={<HeartPulse className="h-4 w-4" />}
            tone={health ? categoryTone(health.category.code) : 'neutral'}
            isLoading={healthQuery.isLoading}
            error={healthQuery.error as Error | null}
            onRetry={() => void healthQuery.refetch()}
            isPendingIntelligence={isDemoMode}
            pendingText="Not available in demo mode"
            value={
              health && health.overall_score !== null
                ? `${health.overall_score} / ${health.score_scale.max}`
                : 'Not enough data'
            }
            sublabel={
              health
                ? `${health.category.label}. Not a credit rating`
                : 'Needs 3 months of transactions'
            }
            href="/intelligence/financial-health"
          />
          <MetricCard
            label={t('dashboard.kpis.creditScore')}
            icon={<CreditCard className="h-4 w-4" />}
            tone="neutral"
            isPendingIntelligence
            pendingText={t('dashboard.kpis.pendingIntelligence')}
            sublabel="Explainable weighted readiness factors"
            href="/intelligence/credit-passport"
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <ChartCard
            title={t('dashboard.charts.cashBalanceTitle')}
            subtitle={t('dashboard.charts.cashBalanceSub')}
            isEmpty
            emptyTitle="Opening balance required"
            emptyBody="Cash balance trend renders once bank opening balance & cash ledger API are connected."
            heightClass="h-56"
          >
            <CashBalanceTrendChart data={[]} currency={currency} />
          </ChartCard>

          <ChartCard
            title={t('dashboard.charts.healthBreakdownTitle')}
            subtitle={t('dashboard.charts.healthBreakdownSub')}
            isLoading={healthQuery.isLoading}
            error={healthQuery.error as Error | null}
            onRetry={() => void healthQuery.refetch()}
            isEmpty={healthScores.length === 0}
            emptyTitle="Health scores not available"
            emptyBody={
              isDemoMode
                ? 'Scores are calculated on the server and are not shown in demo mode.'
                : 'Add at least 3 months of transactions to see the score of each component.'
            }
            heightClass="h-56"
          >
            <FinancialHealthBreakdownChart data={healthScores} />
          </ChartCard>

          <ChartCard
            title={t('dashboard.charts.forecastScenarioTitle')}
            subtitle={t('dashboard.charts.forecastScenarioSub')}
            isEmpty
            emptyTitle="Forecasting & Digital Twin pending"
            emptyBody="Historical vs. forecast confidence bands and what-if simulations connect in later phases."
            heightClass="h-56"
          >
            <ForecastScenarioChart data={[]} currency={currency} />
          </ChartCard>
        </div>
      </section>
    </div>
  );
}
