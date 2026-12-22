import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import type {
  FinancialHealth,
  HealthComponent,
  HealthEvidence,
  HealthFactor,
  HealthRisk,
} from '../../api/financialHealth';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { cn } from '../../lib/cn';
import { formatDate, formatEnumLabel } from '../../utils/format';
import {
  formatEvidence,
  formatMetricValue,
  priorityTone,
  scoreTone,
  severityTone,
} from './helpers';

const BAR_COLORS: Record<string, string> = {
  positive: 'bg-positive',
  warn: 'bg-warn',
  danger: 'bg-danger',
};

export function ScoreBar({ score, label }: { score: number | null; label: string }) {
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={score ?? 0}
      aria-valuetext={score === null ? 'Not assessed' : `${score} out of 100`}
      className="h-2 w-full overflow-hidden rounded-full bg-subtle"
    >
      {score !== null && (
        <div
          className={cn('h-full rounded-full', BAR_COLORS[scoreTone(score)])}
          style={{ width: `${score}%` }}
        />
      )}
    </div>
  );
}

export function EvidenceList({ items, currency }: { items: HealthEvidence[]; currency: string }) {
  if (items.length === 0) return null;
  // two columns only when the card itself is wide enough
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(max(14rem,40%),1fr))] gap-x-6 gap-y-1 text-xs">
      {items.map((item) => (
        <div key={item.label} className="flex justify-between gap-3">
          <dt className="text-ink-muted">{item.label}</dt>
          <dd
            className={cn(
              'text-right font-medium tabular-nums text-ink',
              // keeps the minus sign next to the amount
              item.unit !== 'text' && 'whitespace-nowrap',
            )}
          >
            {formatEvidence(item, currency)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function ComponentRow({ component, currency }: { component: HealthComponent; currency: string }) {
  const assessed = component.score !== null;
  return (
    <details className="group rounded-lg border border-border">
      <summary className="cursor-pointer list-none space-y-2 rounded-lg px-4 py-3 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-brand">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <ChevronDown className="h-4 w-4 text-ink-subtle transition-transform group-open:rotate-180 print:hidden" />
            {component.title}
          </span>
          <span className="text-xs text-ink-muted">
            {assessed ? (
              <>
                <strong className="text-sm tabular-nums text-ink">{component.score}</strong> / 100
                {component.contribution !== null &&
                  `, adds ${component.contribution} of ${component.effective_weight_percent} points`}
              </>
            ) : (
              'Not assessed, not enough records'
            )}
          </span>
        </div>
        <ScoreBar score={component.score} label={`${component.title} score`} />
        <p className="text-[11px] text-ink-subtle">
          Standard weight {component.weight_percent}%. Checks available:{' '}
          {component.evidence_percent}%.
          <span className="print:hidden"> Select to see the calculation.</span>
        </p>
      </summary>
      <ul className="divide-y divide-border border-t border-border px-4">
        {component.metrics.map((metric) => (
          <li key={metric.key} className="space-y-2 py-3 text-xs">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-semibold text-ink">{metric.title}</span>
              <span className="text-ink-muted">
                {formatMetricValue(metric.value, metric.unit)}
                {metric.score !== null && `, score ${metric.score}`}
              </span>
            </div>
            <p className="text-ink-muted">{metric.explanation}</p>
            <EvidenceList items={metric.evidence} currency={currency} />
            <p className="text-[11px] text-ink-subtle">
              Calculated as: {metric.formula}. Scores 0 at {metric.scores_zero_at} and 100 at{' '}
              {metric.scores_full_at}.
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ScoreBreakdown({ health }: { health: FinancialHealth }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <h2 className="text-sm font-semibold text-ink">Score Breakdown</h2>
          <p className="text-xs text-ink-subtle">
            Points from each component add up to the overall score
          </p>
        </div>
      </CardHeader>
      <CardBody className="space-y-3">
        {health.components.map((component) => (
          <ComponentRow key={component.key} component={component} currency={health.currency} />
        ))}
      </CardBody>
    </Card>
  );
}

export function FactorList({ factors, emptyText }: { factors: HealthFactor[]; emptyText: string }) {
  if (factors.length === 0) return <p className="py-2 text-sm text-ink-muted">{emptyText}</p>;
  return (
    <ul className="divide-y divide-border">
      {factors.map((factor) => (
        <li key={factor.metric} className="break-inside-avoid space-y-1 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-ink">{factor.title}</span>
            <StatusBadge tone={scoreTone(factor.score)}>
              {factor.points !== null
                ? `${factor.points} of ${factor.max_points} points`
                : `Score ${factor.score}`}
            </StatusBadge>
          </div>
          <p className="text-xs text-ink-muted">{factor.explanation}</p>
        </li>
      ))}
    </ul>
  );
}

interface FactorCardProps {
  title: string;
  subtitle: string;
  emptyText: string;
  factors: HealthFactor[];
}

export function FactorCard({ title, subtitle, emptyText, factors }: FactorCardProps) {
  return (
    <Card>
      <CardHeader>
        <div>
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          <p className="text-xs text-ink-subtle">{subtitle}</p>
        </div>
      </CardHeader>
      <CardBody>
        <FactorList factors={factors} emptyText={emptyText} />
      </CardBody>
    </Card>
  );
}

export function RiskItems({ risks, currency }: { risks: HealthRisk[]; currency: string }) {
  return (
    <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {risks.map((risk) => (
        <li
          key={risk.code}
          className="break-inside-avoid space-y-2.5 rounded-lg border border-border p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink">{risk.title}</h3>
            <StatusBadge tone={severityTone(risk.severity)}>
              {formatEnumLabel(risk.severity)}
            </StatusBadge>
          </div>
          <p className="text-xs text-ink-muted">{risk.explanation}</p>
          <EvidenceList items={risk.evidence} currency={currency} />
          {risk.period.date_from && (
            <p className="text-[11px] text-ink-subtle">
              Period: {formatDate(risk.period.date_from)} to {formatDate(risk.period.date_to)}
            </p>
          )}
          <p className="rounded-md bg-canvas px-3 py-2 text-xs text-ink">
            <strong>What to do:</strong> {risk.suggested_action}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function RiskList({ health }: { health: FinancialHealth }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <h2 className="text-sm font-semibold text-ink">Risk Indicators</h2>
          <p className="text-xs text-ink-subtle">
            Fixed rules checked against your records. These are not predictions.
          </p>
        </div>
      </CardHeader>
      <CardBody>
        {health.risk_indicators.length === 0 ? (
          <p className="py-2 text-sm text-ink-muted">
            No risk rule was triggered by the available records.
          </p>
        ) : (
          <RiskItems risks={health.risk_indicators} currency={health.currency} />
        )}
      </CardBody>
    </Card>
  );
}

interface RoadmapListProps {
  health: FinancialHealth;
  // page where the owner can work on each recommendation
  links?: Record<string, { to: string; label: string }>;
}

export function RoadmapList({ health, links }: RoadmapListProps) {
  const titles = new Map(health.components.map((c) => [c.key, c.title]));
  if (health.recommendations.length === 0) {
    return (
      <p className="py-2 text-sm text-ink-muted">
        Nothing needs urgent work based on the available records.
      </p>
    );
  }
  return (
    <ol className="space-y-4">
      {health.recommendations.map((item, index) => {
        const link = links?.[item.code];
        return (
          <li
            key={item.code}
            className="flex break-inside-avoid gap-3 rounded-lg border border-border p-4"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                <StatusBadge tone={priorityTone(item.priority)}>
                  {formatEnumLabel(item.priority)} priority
                </StatusBadge>
              </div>
              <p className="text-[11px] text-ink-subtle">
                {titles.get(item.component) ?? item.component}
                {item.points_available !== null && `, ${item.points_available} points not earned`}
              </p>
              <p className="text-xs text-ink">
                <strong>Next step:</strong> {item.suggested_action}
              </p>
              <p className="text-xs text-ink-muted">{item.explanation}</p>
              <details className="text-xs">
                <summary className="cursor-pointer font-medium text-brand">
                  Supporting figures
                </summary>
                <div className="mt-2">
                  <EvidenceList items={item.evidence} currency={health.currency} />
                </div>
              </details>
              {link && (
                <Link
                  to={link.to}
                  className="inline-block text-xs font-medium text-brand hover:underline print:hidden"
                >
                  {link.label}
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function Roadmap({ health }: { health: FinancialHealth }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <h2 className="text-sm font-semibold text-ink">Improvement Roadmap</h2>
          <p className="text-xs text-ink-subtle">
            Most important first. Points not earned show where the score was lost, they are not a
            promised gain.
          </p>
        </div>
      </CardHeader>
      <CardBody>
        <RoadmapList health={health} />
      </CardBody>
    </Card>
  );
}

export function DataReliabilityDetails({ health }: { health: FinancialHealth }) {
  const data = health.data_completeness;
  const available = [
    ['Months of transactions', `${data.months_recorded} of ${data.months_expected}`],
    ['Customer invoices', data.customer_invoices],
    ['Supplier invoices', data.supplier_invoices],
    ['Loans', data.loans],
    ['Records quality checked', data.records_checked],
  ];
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-ink">Available data</h3>
        <dl className="divide-y divide-border text-xs">
          {available.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 py-2">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="font-medium tabular-nums text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-ink-muted">
          Missing data is left out and its weight is shared among the other checks. It does not
          count as poor performance, but it lowers the confidence in the result.
        </p>
      </div>
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-ink">Missing data</h3>
        {data.missing_information.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Every check had the data it needed. No additional records are required.
          </p>
        ) : (
          <>
            <ul className="space-y-2 text-xs">
              {data.missing_information.map((item) => (
                <li key={item.metric}>
                  <span className="font-medium text-ink">{item.title}: </span>
                  <span className="text-ink-muted">{item.reason}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-ink-muted">
              Adding these records will let more checks run. If they do not apply to the business,
              nothing more is needed.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export function DataReliability({ health }: { health: FinancialHealth }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <h2 className="text-sm font-semibold text-ink">Data Reliability</h2>
          <p className="text-xs text-ink-subtle">What the score is based on and what is missing</p>
        </div>
        <StatusBadge tone="neutral">Confidence: {formatEnumLabel(health.confidence)}</StatusBadge>
      </CardHeader>
      <CardBody>
        <DataReliabilityDetails health={health} />
      </CardBody>
    </Card>
  );
}
