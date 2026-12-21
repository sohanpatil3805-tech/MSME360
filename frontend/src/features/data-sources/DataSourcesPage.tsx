import { useState, type FormEvent } from 'react';
import { Database, Info, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FinancialTable, type FinancialColumn } from '../../components/ui/FinancialTable';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, toneForStatus } from '../../components/ui/StatusBadge';
import { useBusiness } from '../../hooks/useBusiness';
import { useBusinessMutations, useDataSourcesQuery } from '../../hooks/useQueries';
import {
  DATA_SOURCE_TYPES,
  type DataSourceType,
  type FinancialDataSource,
} from '../../types/api';
import { formatEnumLabel, formatTimestamp } from '../../utils/format';

export function DataSourcesPage() {
  const { t, i18n } = useTranslation();
  const { selectedBusinessId } = useBusiness();
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);

  const [sourceType, setSourceType] = useState<DataSourceType>('BANK_STATEMENT');
  const [filename, setFilename] = useState('');
  const [storageRef, setStorageRef] = useState('');
  const [periodLabel, setPeriodLabel] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');

  const dsQuery = useDataSourcesQuery(selectedBusinessId, page);
  const { createDataSource } = useBusinessMutations(selectedBusinessId);

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<Database className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await createDataSource.mutateAsync({
      source_type: sourceType,
      original_filename: filename.trim(),
      file_storage_ref: storageRef.trim(),
      reporting_period_label: periodLabel.trim(),
      reporting_period_start: periodStart || null,
      reporting_period_end: periodEnd || null,
    });
    setModalOpen(false);
    setFilename('');
    setStorageRef('');
    setPeriodLabel('');
  };

  const columns: FinancialColumn<FinancialDataSource>[] = [
    { key: 'filename', header: 'Filename', render: (ds) => <span className="font-medium">{ds.original_filename}</span> },
    { key: 'type', header: 'Source Type', render: (ds) => <span>{formatEnumLabel(ds.source_type)}</span> },
    {
      key: 'period',
      header: 'Reporting Period',
      render: (ds) => (
        <span className="text-ink-muted">
          {ds.reporting_period_label ||
            (ds.reporting_period_start && ds.reporting_period_end
              ? `${ds.reporting_period_start} → ${ds.reporting_period_end}`
              : '—')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Processing Status',
      render: (ds) => (
        <StatusBadge tone={toneForStatus(ds.processing_status)}>
          {formatEnumLabel(ds.processing_status)}
        </StatusBadge>
      ),
    },
    {
      key: 'uploaded_at',
      header: 'Registered At',
      render: (ds) => (
        <span className="text-ink-subtle">{formatTimestamp(ds.uploaded_at, i18n.language)}</span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('records.dataSources.title')}
        subtitle={t('records.dataSources.subtitle')}
        actions={
          <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            {t('records.dataSources.add')}
          </Button>
        }
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-brand/25 bg-brand-soft/50 px-4 py-3 text-xs text-brand">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Phase 3 registers private document metadata only (`file_storage_ref` rejects public URLs).
          Multipart binary file ingestion and OCR parsing arrive in Phase 4.
        </p>
      </div>

      <FinancialTable
        columns={columns}
        rows={dsQuery.data?.items ?? []}
        rowKey={(d) => d.id}
        isLoading={dsQuery.isLoading}
        error={dsQuery.error}
        onRetry={() => void dsQuery.refetch()}
        pagination={dsQuery.data?.pagination}
        onPageChange={setPage}
        emptyTitle="No data sources registered"
        emptyBody="Register metadata references for bank statements, sales logs, or invoice archives."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t('records.dataSources.add')}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {createDataSource.error && <ErrorState error={createDataSource.error as Error} />}
          <FormField id="ds-type" label="Source type" required>
            <select
              id="ds-type"
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as DataSourceType)}
              className={INPUT_CLASSES}
            >
              {DATA_SOURCE_TYPES.map((item) => (
                <option key={item} value={item}>
                  {formatEnumLabel(item)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="ds-filename" label="Original filename" required>
            <input
              id="ds-filename"
              type="text"
              required
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className={INPUT_CLASSES}
              placeholder="bank-statement-q3.csv"
            />
          </FormField>
          <FormField
            id="ds-ref"
            label="Private storage key / reference"
            required
            hint="Public http:// or https:// URLs are rejected by the backend."
          >
            <input
              id="ds-ref"
              type="text"
              required
              value={storageRef}
              onChange={(e) => setStorageRef(e.target.value)}
              className={`${INPUT_CLASSES} font-mono`}
              placeholder="private-vault/business/bank-statement-q3.csv"
            />
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField id="ds-label" label="Period label">
              <input
                id="ds-label"
                type="text"
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                className={INPUT_CLASSES}
                placeholder="FY2026 Q3"
              />
            </FormField>
            <FormField id="ds-start" label="Period start">
              <input
                id="ds-start"
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
            <FormField id="ds-end" label="Period end">
              <input
                id="ds-end"
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={createDataSource.isPending}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
