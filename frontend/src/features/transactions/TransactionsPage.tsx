import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { CurrencyDisplay } from '../../components/ui/CurrencyDisplay';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FinancialTable, type FinancialColumn } from '../../components/ui/FinancialTable';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, toneForStatus } from '../../components/ui/StatusBadge';
import { useBusiness } from '../../hooks/useBusiness';
import { useBusinessMutations, useTransactionsQuery } from '../../hooks/useQueries';
import {
  TRANSACTION_TYPES,
  type FinancialTransaction,
  type ReconciliationStatus,
  type TransactionDirection,
  type TransactionType,
} from '../../types/api';
import { formatDate, formatEnumLabel, getTodayIsoDate } from '../../utils/format';

export function TransactionsPage() {
  const { t, i18n } = useTranslation();
  const { selectedBusiness, selectedBusinessId } = useBusiness();

  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<TransactionType | ''>('');
  const [directionFilter, setDirectionFilter] = useState<TransactionDirection | ''>('');
  const [reconFilter, setReconFilter] = useState<ReconciliationStatus | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinancialTransaction | null>(null);
  const [selectedTx, setSelectedTx] = useState<FinancialTransaction | null>(null);

  // Form state
  const [txDate, setTxDate] = useState(getTodayIsoDate());
  const [txType, setTxType] = useState<TransactionType>('SALES');
  const [direction, setDirection] = useState<TransactionDirection>('CREDIT');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('OPERATING');
  const [counterparty, setCounterparty] = useState('');
  const [description, setDescription] = useState('');
  const [extRef, setExtRef] = useState('');

  const txQuery = useTransactionsQuery(selectedBusinessId, {
    page,
    page_size: 25,
    transaction_type: typeFilter,
    direction: directionFilter,
    reconciliation_status: reconFilter,
    date_from: dateFrom,
    date_to: dateTo,
  });
  const { createTransaction, updateTransaction } = useBusinessMutations(selectedBusinessId);

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<Plus className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const openCreateModal = () => {
    setEditingTx(null);
    setTxDate(getTodayIsoDate());
    setTxType('SALES');
    setDirection('CREDIT');
    setAmount('');
    setCategory('OPERATING');
    setCounterparty('');
    setDescription('');
    setExtRef('');
    setModalOpen(true);
  };

  const openEditModal = (tx: FinancialTransaction) => {
    setEditingTx(tx);
    setTxDate(tx.transaction_date);
    setTxType(tx.transaction_type);
    setDirection(tx.direction);
    setAmount(tx.amount);
    setCategory(tx.category);
    setCounterparty(tx.counterparty);
    setDescription(tx.description);
    setExtRef(tx.external_reference);
    setSelectedTx(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      transaction_date: txDate,
      transaction_type: txType,
      direction,
      amount: amount.trim(),
      currency: selectedBusiness?.preferred_currency || 'INR',
      category: category.trim() || 'UNCATEGORIZED',
      counterparty: counterparty.trim(),
      description: description.trim(),
      external_reference: extRef.trim(),
    };

    if (editingTx) {
      await updateTransaction.mutateAsync({ id: editingTx.id, payload });
    } else {
      await createTransaction.mutateAsync(payload);
    }
    setModalOpen(false);
  };

  const columns: FinancialColumn<FinancialTransaction>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (tx) => (
        <span className="whitespace-nowrap text-ink-muted">
          {formatDate(tx.transaction_date, i18n.language)}
        </span>
      ),
    },
    {
      key: 'description',
      header: 'Description',
      render: (tx) => (
        <div className="max-w-[240px]">
          <p className="truncate font-medium text-ink">
            {tx.description || formatEnumLabel(tx.transaction_type)}
          </p>
          {tx.external_reference && (
            <p className="font-mono text-[10px] text-ink-subtle">Ref: {tx.external_reference}</p>
          )}
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (tx) => <span className="font-mono text-[11px] text-ink-muted">{tx.category}</span>,
    },
    {
      key: 'counterparty',
      header: 'Counterparty',
      render: (tx) => <span className="text-ink-muted">{tx.counterparty || '—'}</span>,
    },
    {
      key: 'direction',
      header: 'Direction',
      render: (tx) => <StatusBadge tone={toneForStatus(tx.direction)}>{tx.direction}</StatusBadge>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (tx) => (
        <CurrencyDisplay amount={tx.amount} currency={tx.currency} className="font-semibold" />
      ),
    },
    {
      key: 'recon',
      header: 'Reconciliation',
      render: (tx) => (
        <StatusBadge tone={toneForStatus(tx.reconciliation_status)}>
          {formatEnumLabel(tx.reconciliation_status)}
        </StatusBadge>
      ),
    },
  ];

  const activeError = (createTransaction.error || updateTransaction.error) as Error | null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('records.transactions.title')}
        subtitle={t('records.transactions.subtitle')}
        actions={
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            {t('records.transactions.add')}
          </Button>
        }
      />

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5">
        <select
          aria-label="Filter by transaction type"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as TransactionType | '');
            setPage(1);
          }}
          className={INPUT_CLASSES}
        >
          <option value="">All Types</option>
          {TRANSACTION_TYPES.map((item) => (
            <option key={item} value={item}>
              {formatEnumLabel(item)}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by direction"
          value={directionFilter}
          onChange={(e) => {
            setDirectionFilter(e.target.value as TransactionDirection | '');
            setPage(1);
          }}
          className={INPUT_CLASSES}
        >
          <option value="">All Directions</option>
          <option value="CREDIT">Credit (Inflow)</option>
          <option value="DEBIT">Debit (Outflow)</option>
        </select>

        <select
          aria-label="Filter by reconciliation status"
          value={reconFilter}
          onChange={(e) => {
            setReconFilter(e.target.value as ReconciliationStatus | '');
            setPage(1);
          }}
          className={INPUT_CLASSES}
        >
          <option value="">All Reconciliation</option>
          <option value="UNRECONCILED">Unreconciled</option>
          <option value="PARTIALLY_RECONCILED">Partially Reconciled</option>
          <option value="RECONCILED">Reconciled</option>
          <option value="EXCLUDED">Excluded</option>
        </select>

        <input
          type="date"
          aria-label="Date from"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(1);
          }}
          className={INPUT_CLASSES}
        />

        <input
          type="date"
          aria-label="Date to"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            setPage(1);
          }}
          className={INPUT_CLASSES}
        />
      </div>

      <FinancialTable
        columns={columns}
        rows={txQuery.data?.items ?? []}
        rowKey={(tx) => tx.id}
        isLoading={txQuery.isLoading}
        error={txQuery.error}
        onRetry={() => void txQuery.refetch()}
        pagination={txQuery.data?.pagination}
        onPageChange={setPage}
        onRowClick={(tx) => setSelectedTx(tx)}
        emptyTitle="No transactions recorded"
        emptyBody="Record your business inflows and outflows to populate ledger views and dashboard charts."
        emptyAction={
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="h-4 w-4" />
            {t('records.transactions.add')}
          </Button>
        }
      />

      {/* Detail Modal */}
      <Modal
        open={Boolean(selectedTx)}
        onClose={() => setSelectedTx(null)}
        title="Transaction Details"
        subtitle={selectedTx?.external_reference || selectedTx?.id}
      >
        {selectedTx && (
          <div className="space-y-4 text-xs">
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-ink-subtle">Date</dt>
                <dd className="font-medium text-ink">
                  {formatDate(selectedTx.transaction_date, i18n.language)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Amount</dt>
                <dd className="font-semibold text-ink">
                  <CurrencyDisplay amount={selectedTx.amount} currency={selectedTx.currency} />
                </dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Type / Direction</dt>
                <dd className="font-medium text-ink">
                  {formatEnumLabel(selectedTx.transaction_type)} ({selectedTx.direction})
                </dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Category</dt>
                <dd className="font-mono text-ink">{selectedTx.category}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-ink-subtle">Counterparty</dt>
                <dd className="text-ink">{selectedTx.counterparty || '—'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-ink-subtle">Description</dt>
                <dd className="text-ink">{selectedTx.description || '—'}</dd>
              </div>
            </dl>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button variant="secondary" size="sm" onClick={() => openEditModal(selectedTx)}>
                {t('common.edit')}
              </Button>
              <Button variant="primary" size="sm" onClick={() => setSelectedTx(null)}>
                {t('common.close')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTx ? 'Edit Transaction' : t('records.transactions.add')}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {activeError && <ErrorState error={activeError} />}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="tx-date" label="Transaction date" required>
              <input
                id="tx-date"
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>

            <FormField id="tx-amount" label="Amount" required>
              <input
                id="tx-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
                placeholder="15000.00"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="tx-type" label="Transaction type" required>
              <select
                id="tx-type"
                value={txType}
                onChange={(e) => setTxType(e.target.value as TransactionType)}
                className={INPUT_CLASSES}
              >
                {TRANSACTION_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {formatEnumLabel(item)}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField id="tx-direction" label="Direction" required>
              <select
                id="tx-direction"
                value={direction}
                onChange={(e) => setDirection(e.target.value as TransactionDirection)}
                className={INPUT_CLASSES}
              >
                <option value="CREDIT">Credit (Inflow)</option>
                <option value="DEBIT">Debit (Outflow)</option>
              </select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="tx-category" label="Category">
              <input
                id="tx-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>

            <FormField id="tx-counterparty" label="Counterparty">
              <input
                id="tx-counterparty"
                type="text"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
          </div>

          <FormField id="tx-ext-ref" label="External reference (UTR / Cheque #)">
            <input
              id="tx-ext-ref"
              type="text"
              value={extRef}
              onChange={(e) => setExtRef(e.target.value)}
              className={INPUT_CLASSES}
            />
          </FormField>

          <FormField id="tx-desc" label="Description">
            <input
              id="tx-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={INPUT_CLASSES}
            />
          </FormField>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={createTransaction.isPending || updateTransaction.isPending}
            >
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
