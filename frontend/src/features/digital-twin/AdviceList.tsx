import type { GrowthAdvice, GrowthAdvisorData } from '../../api/digitalTwin';
import { ErrorState } from '../../components/ui/ErrorState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatEnumLabel } from '../../utils/format';
import { rescueTone } from '../business-stress/helpers';
import { Section } from '../business-stress/shared';
import { EvidenceList } from '../financial-health/HealthSections';
import { formatEvidence } from '../financial-health/helpers';

export function AdviceList({ items, currency }: { items: GrowthAdvice[]; currency: string }) {
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li
          key={item.code}
          aria-label={item.title}
          className="space-y-2 rounded-lg border border-border p-4 text-xs text-ink-muted"
        >
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={rescueTone(item.priority)}>
              {formatEnumLabel(item.priority)} priority
            </StatusBadge>
            <span className="text-ink-subtle">{formatEnumLabel(item.area)}</span>
          </div>
          <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
          <p>{item.description}</p>
          <p>
            <span className="font-medium text-ink">What to do: </span>
            {item.suggested_action}
          </p>
          <p>
            <span className="font-medium text-ink">{item.metric.label}: </span>
            {formatEvidence(item.metric, currency)}
          </p>
          <details>
            <summary className="cursor-pointer font-medium text-ink">Reason and evidence</summary>
            <div className="mt-2 space-y-2">
              <p>{item.reason}</p>
              <EvidenceList items={item.evidence} currency={currency} />
              <p>{item.expected_direction}</p>
              <p>Data confidence: {formatEnumLabel(item.confidence)}</p>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

interface GrowthAdvisorProps {
  query: {
    data: GrowthAdvisorData | undefined;
    error: Error | null;
    isLoading: boolean;
    refetch: () => unknown;
  };
}

export function GrowthAdvisor({ query }: GrowthAdvisorProps) {
  const { data } = query;
  return (
    <Section
      title="Growth Advisor"
      subtitle="Based on your real records, not on the scenario above. Results are not guaranteed."
    >
      {query.isLoading && (
        <div role="status" aria-label="Loading Growth Advisor">
          <LoadingSkeleton lines={5} />
        </div>
      )}
      {query.error && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section aria-label="Growth opportunities">
            <h3 className="mb-3 text-sm font-semibold text-ink">Opportunities</h3>
            {data.opportunities.length > 0 ? (
              <AdviceList items={data.opportunities} currency={data.currency} />
            ) : (
              <p className="text-xs text-ink-muted">
                The records do not show a clear growth opportunity yet.
              </p>
            )}
          </section>
          <section aria-label="Warnings to solve first">
            <h3 className="mb-3 text-sm font-semibold text-ink">Solve these first</h3>
            {data.warnings.length > 0 ? (
              <AdviceList items={data.warnings} currency={data.currency} />
            ) : (
              <p className="text-xs text-ink-muted">No warning stands in the way of growth.</p>
            )}
          </section>
        </div>
      )}
    </Section>
  );
}
