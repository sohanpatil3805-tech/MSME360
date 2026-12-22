import { HeartPulse, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { FinancialHealth } from '../../api/financialHealth';
import { ROUTES } from '../../app/routes';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useBusiness } from '../../hooks/useBusiness';
import { useFinancialHealthQuery } from '../../hooks/useQueries';
import { formatDate, formatEnumLabel, formatTimestamp } from '../../utils/format';
import {
  DataReliability,
  FactorCard,
  RiskList,
  Roadmap,
  ScoreBar,
  ScoreBreakdown,
} from './HealthSections';
import { ScoreGauge } from './ScoreGauge';
import { categoryTone } from './helpers';

const READING_GUIDE = [
  ['Financial health score', 'How the recorded figures compare with fixed rules, from 0 to 100.'],
  ['Data completeness', 'How much of the needed information was found. It is not a quality of the business.'],
  ['Risk indicators', 'Specific warning signs in the records, whatever the overall score is.'],
  [
    'Creditworthiness',
    'Not measured here. A lender decides this with its own checks, such as credit bureau history and collateral.',
  ],
];

function ReadingGuide() {
  return (
    <Card>
      <CardHeader>
        <h2 className="text-sm font-semibold text-ink">This is not a credit rating</h2>
        <p className="text-xs text-ink-subtle">
          It is a self-assessment and no bank or credit bureau has approved it.
        </p>
      </CardHeader>
      <CardBody>
        <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
          {READING_GUIDE.map(([term, meaning]) => (
            <div key={term}>
              <dt className="font-medium text-ink">{term}</dt>
              <dd className="text-ink-muted">{meaning}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}

function Overview({ health }: { health: FinancialHealth }) {
  const { i18n } = useTranslation();
  const period = health.assessment_period;
  const range = health.score_range;
  return (
    <Card>
      <CardBody className="flex flex-col items-center gap-6 py-6 sm:flex-row sm:items-start">
        <ScoreGauge
          score={health.overall_score}
          max={health.score_scale.max}
          category={health.category}
        />
        <div className="w-full min-w-0 flex-1 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">Overall assessment</h2>
            <StatusBadge tone={categoryTone(health.category.code)}>
              {health.category.label}
            </StatusBadge>
          </div>
          <p className="text-sm leading-relaxed text-ink-muted">{health.summary}</p>
          {range && range.lowest !== range.highest && (
            <p className="text-xs font-medium text-ink">
              Possible range once records are complete: {range.lowest} to {range.highest}
            </p>
          )}
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-ink-muted">Data completeness</span>
              <span className="font-medium tabular-nums text-ink">
                {health.data_completeness.percent}%
              </span>
            </div>
            <ScoreBar score={health.data_completeness.percent} label="Data completeness" />
          </div>
          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-ink-subtle">Assessment period</dt>
              <dd className="font-medium text-ink">
                {formatDate(period.date_from, i18n.language)} to{' '}
                {formatDate(period.date_to, i18n.language)}
              </dd>
            </div>
            <div>
              <dt className="text-ink-subtle">Confidence</dt>
              <dd className="font-medium text-ink">{formatEnumLabel(health.confidence)}</dd>
            </div>
            <div>
              <dt className="text-ink-subtle">Calculated</dt>
              <dd className="font-medium text-ink">
                {formatTimestamp(health.calculated_at, i18n.language)}
              </dd>
            </div>
          </dl>
        </div>
      </CardBody>
    </Card>
  );
}

export function FinancialHealthPage() {
  const { t } = useTranslation();
  const { isDemoMode } = useAuth();
  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const query = useFinancialHealthQuery(selectedBusinessId);
  const health = query.data;

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<HeartPulse className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const isFictional = selectedBusiness?.business_code?.startsWith('DEMO-');
  const hasNoRecords =
    health &&
    health.data_completeness.records_checked === 0 &&
    health.data_completeness.loans === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        badge={isFictional ? <StatusBadge tone="warn">Fictional demo data</StatusBadge> : undefined}
        title="Financial Health Assessment"
        subtitle={`Rule-based score for ${selectedBusiness?.business_name || 'your business'}, worked out from recorded transactions, invoices and loans.`}
        actions={
          !isDemoMode && (
            <Button size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
              <RefreshCw className="h-3.5 w-3.5" />
              Recalculate
            </Button>
          )
        }
      />

      {isDemoMode ? (
        <EmptyState
          icon={<HeartPulse className="h-5 w-5" />}
          title="Not available in demo mode"
          body="The score is calculated on the server from real records. Sign in to see it."
        />
      ) : query.isLoading ? (
        <Card>
          <CardBody role="status" aria-label="Loading financial health assessment">
            <LoadingSkeleton lines={8} />
          </CardBody>
        </Card>
      ) : query.error ? (
        <ErrorState error={query.error as Error} onRetry={() => void query.refetch()} />
      ) : !health ? null : hasNoRecords ? (
        <EmptyState
          icon={<HeartPulse className="h-5 w-5" />}
          title="No financial records yet"
          body="Add or import at least 3 months of transactions to get a financial health score."
          action={
            <Link
              to={ROUTES.DATA_SOURCES}
              className="text-sm font-medium text-brand hover:underline"
            >
              Import records
            </Link>
          }
        />
      ) : (
        <>
          <Overview health={health} />
          <ReadingGuide />
          <ScoreBreakdown health={health} />
          <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <FactorCard
              title="Positive Financial Factors"
              subtitle="Checks that scored 70 or more"
              emptyText="No check scored 70 or more yet."
              factors={health.positive_factors}
            />
            <FactorCard
              title="Factors Reducing the Score"
              subtitle="Checks that scored below 50"
              emptyText="No check scored below 50."
              factors={health.negative_factors}
            />
          </section>
          <RiskList health={health} />
          <Roadmap health={health} />
          <DataReliability health={health} />
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold text-ink">Limitations</h2>
            </CardHeader>
            <CardBody>
              <ul className="list-disc space-y-1.5 pl-4 text-xs text-ink-muted">
                {health.limitations.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
