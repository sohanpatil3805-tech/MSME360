import { useMemo, useState, type FormEvent } from 'react';
import { Landmark, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { CurrencyDisplay } from '../../components/ui/CurrencyDisplay';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FinancialTable, type FinancialColumn } from '../../components/ui/FinancialTable';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { SearchInput } from '../../components/ui/SearchInput';
import { StatusBadge, toneForStatus } from '../../components/ui/StatusBadge';
import { SummaryStatStrip } from '../../components/ui/SummaryStatStrip';
import { useBusiness } from '../../hooks/useBusiness';
import { useBusinessMutations, useLoansQuery } from '../../hooks/useQueries';
import {
  LOAN_STATUSES,
  LOAN_TYPES,
  REPAYMENT_FREQUENCIES,
  type LoanLiability,
  type LoanStatus,
  type LoanType,
  type RepaymentFrequency,
} from '../../types/api';
import { formatCurrencyFull, parseDecimalDisplay } from '../../utils/currency';
import { formatDate, formatEnumLabel } from '../../utils/format';

export function LoansPage() {
  const { t, i18n } = useTranslation();
  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<LoanStatus | ''>('');

  const [modalOpen, setModalOpen] = useState(false);
  const [detailLoan, setDetailLoan] = useState<LoanLiability | null>(null);
  const [editingLoan, setEditingLoan] = useState<LoanLiability | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LoanLiability | null>(null);
  const [deleteError, setDeleteError] = useState<Error | null>(null);

  const [lenderName, setLenderName] = useState('');
  const [loanType, setLoanType] = useState<LoanType>('TERM_LOAN');
  const [principal, setPrincipal] = useState('');
  const [outstanding, setOutstanding] = useState('');
  const [interestRate, setInterestRate] = useState('');
  const [emi, setEmi] = useState('');
  const [frequency, setFrequency] = useState<RepaymentFrequency>('MONTHLY');
  const [startDate, setStartDate] = useState('');
  const [maturityDate, setMaturityDate] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [status, setStatus] = useState<LoanStatus>('ACTIVE');
  const [notes, setNotes] = useState('');

  const loansQuery = useLoansQuery(selectedBusinessId, {
    page,
    page_size: 25,
    search: searchTerm.trim() || undefined,
    loan_status: statusFilter || undefined,
  });
  const { createLoan, updateLoan, deleteLoan } = useBusinessMutations(selectedBusinessId);

  const rows = useMemo(() => loansQuery.data?.items ?? [], [loansQuery.data?.items]);
  const currency = selectedBusiness?.preferred_currency || 'INR';

  const summary = useMemo(() => {
    let totalPrincipal = 0;
    let totalOutstanding = 0;
    let overdueCount = 0;
    for (const l of rows) {
      totalPrincipal += parseDecimalDisplay(l.principal_amount);
      totalOutstanding += parseDecimalDisplay(l.outstanding_amount);
      if (l.loan_status === 'OVERDUE' || l.loan_status === 'DEFAULTED') overdueCount += 1;
    }
    return {
      count: loansQuery.data?.pagination?.count ?? rows.length,
      totalPrincipal,
      totalOutstanding,
      overdueCount,
    };
  }, [loansQuery.data?.pagination?.count, rows]);

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<Landmark className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const openCreate = () => {
    setEditingLoan(null);
    setLenderName('');
    setLoanType('TERM_LOAN');
    setPrincipal('');
    setOutstanding('');
    setInterestRate('');
    setEmi('');
    setFrequency('MONTHLY');
    setStartDate('');
    setMaturityDate('');
    setNextDate('');
    setStatus('ACTIVE');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (loan: LoanLiability) => {
    setEditingLoan(loan);
    setLenderName(loan.lender_name);
    setLoanType(loan.loan_type);
    setPrincipal(loan.principal_amount ?? '');
    setOutstanding(loan.outstanding_amount ?? '');
    setInterestRate(loan.interest_rate ?? '');
    setEmi(loan.emi_amount ?? '');
    setFrequency(loan.repayment_frequency);
    setStartDate(loan.start_date ?? '');
    setMaturityDate(loan.maturity_date ?? '');
    setNextDate(loan.next_payment_date ?? '');
    setStatus(loan.loan_status);
    setNotes(loan.notes);
    setDetailLoan(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      lender_name: lenderName.trim(),
      loan_type: loanType,
      principal_amount: principal.trim() ? principal.trim() : null,
      outstanding_amount: outstanding.trim() ? outstanding.trim() : null,
      interest_rate: interestRate.trim() ? interestRate.trim() : null,
      emi_amount: emi.trim() ? emi.trim() : null,
      repayment_frequency: frequency,
      currency,
      start_date: startDate || null,
      maturity_date: maturityDate || null,
      next_payment_date: nextDate || null,
      loan_status: status,
      notes: notes.trim(),
    };
    if (editingLoan) {
      await updateLoan.mutateAsync({ id: editingLoan.id, payload });
    } else {
      await createLoan.mutateAsync(payload);
    }
    setModalOpen(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteLoan.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      setDetailLoan(null);
    } catch (err) {
      setDeleteError(err as Error);
    }
  };

  const columns: FinancialColumn<LoanLiability>[] = [
    { key: 'lender', header: 'Lender', render: (l) => <span className="font-medium">{l.lender_name}</span> },
    { key: 'type', header: 'Loan Type', render: (l) => <span>{formatEnumLabel(l.loan_type)}</span> },
    {
      key: 'principal',
      header: 'Principal',
      align: 'right',
      render: (l) => <CurrencyDisplay amount={l.principal_amount} currency={l.currency} />,
    },
    {
      key: 'outstanding',
      header: 'Outstanding',
      align: 'right',
      render: (l) => (
        <CurrencyDisplay amount={l.outstanding_amount} currency={l.currency} className="font-semibold" />
      ),
    },
    {
      key: 'rate',
      header: 'Rate %',
      align: 'right',
      render: (l) => <span className="font-mono text-ink-muted">{l.interest_rate ? `${l.interest_rate}%` : '—'}</span>,
    },
    {
      key: 'next_date',
      header: 'Next Payment',
      render: (l) => <span>{formatDate(l.next_payment_date, i18n.language)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (l) => (
        <StatusBadge tone={toneForStatus(l.loan_status)}>{formatEnumLabel(l.loan_status)}</StatusBadge>
      ),
    },
  ];

  const formError = (createLoan.error || updateLoan.error) as Error | null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('records.loans.title')}
        subtitle={t('records.loans.subtitle')}
        actions={
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            {t('records.loans.add')}
          </Button>
        }
      />

      <SummaryStatStrip
        items={[
          { label: 'Total Facilities', value: summary.count },
          {
            label: 'Total Principal (Page)',
            value: formatCurrencyFull(summary.totalPrincipal, currency),
          },
          {
            label: 'Total Outstanding (Page)',
            value: formatCurrencyFull(summary.totalOutstanding, currency),
            tone: summary.totalOutstanding > 0 ? 'brand' : 'default',
          },
          {
            label: 'Overdue / Defaulted',
            value: summary.overdueCount,
            tone: summary.overdueCount > 0 ? 'danger' : 'positive',
          },
        ]}
      />

      {deleteError && <ErrorState error={deleteError} />}

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2">
        <SearchInput
          value={searchTerm}
          onChange={(val) => {
            setSearchTerm(val);
            setPage(1);
          }}
          placeholder="Search lender or notes…"
          ariaLabel="Search loans"
        />
        <select
          aria-label="Filter by loan status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as LoanStatus | '');
            setPage(1);
          }}
          className={INPUT_CLASSES}
        >
          <option value="">All Loan Statuses</option>
          {LOAN_STATUSES.map((item) => (
            <option key={item} value={item}>
              {formatEnumLabel(item)}
            </option>
          ))}
        </select>
      </div>

      <FinancialTable
        columns={columns}
        rows={rows}
        rowKey={(l) => l.id}
        isLoading={loansQuery.isLoading}
        error={loansQuery.error}
        onRetry={() => void loansQuery.refetch()}
        pagination={loansQuery.data?.pagination}
        onPageChange={setPage}
        onRowClick={(l) => setDetailLoan(l)}
        emptyTitle="No loans or liabilities recorded"
        emptyBody="Record active term loans, overdrafts, or credit facilities (partial details supported)."
      />

      {/* Loan Detail Modal */}
      <Modal
        open={Boolean(detailLoan)}
        onClose={() => setDetailLoan(null)}
        title={detailLoan?.lender_name || 'Loan Details'}
        subtitle={detailLoan ? formatEnumLabel(detailLoan.loan_type) : undefined}
        maxWidthClass="max-w-xl"
      >
        {detailLoan && (
          <div className="space-y-4 text-xs">
            <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-canvas/60 p-4">
              <div>
                <dt className="text-ink-subtle">Principal Amount</dt>
                <dd className="mt-0.5 font-medium text-ink">
                  <CurrencyDisplay amount={detailLoan.principal_amount} currency={detailLoan.currency} />
                </dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Outstanding Amount</dt>
                <dd className="mt-0.5 font-semibold text-ink">
                  <CurrencyDisplay amount={detailLoan.outstanding_amount} currency={detailLoan.currency} />
                </dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Interest Rate</dt>
                <dd className="mt-0.5 font-mono text-ink">
                  {detailLoan.interest_rate ? `${detailLoan.interest_rate}%` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-ink-subtle">EMI / Frequency</dt>
                <dd className="mt-0.5 text-ink">
                  <CurrencyDisplay amount={detailLoan.emi_amount} currency={detailLoan.currency} /> ·{' '}
                  {formatEnumLabel(detailLoan.repayment_frequency)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Start Date</dt>
                <dd className="mt-0.5 text-ink">{formatDate(detailLoan.start_date, i18n.language)}</dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Maturity Date</dt>
                <dd className="mt-0.5 text-ink">{formatDate(detailLoan.maturity_date, i18n.language)}</dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Next Payment</dt>
                <dd className="mt-0.5 text-ink">{formatDate(detailLoan.next_payment_date, i18n.language)}</dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Status</dt>
                <dd className="mt-0.5">
                  <StatusBadge tone={toneForStatus(detailLoan.loan_status)}>
                    {formatEnumLabel(detailLoan.loan_status)}
                  </StatusBadge>
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-ink-subtle">Notes</dt>
                <dd className="mt-0.5 text-ink">{detailLoan.notes || '—'}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteTarget(detailLoan);
                }}
                className="text-danger hover:bg-danger-soft/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => openEdit(detailLoan)}>
                  {t('common.edit')}
                </Button>
                <Button variant="primary" size="sm" onClick={() => setDetailLoan(null)}>
                  {t('common.close')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingLoan ? 'Edit Loan / Liability' : t('records.loans.add')}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && <ErrorState error={formError} />}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="loan-lender" label="Lender name" required>
              <input
                id="loan-lender"
                type="text"
                required
                value={lenderName}
                onChange={(e) => setLenderName(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
            <FormField id="loan-type" label="Loan type">
              <select
                id="loan-type"
                value={loanType}
                onChange={(e) => setLoanType(e.target.value as LoanType)}
                className={INPUT_CLASSES}
              >
                {LOAN_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {formatEnumLabel(item)}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField id="loan-principal" label="Principal (optional)">
              <input
                id="loan-principal"
                type="number"
                step="0.01"
                min="0"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
              />
            </FormField>
            <FormField id="loan-outstanding" label="Outstanding (optional)">
              <input
                id="loan-outstanding"
                type="number"
                step="0.01"
                min="0"
                value={outstanding}
                onChange={(e) => setOutstanding(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
              />
            </FormField>
            <FormField id="loan-rate" label="Interest % (optional)">
              <input
                id="loan-rate"
                type="number"
                step="0.0001"
                min="0"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField id="loan-emi" label="EMI (optional)">
              <input
                id="loan-emi"
                type="number"
                step="0.01"
                min="0"
                value={emi}
                onChange={(e) => setEmi(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
              />
            </FormField>
            <FormField id="loan-freq" label="Frequency">
              <select
                id="loan-freq"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RepaymentFrequency)}
                className={INPUT_CLASSES}
              >
                {REPAYMENT_FREQUENCIES.map((item) => (
                  <option key={item} value={item}>
                    {formatEnumLabel(item)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="loan-status" label="Status">
              <select
                id="loan-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as LoanStatus)}
                className={INPUT_CLASSES}
              >
                {LOAN_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {formatEnumLabel(item)}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField id="loan-start" label="Start date">
              <input
                id="loan-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
            <FormField id="loan-maturity" label="Maturity date">
              <input
                id="loan-maturity"
                type="date"
                value={maturityDate}
                onChange={(e) => setMaturityDate(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
            <FormField id="loan-next" label="Next payment date">
              <input
                id="loan-next"
                type="date"
                value={nextDate}
                onChange={(e) => setNextDate(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
          </div>
          <FormField id="loan-notes" label="Notes">
            <input
              id="loan-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={INPUT_CLASSES}
            />
          </FormField>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={createLoan.isPending || updateLoan.isPending}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Loan / Liability"
        message={
          deleteTarget
            ? `Delete loan facility from "${deleteTarget.lender_name}"?`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        isLoading={deleteLoan.isPending}
      />
    </div>
  );
}
