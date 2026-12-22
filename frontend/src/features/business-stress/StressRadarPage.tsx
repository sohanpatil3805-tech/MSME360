import { Radar } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { BusinessStress, StressIndicator } from '../../api/businessStress';
import { ROUTES } from '../../app/routes';
import { CashBalanceTrendChart } from '../../components/charts/CashBalanceTrendChart';
import { ChartCard } from '../../components/charts/ChartCard';
import { RevenueVsExpensesChart } from '../../components/charts/RevenueVsExpensesChart';
import { Card, CardBody } from '../../components/ui/Card';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useBusiness } from '../../hooks/useBusiness';
import { useBusinessStressQuery } from '../../hooks/useQueries';
import { EvidenceList } from '../financial-health/HealthSections';
import { ScoreGauge } from '../financial-health/ScoreGauge';
import { formatEvidence } from '../financial-health/helpers';
import { stressLabel, stressTone } from './helpers';
import { Section, StressPage } from './shared';

function Overview({ stress }: { stress: BusinessStress }) {
  const counts = [
    ['Critical', stress.counts.critical],
    ['High', stress.counts.high],
    ['Moderate', stress.counts.moderate],
    ['Low', stress.counts.low],
    ['Healthy', stress.counts.healthy],
    ['Not assessed', stress.counts.not_assessed],
  ];
  const health = stress.financial_health;
  return (
    <Card role="region" aria-label="Overall stress">
      <CardBody className="flex flex-col items-center gap-6 py-6 sm:flex-row sm:items-start">
        <ScoreGauge
          title="Business stress score"
          score={stress.overall_score}
          max={stress.score_scale.max}
          category={stress.category}
          tone={stressTone(stress.category.code)}
        />
        <div className="w-full min-w-0 flex-1 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">Overall stress</h2>
            <StatusBadge tone={stressTone(stress.category.code)}>{stress.category.label}</StatusBadge>
          </div>
          <p className="text-sm leading-relaxed text-ink-muted">{stress.summary}</p>
          <dl className="grid grid-cols-3 gap-3 text-xs sm:grid-cols-6">
            {counts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-ink-subtle">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-ink-muted">
            A higher stress score is worse. The{' '}
            <Link
              to={ROUTES.INTELLIGENCE_FINANCIAL_HEALTH}
              className="font-medium text-brand hover:underline"
            >
              financial health score
            </Link>{' '}
            works the other way round
            {health.score === null ? '.' : ` and is ${health.score} (${health.category.label}).`}
          </p>
        </div>
      </CardBody>
    </Card>
  );
}

function MajorFactors({ stress }: { stress: BusinessStress }) {
  if (stress.major_factors.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        No indicator that could be checked shows a warning.
      </p>
    );
  }
  const actions = new Map(stress.priority_actions.map((a) => [a.indicator, a.action]));
  return (
    <ol className="divide-y divide-border">
      {stress.major_factors.map((factor) => (
        <li key={factor.key} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-ink">{factor.title}</h3>
            <StatusBadge tone={stressTone(factor.severity)}>
              {stressLabel(factor.severity)}
            </StatusBadge>
          </div>
          <p className="text-xs text-ink-muted">
            {factor.explanation}
            {factor.contribution !== null &&
              ` It adds ${factor.contribution} points to the stress score.`}
          </p>
          <p className="text-xs text-ink">
            <strong>What to do:</strong> {actions.get(factor.key)}
          </p>
        </li>
      ))}
    </ol>
  );
}

function IndicatorCard({ item, currency }: { item: StressIndicator; currency: string }) {
  const compared = item.comparison;
  const show = (label: string, value: string | number, unit: string) =>
    formatEvidence({ label, value, unit }, currency);
  return (
    <li
      aria-label={item.title}
      className="flex flex-col gap-3 rounded-lg border border-border p-4 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
        <StatusBadge tone={stressTone(item.severity)}>
          {item.status === 'UNAVAILABLE' ? 'Not available' : stressLabel(item.severity)}
        </StatusBadge>
      </div>
      {item.value !== null && (
        <p className="text-2xl font-semibold tabular-nums text-ink">
          {show(item.title, item.value, item.unit)}
        </p>
      )}
      <p className="text-ink-muted">{item.explanation}</p>
      {compared && (
        <dl className="grid grid-cols-2 gap-3 rounded-md bg-canvas px-3 py-2">
          <div>
            <dt className="text-ink-subtle">{compared.current_label}</dt>
            <dd className="font-medium tabular-nums text-ink">
              {show('', compared.current, compared.unit)}
            </dd>
          </div>
          <div>
            <dt className="text-ink-subtle">{compared.previous_label}</dt>
            <dd className="font-medium tabular-nums text-ink">
              {show('', compared.previous, compared.unit)}
            </dd>
          </div>
        </dl>
      )}
      {stressTone(item.severity) !== 'positive' && item.severity !== null && (
        <p className="text-ink">
          <strong>What to do:</strong> {item.recommended_action}
        </p>
      )}
      <details className="mt-auto">
        <summary className="cursor-pointer font-medium text-brand">Rule and figures</summary>
        <div className="mt-2 space-y-2">
          <p className="text-ink-muted">{item.detection_rule.measures}.</p>
          {item.detection_rule.thresholds.length > 0 && (
            <p className="text-ink-muted">
              Levels start at:{' '}
              {item.detection_rule.thresholds
                .map((t) => `${stressLabel(t.severity)} ${show('', t.minimum, item.unit)}`)
                .join(', ')}
              .
            </p>
          )}
          <EvidenceList items={item.evidence} currency={currency} />
          <p className="text-ink-subtle">
            Weight {item.weight_percent}% of the stress score
            {item.contribution !== null && `, adds ${item.contribution} points`}.
          </p>
        </div>
      </details>
    </li>
  );
}

function Results({ stress }: { stress: BusinessStress }) {
  const months = stress.monthly_trend;
  return (
    <>
      <Overview stress={stress} />
      <Section title="Main Reasons and Actions" subtitle="The most serious warnings first">
        <MajorFactors stress={stress} />
      </Section>
      <Section
        title="Stress Indicators"
        subtitle="Each indicator is a fixed rule. Missing data is left out and is not a warning."
      >
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {stress.indicators.map((item) => (
            <IndicatorCard key={item.key} item={item} currency={stress.currency} />
          ))}
        </ul>
      </Section>
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChartCard
          title="Revenue and Expenses by Month"
          subtitle="Months without records are not shown"
          isEmpty={months.length === 0}
          emptyTitle="No complete month yet"
          emptyBody="The chart needs at least one complete month of transactions."
        >
          <RevenueVsExpensesChart
            data={months.map((m) => ({
              period: m.period,
              revenue: Number(m.revenue),
              expenses: Number(m.expenses),
            }))}
            currency={stress.currency}
          />
        </ChartCard>
        <ChartCard
          title="Change in Cash Since the First Month"
          subtitle="Money in minus money out, added up. This is not your bank balance."
          isEmpty={months.length === 0}
          emptyTitle="No complete month yet"
          emptyBody="The chart needs at least one complete month of transactions."
        >
          <CashBalanceTrendChart
            data={months.map((m) => ({
              date: m.period,
              closingBalance: Number(m.cumulative_net_movement),
            }))}
            currency={stress.currency}
            valueLabel="Change since start"
          />
        </ChartCard>
      </section>
      <Section title="How the Stress Score Works">
        <div className="space-y-2 text-xs text-ink-muted">
          <p>
            Each severity gives fixed points: Healthy 0, Low 25, Moderate 50, High 75 and Critical
            100. The score is their weighted average over the indicators that could be checked, which
            is {stress.coverage_percent}% of the total weight here.
          </p>
          <p>
            Categories start at:{' '}
            {stress.category_bands.map((b) => `${b.label} ${b.minimum}`).join(', ')}. One critical
            warning makes the category at least moderate, and three make it at least high.
          </p>
        </div>
      </Section>
    </>
  );
}

export function StressRadarPage() {
  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const query = useBusinessStressQuery(selectedBusinessId);
  return (
    <StressPage
      title="Business Stress Radar"
      subtitle={`Early warning signs for ${selectedBusiness?.business_name || 'your business'}, found with fixed rules in the recorded data.`}
      icon={<Radar className="h-5 w-5" />}
      query={query}
    >
      {(stress) => <Results stress={stress} />}
    </StressPage>
  );
}
