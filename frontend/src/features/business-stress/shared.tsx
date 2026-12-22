import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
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
import { formatDate, formatTimestamp } from '../../utils/format';

interface AssessedData {
  has_records: boolean;
  assessment_period: { date_from: string; date_to: string; balances_as_of: string };
  data_quality: { score: number | null; months_recorded: number; months_expected: number };
  limitations: string[];
  calculated_at: string;
}

interface StressPageProps<T extends AssessedData> {
  title: string;
  subtitle: string;
  icon: ReactNode;
  query: {
    data: T | undefined;
    error: Error | null;
    isLoading: boolean;
    isFetching: boolean;
    refetch: () => unknown;
  };
  children: (data: T) => ReactNode;
}

/** Header, loading, error and empty states that both pages share. */
export function StressPage<T extends AssessedData>({
  title,
  subtitle,
  icon,
  query,
  children,
}: StressPageProps<T>) {
  const { t } = useTranslation();
  const { isDemoMode } = useAuth();
  const { selectedBusiness, selectedBusinessId } = useBusiness();

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={icon}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  let content: ReactNode = null;
  if (isDemoMode) {
    content = (
      <EmptyState
        icon={icon}
        title="Not available in demo mode"
        body="The results are calculated on the server from real records. Sign in to see them."
      />
    );
  } else if (query.isLoading) {
    content = (
      <Card>
        <CardBody role="status" aria-label={`Loading ${title}`}>
          <LoadingSkeleton lines={8} />
        </CardBody>
      </Card>
    );
  } else if (query.error) {
    content = <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  } else if (query.data && !query.data.has_records) {
    content = (
      <EmptyState
        icon={icon}
        title="No financial records yet"
        body="Add or import transactions and invoices to use this page. Trends need 6 months in a row."
        action={
          <Link to={ROUTES.DATA_SOURCES} className="text-sm font-medium text-brand hover:underline">
            Import records
          </Link>
        }
      />
    );
  } else if (query.data) {
    content = (
      <>
        {children(query.data)}
        <Basis data={query.data} />
      </>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        badge={
          selectedBusiness?.business_code?.startsWith('DEMO-') ? (
            <StatusBadge tone="warn">Fictional demo data</StatusBadge>
          ) : undefined
        }
        title={title}
        subtitle={subtitle}
        actions={
          !isDemoMode && (
            <Button size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
              <RefreshCw className="h-3.5 w-3.5" />
              Recalculate
            </Button>
          )
        }
      />
      {content}
    </div>
  );
}

export function Section({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card role="region" aria-label={title}>
      <CardHeader>
        <div>
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {subtitle && <p className="text-xs text-ink-subtle">{subtitle}</p>}
        </div>
        {actions}
      </CardHeader>
      <CardBody>{children}</CardBody>
    </Card>
  );
}

function Basis({ data }: { data: AssessedData }) {
  const { i18n } = useTranslation();
  const period = data.assessment_period;
  const quality = data.data_quality;
  const facts = [
    [
      'Transactions from',
      `${formatDate(period.date_from, i18n.language)} to ${formatDate(period.date_to, i18n.language)}`,
    ],
    ['Balances as of', formatDate(period.balances_as_of, i18n.language)],
    ['Months with records', `${quality.months_recorded} of ${quality.months_expected}`],
    ['Data quality', quality.score === null ? 'Not available' : `${quality.score} out of 100`],
    ['Calculated', formatTimestamp(data.calculated_at, i18n.language)],
  ];
  return (
    <Section title="Data Used and Limitations">
      <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-ink-subtle">{label}</dt>
            <dd className="font-medium text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <ul className="mt-4 list-disc space-y-1.5 pl-4 text-xs text-ink-muted">
        {data.limitations.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </Section>
  );
}
