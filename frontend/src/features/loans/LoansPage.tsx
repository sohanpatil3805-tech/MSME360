import { useState, type FormEvent } from 'react';
import { Landmark, Plus } from 'lucide-react';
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
import { formatDate, formatEnumLabel } from '../../utils/format';

export function LoansPage() {
  const { t, i18n } = useTranslation();
  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<LoanLiability | null>(null);

  const [lenderName, setLenderName] = useState('');
  const [loanType, setLoanType] = useState<LoanType>('TERM_LOAN');
  const [principal, setPrincipal] = useState('');
  const [outstanding, setOutstanding] = useState('');
  const [interestRate, setInterestRate] = useState('');
  const [emi, setEmi] = useState('');
  const [frequency, setFrequency] = useState<RepaymentFrequency>('MONTHLY');
  const [nextDate, setNextDate] = useState('');
  const [status, setStatus] = useState<LoanStatus>('ACTIVE');
  const [notes, setNotes] = useState('');

  const loansQuery = useLoansQuery(selectedBusinessId, page);
  const { createLoan, updateLoan } = useBusinessMutations(selectedBusinessId);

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
    setNextDate(loan.next_payment_date ?? '');
    setStatus(loan.loan_status);
    setNotes(loan.notes);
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
      currency: selectedBusiness?.preferred_currency || 'INR',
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

  const columns: FinancialColumn<LoanLiability>[] = [
    { key: 'lender', header: 'Lender', render: (l) => <span className="font-medium">{l.lender_name}</span> },
    { key: 'type', header: 'Loan Type', render: (l) => <span>{formatEnumLabel(l.loan_type)}</span> },
    {
      key: 'outstanding',
      header: 'Outstanding',
      align: 'right',
      render: (l) => (
        <CurrencyDisplay amount={l.outstanding_amount} currency={l.currency} className="font-semibold" />
      ),
    },
    {
      key: 'emi',
      header: 'EMI / Repayment',
      align: 'right',
      render: (l) => <CurrencyDisplay amount={l.emi_amount} currency={l.currency} />,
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

      <FinancialTable
        columns={columns}
        rows={loansQuery.data?.items ?? []}
        rowKey={(l) => l.id}
        isLoading={loansQuery.isLoading}
        error={loansQuery.error}
        onRetry={() => void loansQuery.refetch()}
        pagination={loansQuery.data?.pagination}
        onPageChange={setPage}
        onRowClick={openEdit}
        emptyTitle="No loans or liabilities recorded"
        emptyBody="Record active term loans, overdrafts, or credit facilities (partial details supported)."
      />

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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
            <FormField id="loan-notes" label="Notes">
              <input
                id="loan-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
          </div>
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
    </div>
  );
}
