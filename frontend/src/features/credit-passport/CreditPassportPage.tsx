import { Printer, RefreshCw, ShieldCheck } from 'lucide-react';
import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { CreditPassport, PassportStatusCode } from '../../api/creditPassport';
import { ROUTES } from '../../app/routes';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, type StatusTone } from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useBusiness } from '../../hooks/useBusiness';
import { useCreditPassportQuery } from '../../hooks/useQueries';
import { formatDate, formatEnumLabel, formatTimestamp } from '../../utils/format';
import {
  ComponentRow,
  DataReliabilityDetails,
  RoadmapList,
} from '../financial-health/HealthSections';
import { ScoreGauge } from '../financial-health/ScoreGauge';
import { categoryTone } from '../financial-health/helpers';
import { ROADMAP_LINKS } from './links';
import {
  BusinessProfile,
  Evidence,
  FinancialPerformance,
  PassportSection,
  StrengthsAndRisks,
} from './PassportSections';
import { usePrintPassport } from './usePrintPassport';

const STATUS_TONES: Record<PassportStatusCode, StatusTone> = {
  COMPLETE: 'positive',
  INCOMPLETE: 'warn',
  PROVISIONAL: 'warn',
  INSUFFICIENT_DATA: 'neutral',
};

function Cover({ passport }: { passport: CreditPassport }) {
  const { t, i18n } = useTranslation();
  const { business_profile: profile, financial_health: health } = passport;
  const period = health.assessment_period;
  const facts = [
    [
      'Assessment period',
      `${formatDate(period.date_from, i18n.language)} to ${formatDate(period.date_to, i18n.language)}`,
    ],
    ['Data completeness', `${health.data_completeness.percent}%`],
    ['Generated', formatTimestamp(passport.generated_at, i18n.language)],
  ];
  return (
    <header className="space-y-5 bg-brand px-5 py-6 text-white sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-white/80">MSME360 {t('passport.title')}</p>
          <p className="text-xl font-semibold break-words sm:text-2xl">{profile.business_name}</p>
          <p className="text-sm text-white/80">
            {profile.industry}, {profile.business_type}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {profile.is_fictional && <StatusBadge tone="warn">Fictional demo data</StatusBadge>}
          <StatusBadge tone={STATUS_TONES[passport.profile_status.code]}>
            {passport.profile_status.label}
          </StatusBadge>
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-white/80">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}

function HealthOverview({ passport }: { passport: CreditPassport }) {
  const { t } = useTranslation();
  const health = passport.financial_health;
  const range = health.score_range;
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
      <ScoreGauge
        score={health.overall_score}
        max={health.score_scale.max}
        category={health.category}
      />
      <div className="w-full min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={categoryTone(health.category.code)}>{health.category.label}</StatusBadge>
          <span className="text-xs text-ink-muted">
            Confidence: {formatEnumLabel(health.confidence)}
          </span>
        </div>
        <p className="text-sm leading-relaxed text-ink-muted">{health.summary}</p>
        {range && range.lowest !== range.highest && (
          <p className="text-xs font-medium text-ink">
            Possible range once records are complete: {range.lowest} to {range.highest}
          </p>
        )}
        <div className="rounded-lg border border-border bg-canvas px-4 py-3">
          <p className="text-xs font-semibold text-ink">{t('passport.notRating')}</p>
          <p className="text-xs text-ink-muted">{passport.disclaimer}</p>
        </div>
      </div>
    </div>
  );
}

function PassportDocument({
  passport,
  documentRef,
}: {
  passport: CreditPassport;
  documentRef: Ref<HTMLElement>;
}) {
  const { t } = useTranslation();
  const health = passport.financial_health;
  const summary = passport.financial_summary;
  const period = `${formatDate(summary.date_from)} to ${formatDate(summary.date_to)}`;
  return (
    <article
      ref={documentRef}
      aria-label={`${t('passport.title')}: ${passport.business_profile.business_name}`}
      className="overflow-hidden rounded-xl border border-border bg-surface print:overflow-visible print:rounded-none print:border-0"
    >
      <Cover passport={passport} />
      <PassportSection id="profile" number={1} title={t('passport.profile')}>
        <BusinessProfile passport={passport} />
      </PassportSection>
      <PassportSection
        id="health"
        number={2}
        title={t('passport.health')}
        note="Taken as it is from the Financial Health page"
      >
        <HealthOverview passport={passport} />
      </PassportSection>
      <PassportSection
        id="performance"
        number={3}
        title={t('passport.performance')}
        note={`${period}. Balances as of ${formatDate(summary.balances_as_of)}`}
      >
        <FinancialPerformance passport={passport} />
      </PassportSection>
      <PassportSection
        id="breakdown"
        number={4}
        title={t('passport.breakdown')}
        note="Points from each component add up to the overall score"
      >
        <div className="space-y-3">
          {health.components.map((component) => (
            <ComponentRow key={component.key} component={component} currency={health.currency} />
          ))}
        </div>
      </PassportSection>
      <PassportSection
        id="evidence"
        number={5}
        title={t('passport.evidence')}
        note="Totals from the business records. Customer, supplier and lender names are left out"
      >
        <Evidence passport={passport} />
      </PassportSection>
      <PassportSection
        id="strengths"
        number={6}
        title={t('passport.strengths')}
        note="Fixed rules checked against the records. These are not predictions"
      >
        <StrengthsAndRisks passport={passport} />
      </PassportSection>
      <PassportSection
        id="roadmap"
        number={7}
        title={t('passport.roadmap')}
        note="Most important first. Following a step does not guarantee a higher score"
      >
        <RoadmapList health={health} links={ROADMAP_LINKS} />
      </PassportSection>
      <PassportSection
        id="completeness"
        number={8}
        title={t('passport.completeness')}
        note="What the passport is based on and what is missing"
      >
        <DataReliabilityDetails health={health} />
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-ink">Limitations</h3>
          <ul className="list-disc space-y-1 pl-4 text-xs text-ink-muted">
            {health.limitations.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      </PassportSection>
      <footer className="border-t border-border bg-canvas px-5 py-4 text-xs text-ink-muted sm:px-8">
        <p>{passport.disclaimer}</p>
        {passport.business_profile.is_fictional && (
          <p className="mt-1 font-medium text-warn">
            This business and all its figures are fictional demo data.
          </p>
        )}
      </footer>
    </article>
  );
}

export function CreditPassportPage() {
  const { t } = useTranslation();
  const { isDemoMode } = useAuth();
  const { selectedBusinessId } = useBusiness();
  const query = useCreditPassportQuery(selectedBusinessId);
  const passport = query.data;
  const { documentRef, print } = usePrintPassport(passport?.business_profile.business_name);

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<ShieldCheck className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const counts = passport?.financial_health.data_completeness;
  const hasNoRecords = counts && counts.records_checked === 0 && counts.loans === 0;

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title={t('passport.title')}
          subtitle={t('passport.subtitle')}
          actions={
            !isDemoMode && (
              <>
                <Button size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  {t('passport.refresh')}
                </Button>
                {passport && !hasNoRecords && (
                  <Button size="sm" variant="primary" onClick={print}>
                    <Printer className="h-3.5 w-3.5" />
                    {t('passport.print')}
                  </Button>
                )}
              </>
            )
          }
        />
      </div>

      {isDemoMode ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title="Not available in demo mode"
          body="The passport is built on the server from real records. Sign in to see it."
        />
      ) : query.isLoading ? (
        <Card>
          <CardBody role="status" aria-label="Loading credit passport">
            <LoadingSkeleton lines={10} />
          </CardBody>
        </Card>
      ) : query.error ? (
        <ErrorState error={query.error as Error} onRetry={() => void query.refetch()} />
      ) : !passport ? null : hasNoRecords ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title="No financial records yet"
          body="Add or import transactions, invoices or loans to build the credit passport."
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
        <PassportDocument passport={passport} documentRef={documentRef} />
      )}
    </div>
  );
}
