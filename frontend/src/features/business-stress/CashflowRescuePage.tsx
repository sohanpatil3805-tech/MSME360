import { CalendarClock, FileWarning, LifeBuoy, ListChecks, TrendingDown, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  CashflowRescue,
  RescuePriority,
  RescueRecommendation,
  RescueRisk,
} from '../../api/businessStress';
import { MetricCard } from '../../components/dashboard/MetricCard';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useBusiness } from '../../hooks/useBusiness';
import { useCashflowRescueQuery } from '../../hooks/useQueries';
import { formatCurrencyFull } from '../../utils/currency';
import { formatDate, formatEnumLabel } from '../../utils/format';
import { EvidenceList } from '../financial-health/HealthSections';
import { rescueTone, stressLabel, stressTone, workLink } from './helpers';
import { Section, StressPage } from './shared';

const RISK_STATUS: Record<RescueRisk['status'], string> = {
  DETECTED: 'Detected',
  NOT_DETECTED: 'Not detected',
  INSUFFICIENT_DATA: 'Not enough data',
  UNAVAILABLE: 'Not available',
};

const PRIORITIES: RescuePriority[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

function Summary({ rescue }: { rescue: CashflowRescue }) {
  const money = (value: string) => formatCurrencyFull(value, rescue.currency);
  const upcoming = rescue.upcoming_payments;
  const projected = rescue.projected_net_movement;
  const share = upcoming.percent_of_monthly_inflow;
  return (
    <section
      aria-label="Cash summary"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
    >
      <MetricCard
        label="Liquidity status"
        icon={<LifeBuoy className="h-4 w-4" />}
        tone={stressTone(rescue.liquidity.status)}
        value={stressLabel(rescue.liquidity.status)}
        sublabel={rescue.liquidity.explanation}
      />
      <MetricCard
        label="Available cash"
        icon={<Wallet className="h-4 w-4" />}
        tone="neutral"
        value={
          rescue.available_cash.amount === null
            ? 'Not recorded'
            : money(rescue.available_cash.amount)
        }
        sublabel={rescue.available_cash.reason}
      />
      <MetricCard
        label={`To pay in the next ${upcoming.days} days`}
        icon={<CalendarClock className="h-4 w-4" />}
        tone={stressTone(upcoming.severity)}
        value={money(upcoming.total)}
        sublabel={`Includes ${money(upcoming.overdue_bills)} already overdue.${
          share === null ? '' : ` Equal to ${share}% of an average month's money in.`
        }`}
      />
      <MetricCard
        label="Forecast change in cash, 3 months"
        icon={<TrendingDown className="h-4 w-4" />}
        tone={Number(projected.amount) < 0 ? 'danger' : 'neutral'}
        value={projected.amount === null ? 'Not available' : money(projected.amount)}
        sublabel={
          projected.confidence === null
            ? projected.reason
            : `Forecast confidence: ${formatEnumLabel(projected.confidence)}`
        }
      />
      <MetricCard
        label="Overdue from customers"
        icon={<FileWarning className="h-4 w-4" />}
        tone={rescue.overdue_receivables.invoice_count > 0 ? 'warn' : 'neutral'}
        value={money(rescue.overdue_receivables.amount)}
        sublabel={`Overdue invoices: ${rescue.overdue_receivables.invoice_count}`}
      />
      <MetricCard
        label="Suggested actions"
        icon={<ListChecks className="h-4 w-4" />}
        value={rescue.counts.total}
        sublabel={`Critical: ${rescue.counts.critical}, high: ${rescue.counts.high}`}
      />
    </section>
  );
}

function RecommendationItem({
  item,
  currency,
  today,
}: {
  item: RescueRecommendation;
  currency: string;
  today: string;
}) {
  const link = workLink(item);
  return (
    <li aria-label={item.title} className="space-y-2.5 rounded-lg border border-border p-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={rescueTone(item.priority)}>
              {formatEnumLabel(item.priority)} priority
            </StatusBadge>
            <span className="text-ink-subtle">
              {formatEnumLabel(item.category)}
              {item.due_date &&
                `, ${item.due_date < today ? 'overdue since' : 'due'} ${formatDate(item.due_date)}`}
            </span>
          </div>
        </div>
        {item.amount !== null && (
          <span className="text-base font-semibold tabular-nums text-ink">
            {formatCurrencyFull(item.amount, currency)}
          </span>
        )}
      </div>
      <p className="text-ink-muted">{item.description}</p>
      <p className="text-ink-muted">
        <strong className="text-ink">Why:</strong> {item.reason}
      </p>
      <p className="rounded-md bg-canvas px-3 py-2 text-ink">
        <strong>What to do:</strong> {item.suggested_action}
      </p>
      <p className="text-ink-muted">
        <strong className="text-ink">Possible effect:</strong> {item.potential_impact}
      </p>
      <details>
        <summary className="cursor-pointer font-medium text-brand">Evidence and priority</summary>
        <div className="mt-3 space-y-4">
          <EvidenceList items={item.evidence} currency={currency} />
          {item.related.length > 0 && (
            <div>
              <h4 className="mb-1 font-semibold text-ink">Related records</h4>
              <ul className="space-y-1">
                {item.related.map((record) => (
                  <li key={`${record.type}-${record.id}`} className="flex justify-between gap-3">
                    <span className="min-w-0 text-ink-muted">
                      {formatEnumLabel(record.type)} {record.label}
                      {record.detail && `, ${record.detail.toLowerCase()}`}
                    </span>
                    {record.amount !== null && (
                      <span className="whitespace-nowrap font-medium tabular-nums text-ink">
                        {formatCurrencyFull(record.amount, currency)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h4 className="mb-1 font-semibold text-ink">
              Priority score {item.priority_score} out of 100
            </h4>
            <ul className="space-y-1 text-ink-muted">
              {item.priority_factors.map((factor) => (
                <li key={factor.key}>
                  {factor.label}: {factor.score} (weight {factor.weight}). {factor.detail}
                </li>
              ))}
              <li>Confidence: {formatEnumLabel(item.confidence)}</li>
            </ul>
          </div>
        </div>
      </details>
      <Link to={link.to} className="inline-block font-medium text-brand hover:underline">
        {link.label}
      </Link>
    </li>
  );
}

function Recommendations({ rescue }: { rescue: CashflowRescue }) {
  const [priority, setPriority] = useState('');
  const items = rescue.recommendations.filter((r) => !priority || r.priority === priority);
  return (
    <Section
      title="Suggested Actions"
      subtitle="Most urgent first. Amounts are not promised and must not be added together."
      actions={
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          Priority
          <select
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
          >
            <option value="">All ({rescue.counts.total})</option>
            {PRIORITIES.map((name) => (
              <option key={name} value={name}>
                {formatEnumLabel(name)} (
                {rescue.recommendations.filter((r) => r.priority === name).length})
              </option>
            ))}
          </select>
        </label>
      }
    >
      {items.length === 0 ? (
        <p className="text-sm text-ink-muted">
          {priority
            ? 'No suggested action has this priority.'
            : 'The available records do not show a problem that needs an action.'}
        </p>
      ) : (
        <ol className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {items.map((item) => (
            <RecommendationItem
              key={item.id}
              item={item}
              currency={rescue.currency}
              today={rescue.assessment_period.balances_as_of}
            />
          ))}
        </ol>
      )}
    </Section>
  );
}

function Risks({ rescue }: { rescue: CashflowRescue }) {
  return (
    <Section title="Cash Flow Checks" subtitle="What was checked in the records and what was found">
      <ul className="divide-y divide-border">
        {rescue.risks.map((risk) => (
          <li key={risk.code} className="space-y-1.5 py-3 text-xs first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-ink">{risk.title}</h3>
              <StatusBadge tone={stressTone(risk.severity)}>
                {RISK_STATUS[risk.status]}
                {risk.status === 'DETECTED' && `: ${stressLabel(risk.severity)}`}
              </StatusBadge>
            </div>
            <p className="text-ink-muted">{risk.explanation}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function PriorityMethod({ rescue }: { rescue: CashflowRescue }) {
  const method = rescue.priority_method;
  return (
    <Section title="How Priorities Work">
      <p className="text-xs text-ink-muted">
        The priority score is a weighted average of timing ({method.weights.timing}%), amount
        against monthly expenses ({method.weights.amount}%) and the current cash pressure (
        {method.weights.cash_pressure}%). It is lowered when the figures are less certain. Levels
        start at: {method.minimums.map((m) => `${formatEnumLabel(m.priority)} ${m.minimum}`).join(', ')}.
      </p>
    </Section>
  );
}

export function CashflowRescuePage() {
  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const query = useCashflowRescueQuery(selectedBusinessId);
  return (
    <StressPage
      title="Cashflow Rescue"
      subtitle={`Steps that may ease cash pressure at ${selectedBusiness?.business_name || 'your business'}, based on recorded invoices, bills, loans and stock.`}
      icon={<LifeBuoy className="h-5 w-5" />}
      query={query}
    >
      {(rescue) => (
        <>
          <Summary rescue={rescue} />
          <Recommendations rescue={rescue} />
          <Risks rescue={rescue} />
          <PriorityMethod rescue={rescue} />
        </>
      )}
    </StressPage>
  );
}
