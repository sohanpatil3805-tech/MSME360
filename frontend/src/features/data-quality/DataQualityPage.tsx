import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  getQualitySummary,
  getReconciliationSummary,
  listQualityFindings,
  runQualityAnalysis,
  updateQualityFinding,
  type FindingCategory,
  type FindingReviewStatus,
  type FindingSeverity,
  type QualityFinding,
} from '../../api/quality';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FinancialTable, type FinancialColumn } from '../../components/ui/FinancialTable';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { SearchInput } from '../../components/ui/SearchInput';
import { StatusBadge, type StatusTone } from '../../components/ui/StatusBadge';
import { SummaryStatStrip } from '../../components/ui/SummaryStatStrip';
import { useBusiness } from '../../hooks/useBusiness';
import { formatEnumLabel, formatTimestamp } from '../../utils/format';

function severityTone(sev: FindingSeverity): StatusTone {
  if (sev === 'ERROR') return 'danger';
  if (sev === 'WARNING') return 'warn';
  return 'brand';
}

function reviewTone(status: FindingReviewStatus): StatusTone {
  if (status === 'RESOLVED' || status === 'NOT_A_DUPLICATE' || status === 'REVIEWED') {
    return 'positive';
  }
  if (status === 'CONFIRMED_DUPLICATE') return 'danger';
  if (status === 'NEEDS_REVIEW') return 'warn';
  return 'neutral';
}

const DIMENSION_LABELS: Array<{ key: keyof QualityDimensionsKeys; label: string }> = [
  { key: 'completeness', label: 'Completeness' },
  { key: 'consistency', label: 'Consistency' },
  { key: 'uniqueness', label: 'Uniqueness' },
  { key: 'relationship_accuracy', label: 'Relationship Accuracy' },
  { key: 'reconciliation_status', label: 'Reconciliation Status' },
];

type QualityDimensionsKeys = {
  completeness: number | null;
  consistency: number | null;
  uniqueness: number | null;
  relationship_accuracy: number | null;
  reconciliation_status: number | null;
};

export function DataQualityPage() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { selectedBusiness, selectedBusinessId } = useBusiness();

  const [tab, setTab] = useState<'ALL' | FindingCategory>('ALL');
  const [severityFilter, setSeverityFilter] = useState<FindingSeverity | ''>('');
  const [statusFilter, setStatusFilter] = useState<FindingReviewStatus | ''>('');
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedFinding, setSelectedFinding] = useState<QualityFinding | null>(null);
  const [reviewStatus, setReviewStatus] = useState<FindingReviewStatus>('REVIEWED');
  const [resolutionNote, setResolutionNote] = useState('');

  const summaryQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'quality-summary'],
    queryFn: ({ signal }) => getQualitySummary(selectedBusinessId!, signal),
    enabled: Boolean(selectedBusinessId),
  });

  const reconQuery = useQuery({
    queryKey: ['business', selectedBusinessId, 'reconciliation-summary'],
    queryFn: ({ signal }) => getReconciliationSummary(selectedBusinessId!, signal),
    enabled: Boolean(selectedBusinessId),
  });

  const findingsQuery = useQuery({
    queryKey: [
      'business',
      selectedBusinessId,
      'quality-findings',
      tab,
      severityFilter,
      statusFilter,
      searchTerm,
    ],
    queryFn: ({ signal }) =>
      listQualityFindings(
        selectedBusinessId!,
        {
          category: tab === 'ALL' ? '' : tab,
          severity: severityFilter,
          status: statusFilter,
          search: searchTerm.trim() || undefined,
        },
        signal,
      ),
    enabled: Boolean(selectedBusinessId),
  });

  const analyseMutation = useMutation({
    mutationFn: () => runQualityAnalysis(selectedBusinessId!),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['business', selectedBusinessId, 'quality-summary'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['business', selectedBusinessId, 'reconciliation-summary'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['business', selectedBusinessId, 'quality-findings'],
      });
    },
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: FindingReviewStatus; note: string }) =>
      updateQualityFinding(selectedBusinessId!, id, { status, resolution_note: note }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['business', selectedBusinessId, 'quality-findings'],
      });
      setSelectedFinding(null);
    },
  });

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<ShieldCheck className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const summary = summaryQuery.data;
  const recon = reconQuery.data;

  const openFinding = (finding: QualityFinding) => {
    setSelectedFinding(finding);
    setReviewStatus(
      finding.category === 'DUPLICATE' ? 'NOT_A_DUPLICATE' : 'REVIEWED',
    );
    setResolutionNote(finding.resolution_note || '');
  };

  const handleSaveReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFinding) return;
    await reviewMutation.mutateAsync({
      id: selectedFinding.id,
      status: reviewStatus,
      note: resolutionNote,
    });
  };

  const columns: FinancialColumn<QualityFinding>[] = [
    {
      key: 'severity',
      header: 'Severity',
      render: (f) => <StatusBadge tone={severityTone(f.severity)}>{f.severity}</StatusBadge>,
    },
    {
      key: 'type',
      header: 'Finding Type',
      render: (f) => (
        <div>
          <p className="font-medium text-ink">{formatEnumLabel(f.finding_type)}</p>
          <p className="text-[10px] text-ink-subtle">{f.category}</p>
        </div>
      ),
    },
    {
      key: 'entity',
      header: 'Affected Record',
      render: (f) => (
        <div className="max-w-[200px]">
          <p className="truncate font-medium text-ink">{f.entity_label}</p>
          <p className="font-mono text-[10px] text-ink-subtle">
            {f.entity_type} · {f.field}
          </p>
        </div>
      ),
    },
    {
      key: 'explanation',
      header: 'Explanation',
      render: (f) => (
        <p className="max-w-[280px] truncate text-ink-muted" title={f.explanation}>
          {f.explanation}
        </p>
      ),
    },
    {
      key: 'status',
      header: 'Review Status',
      render: (f) => (
        <StatusBadge tone={reviewTone(f.status)}>{formatEnumLabel(f.status)}</StatusBadge>
      ),
    },
  ];

  const dupOriginal = (selectedFinding?.details?.original ?? null) as Record<string, string> | null;
  const dupCandidate = (selectedFinding?.details?.duplicate ?? null) as Record<string, string> | null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial Data Quality & Reconciliation"
        subtitle={`Verify completeness, detect duplicates, and reconcile invoices for ${selectedBusiness?.business_name || 'your business'}.`}
        actions={
          <Button
            variant="primary"
            size="sm"
            onClick={() => analyseMutation.mutate()}
            disabled={analyseMutation.isPending}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${analyseMutation.isPending ? 'animate-spin' : ''}`} />
            {analyseMutation.isPending ? 'Analysing…' : 'Re-run Analysis'}
          </Button>
        }
      />

      {summaryQuery.error && (
        <ErrorState error={summaryQuery.error as Error} onRetry={() => void summaryQuery.refetch()} />
      )}

      {/* Overall Score & Dimension Breakdown */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-brand" />
            <div>
              <h3 className="text-sm font-semibold text-ink">Data Quality Score</h3>
              <p className="text-xs text-ink-subtle">
                {summary?.last_analysed_at
                  ? `Last analysed: ${formatTimestamp(summary.last_analysed_at, i18n.language)}`
                  : 'Weighted across 5 verifiable accounting dimensions'}
              </p>
            </div>
          </div>
          {summary && summary.overall_score !== null ? (
            <div className="text-right">
              <span className="text-2xl font-bold text-ink tabular-nums">
                {summary.overall_score}
              </span>
              <span className="text-xs text-ink-subtle"> / 100</span>
            </div>
          ) : (
            <StatusBadge tone="neutral">Unavailable</StatusBadge>
          )}
        </CardHeader>
        <CardBody>
          {summaryQuery.isLoading ? (
            <LoadingSkeleton lines={3} />
          ) : !summary || summary.overall_score === null ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="Score unavailable — no financial records yet"
              body="Add transactions or invoices to compute completeness, consistency, uniqueness, and reconciliation scores."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {DIMENSION_LABELS.map(({ key, label }) => {
                const score = summary.dimensions[key];
                const weight = Math.round((summary.weights[key] ?? 0) * 100);
                return (
                  <div key={key} className="rounded-lg border border-border bg-canvas/60 p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-ink-muted">{label}</span>
                      <span className="text-ink-subtle">{weight}%</span>
                    </div>
                    <p className="mt-1 text-lg font-semibold text-ink tabular-nums">
                      {score !== null ? `${score}%` : '—'}
                    </p>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${score ?? 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>

      {summary && (
        <SummaryStatStrip
          items={[
            {
              label: 'Records Analysed',
              value: summary.total_records_analysed,
              sublabel: `${summary.transactions_analysed} txns · ${summary.invoices_analysed} invoices`,
            },
            {
              label: 'Valid / Review Needed',
              value: `${summary.valid_records} / ${summary.records_requiring_review}`,
              tone: summary.records_with_errors > 0 ? 'danger' : 'positive',
            },
            {
              label: 'Potential Duplicates',
              value: summary.potential_duplicates,
              sublabel: `${summary.exact_duplicates} exact · ${summary.probable_duplicates} probable`,
              tone: summary.potential_duplicates > 0 ? 'warn' : 'positive',
            },
            {
              label: 'Unreconciled Invoices',
              value: recon?.mismatched_invoices ?? summary.unreconciled_invoices,
              sublabel: `${summary.missing_or_incomplete} incomplete fields`,
              tone: (recon?.mismatched_invoices ?? 0) > 0 ? 'danger' : 'default',
            },
          ]}
        />
      )}

      {/* Tabs & Filters */}
      <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap gap-2">
          {([
            ['ALL', 'All Findings'],
            ['DUPLICATE', 'Duplicates'],
            ['RECONCILIATION', 'Invoice Reconciliation'],
            ['QUALITY', 'Completeness & Consistency'],
          ] as const).map(([key, label]) => (
            <Button
              key={key}
              variant={tab === key ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setTab(key)}
            >
              {label}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Search findings, record, or explanation…"
            ariaLabel="Search data quality findings"
          />
          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as FindingSeverity | '')}
            className={INPUT_CLASSES}
          >
            <option value="">All Severities</option>
            <option value="ERROR">Error</option>
            <option value="WARNING">Warning</option>
            <option value="INFO">Information</option>
          </select>
          <select
            aria-label="Filter by review status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as FindingReviewStatus | '')}
            className={INPUT_CLASSES}
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="NEEDS_REVIEW">Needs Review</option>
            <option value="CONFIRMED_DUPLICATE">Confirmed Duplicate</option>
            <option value="NOT_A_DUPLICATE">Not a Duplicate</option>
            <option value="REVIEWED">Reviewed</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </div>
      </div>

      <FinancialTable
        columns={columns}
        rows={findingsQuery.data ?? []}
        rowKey={(f) => f.id}
        isLoading={findingsQuery.isLoading}
        error={findingsQuery.error as Error | null}
        onRetry={() => void findingsQuery.refetch()}
        onRowClick={openFinding}
        emptyTitle="No data quality findings"
        emptyBody="No errors, duplicates, or reconciliation mismatches match the active filters."
      />

      {/* Finding Detail & Review Modal */}
      <Modal
        open={Boolean(selectedFinding)}
        onClose={() => setSelectedFinding(null)}
        title={selectedFinding ? formatEnumLabel(selectedFinding.finding_type) : 'Finding'}
        subtitle={selectedFinding?.entity_label}
        maxWidthClass="max-w-2xl"
      >
        {selectedFinding && (
          <form onSubmit={handleSaveReview} className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={severityTone(selectedFinding.severity)}>
                {selectedFinding.severity}
              </StatusBadge>
              <StatusBadge tone={reviewTone(selectedFinding.status)}>
                {formatEnumLabel(selectedFinding.status)}
              </StatusBadge>
              <span className="font-mono text-ink-subtle">
                {selectedFinding.entity_type} · {selectedFinding.field}
              </span>
            </div>

            <div className="space-y-2 rounded-lg border border-border bg-canvas/60 p-3.5">
              <p className="font-medium text-ink">{selectedFinding.explanation}</p>
              <p className="text-ink-muted">
                <strong>Recommended action:</strong> {selectedFinding.recommended_action}
              </p>
              {selectedFinding.entity_type === 'Invoice' && (
                <Link to="/invoices" className="inline-block font-medium text-brand hover:underline">
                  Open Invoices Workspace
                </Link>
              )}
              {selectedFinding.entity_type === 'FinancialTransaction' && (
                <Link to="/transactions" className="inline-block font-medium text-brand hover:underline">
                  Open Transactions Workspace
                </Link>
              )}
            </div>

            {/* Side-by-side duplicate comparison */}
            {dupOriginal && dupCandidate && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { label: 'Original Record', row: dupOriginal },
                  { label: 'Suspected Duplicate', row: dupCandidate },
                ].map(({ label, row }) => (
                  <div key={label} className="rounded-lg border border-border p-3">
                    <p className="mb-1.5 font-semibold text-ink">{label}</p>
                    <dl className="space-y-1 text-[11px]">
                      <div>
                        <dt className="inline text-ink-subtle">Date: </dt>
                        <dd className="inline font-medium text-ink">{row.transaction_date}</dd>
                      </div>
                      <div>
                        <dt className="inline text-ink-subtle">Amount: </dt>
                        <dd className="inline font-mono text-ink">
                          {row.amount} {row.currency} ({row.direction})
                        </dd>
                      </div>
                      <div>
                        <dt className="inline text-ink-subtle">Ref: </dt>
                        <dd className="inline font-mono text-ink">{row.external_reference || '—'}</dd>
                      </div>
                      <div>
                        <dt className="inline text-ink-subtle">Description: </dt>
                        <dd className="inline text-ink">{row.description || '—'}</dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>
            )}

            <FormField id="dq-status" label="Review Decision" required>
              <select
                id="dq-status"
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value as FindingReviewStatus)}
                className={INPUT_CLASSES}
              >
                {selectedFinding.category === 'DUPLICATE' ? (
                  <>
                    <option value="CONFIRMED_DUPLICATE">Confirmed Duplicate</option>
                    <option value="NOT_A_DUPLICATE">Not a Duplicate</option>
                    <option value="NEEDS_REVIEW">Requires Further Review</option>
                  </>
                ) : (
                  <>
                    <option value="REVIEWED">Reviewed</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="NEEDS_REVIEW">Requires Further Review</option>
                  </>
                )}
              </select>
            </FormField>

            <FormField id="dq-note" label="Resolution / Review Note">
              <textarea
                id="dq-note"
                rows={2}
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                className={INPUT_CLASSES}
                placeholder="Document your verification note…"
              />
            </FormField>

            {reviewMutation.error && <ErrorState error={reviewMutation.error as Error} />}

            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button type="button" variant="secondary" onClick={() => setSelectedFinding(null)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" disabled={reviewMutation.isPending}>
                {reviewMutation.isPending ? 'Saving…' : 'Save Review'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
