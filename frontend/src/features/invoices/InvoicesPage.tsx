import { useMemo, useState, type FormEvent } from 'react';
import { CreditCard, FileText, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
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
import {
  useBusinessMutations,
  useCustomersQuery,
  useInvoicesQuery,
  useSuppliersQuery,
} from '../../hooks/useQueries';
import type { Invoice, InvoicePaymentStatus, InvoiceType } from '../../types/api';
import { formatCurrencyFull, parseDecimalDisplay } from '../../utils/currency';
import { formatDate, formatEnumLabel, getTodayIsoDate } from '../../utils/format';

export function InvoicesPage() {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const customerFilter = searchParams.get('customer') || '';

  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<InvoiceType | ''>('');
  const [statusFilter, setStatusFilter] = useState<InvoicePaymentStatus | ''>('');
  const [searchTerm, setSearchTerm] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [detailInvoice, setDetailInvoice] = useState<Invoice | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [deleteError, setDeleteError] = useState<Error | null>(null);

  // Create invoice state
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceType, setInvoiceType] = useState<InvoiceType>('CUSTOMER_INVOICE');
  const [counterpartyId, setCounterpartyId] = useState('');
  const [issueDate, setIssueDate] = useState(getTodayIsoDate());
  const [dueDate, setDueDate] = useState(getTodayIsoDate());
  const [totalAmount, setTotalAmount] = useState('');
  const [taxAmount, setTaxAmount] = useState('');
  const [notes, setNotes] = useState('');

  // Payment state
  const [payDate, setPayDate] = useState(getTodayIsoDate());
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');

  // Edit state
  const [editDueDate, setEditDueDate] = useState('');
  const [editStatus, setEditStatus] = useState<InvoicePaymentStatus>('UNPAID');
  const [editNotes, setEditNotes] = useState('');

  const invQuery = useInvoicesQuery(selectedBusinessId, {
    page,
    page_size: 25,
    invoice_type: typeFilter,
    payment_status: statusFilter,
    customer: customerFilter || undefined,
    search: searchTerm.trim() || undefined,
  });
  const custQuery = useCustomersQuery(selectedBusinessId);
  const suppQuery = useSuppliersQuery(selectedBusinessId);
  const { createInvoice, updateInvoice, deleteInvoice, recordInvoicePayment } =
    useBusinessMutations(selectedBusinessId);

  const customers = useMemo(() => custQuery.data ?? [], [custQuery.data]);
  const suppliers = useMemo(() => suppQuery.data ?? [], [suppQuery.data]);
  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c.name])), [customers]);
  const supplierMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s.name])), [suppliers]);

  const filteredRows = useMemo(() => invQuery.data?.items ?? [], [invQuery.data?.items]);
  const currency = selectedBusiness?.preferred_currency || 'INR';

  const summaryStats = useMemo(() => {
    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalOutstanding = 0;
    let overdueCount = 0;
    for (const inv of filteredRows) {
      totalInvoiced += parseDecimalDisplay(inv.total_amount);
      totalPaid += parseDecimalDisplay(inv.amount_paid);
      totalOutstanding += parseDecimalDisplay(inv.outstanding_amount);
      if (inv.payment_status === 'OVERDUE') overdueCount += 1;
    }
    return { totalInvoiced, totalPaid, totalOutstanding, overdueCount };
  }, [filteredRows]);

  const handleConfirmDeleteInvoice = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteInvoice.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      setDetailInvoice(null);
    } catch (err) {
      setDeleteError(err as Error);
    }
  };

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<FileText className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const handleCreateInvoice = async (e: FormEvent) => {
    e.preventDefault();
    const created = await createInvoice.mutateAsync({
      invoice_number: invoiceNumber.trim(),
      invoice_type: invoiceType,
      customer: invoiceType === 'CUSTOMER_INVOICE' && counterpartyId ? counterpartyId : null,
      supplier: invoiceType === 'SUPPLIER_INVOICE' && counterpartyId ? counterpartyId : null,
      issue_date: issueDate,
      due_date: dueDate,
      total_amount: totalAmount.trim(),
      tax_amount: taxAmount.trim() ? taxAmount.trim() : null,
      currency: selectedBusiness?.preferred_currency || 'INR',
      notes: notes.trim(),
    });
    setCreateOpen(false);
    setInvoiceNumber('');
    setTotalAmount('');
    setTaxAmount('');
    setNotes('');
    setDetailInvoice(created);
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailInvoice) return;
    const res = await recordInvoicePayment.mutateAsync({
      invoiceId: detailInvoice.id,
      payload: {
        payment_date: payDate,
        amount: payAmount.trim(),
        payment_reference: payRef.trim(),
      },
    });
    setDetailInvoice(res.invoice);
    setPaymentModalOpen(false);
    setPayAmount('');
    setPayRef('');
  };

  const handleEditInvoice = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailInvoice) return;
    const updated = await updateInvoice.mutateAsync({
      id: detailInvoice.id,
      payload: {
        due_date: editDueDate,
        payment_status: editStatus,
        notes: editNotes,
      },
    });
    setDetailInvoice(updated);
    setEditModalOpen(false);
  };

  const columns: FinancialColumn<Invoice>[] = [
    {
      key: 'number',
      header: 'Invoice #',
      render: (inv) => (
        <div>
          <span className="font-mono font-semibold text-ink">{inv.invoice_number}</span>
          <p className="text-[10px] text-ink-subtle">
            {inv.invoice_type === 'CUSTOMER_INVOICE' ? 'Receivable' : 'Payable'}
          </p>
        </div>
      ),
    },
    {
      key: 'counterparty',
      header: 'Customer / Supplier',
      render: (inv) => (
        <span className="text-ink-muted">
          {inv.customer
            ? customerMap.get(inv.customer) || 'Customer'
            : inv.supplier
              ? supplierMap.get(inv.supplier) || 'Supplier'
              : '—'}
        </span>
      ),
    },
    {
      key: 'issue_date',
      header: 'Issue Date',
      render: (inv) => <span className="text-ink-muted">{formatDate(inv.issue_date, i18n.language)}</span>,
    },
    {
      key: 'due_date',
      header: 'Due Date',
      render: (inv) => <span className="text-ink-muted">{formatDate(inv.due_date, i18n.language)}</span>,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      render: (inv) => <CurrencyDisplay amount={inv.total_amount} currency={inv.currency} />,
    },
    {
      key: 'paid',
      header: 'Paid',
      align: 'right',
      render: (inv) => (
        <CurrencyDisplay
          amount={inv.amount_paid}
          currency={inv.currency}
          className="text-positive"
        />
      ),
    },
    {
      key: 'outstanding',
      header: 'Outstanding',
      align: 'right',
      render: (inv) => (
        <CurrencyDisplay
          amount={inv.outstanding_amount}
          currency={inv.currency}
          className="font-semibold"
        />
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (inv) => (
        <StatusBadge tone={toneForStatus(inv.payment_status)}>
          {formatEnumLabel(inv.payment_status)}
        </StatusBadge>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('records.invoices.title')}
        subtitle={t('records.invoices.subtitle')}
        actions={
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            {t('records.invoices.add')}
          </Button>
        }
      />

      <SummaryStatStrip
        items={[
          {
            label: 'Page Total Invoiced',
            value: formatCurrencyFull(summaryStats.totalInvoiced, currency),
            sublabel: `${invQuery.data?.pagination?.count ?? filteredRows.length} matching invoices`,
          },
          {
            label: 'Page Amount Paid',
            value: formatCurrencyFull(summaryStats.totalPaid, currency),
            tone: 'positive',
          },
          {
            label: 'Page Outstanding Balance',
            value: formatCurrencyFull(summaryStats.totalOutstanding, currency),
            tone: summaryStats.totalOutstanding > 0 ? 'brand' : 'positive',
          },
          {
            label: 'Overdue (This Page)',
            value: summaryStats.overdueCount,
            tone: summaryStats.overdueCount > 0 ? 'danger' : 'default',
          },
        ]}
      />

      {deleteError && <ErrorState error={deleteError} />}

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-3">
        <SearchInput
          value={searchTerm}
          onChange={(val) => {
            setSearchTerm(val);
            setPage(1);
          }}
          placeholder="Search invoice # or counterparty…"
          ariaLabel="Search invoices"
        />

        <select
          aria-label="Filter by invoice type"
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as InvoiceType | '');
            setPage(1);
          }}
          className={INPUT_CLASSES}
        >
          <option value="">All Invoice Types</option>
          <option value="CUSTOMER_INVOICE">Customer Invoices (Receivables)</option>
          <option value="SUPPLIER_INVOICE">Supplier Invoices (Payables)</option>
        </select>

        <div className="flex gap-2">
          <select
            aria-label="Filter by payment status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as InvoicePaymentStatus | '');
              setPage(1);
            }}
            className={INPUT_CLASSES}
          >
            <option value="">All Payment Statuses</option>
            <option value="UNPAID">Unpaid</option>
            <option value="PARTIALLY_PAID">Partially Paid</option>
            <option value="PAID">Paid</option>
            <option value="OVERDUE">Overdue</option>
            <option value="DISPUTED">Disputed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          {customerFilter && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSearchParams({})}
            >
              Clear customer filter
            </Button>
          )}
        </div>
      </div>

      <FinancialTable
        columns={columns}
        rows={filteredRows}
        rowKey={(inv) => inv.id}
        isLoading={invQuery.isLoading}
        error={invQuery.error}
        onRetry={() => void invQuery.refetch()}
        pagination={invQuery.data?.pagination}
        onPageChange={setPage}
        onRowClick={(inv) => setDetailInvoice(inv)}
        emptyTitle="No invoices recorded"
        emptyBody="Create customer receivables or supplier payables to track due dates, ageing, and partial payments."
        emptyAction={
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            {t('records.invoices.add')}
          </Button>
        }
      />

      {/* Invoice Detail & Payment History Modal */}
      <Modal
        open={Boolean(detailInvoice)}
        onClose={() => setDetailInvoice(null)}
        title={detailInvoice ? `Invoice ${detailInvoice.invoice_number}` : 'Invoice'}
        subtitle={detailInvoice ? formatEnumLabel(detailInvoice.invoice_type) : undefined}
        maxWidthClass="max-w-2xl"
      >
        {detailInvoice && (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-canvas/60 p-4 sm:grid-cols-4">
              <div>
                <div className="text-ink-subtle">Total</div>
                <div className="mt-0.5 font-semibold text-ink">
                  <CurrencyDisplay amount={detailInvoice.total_amount} currency={detailInvoice.currency} />
                </div>
              </div>
              <div>
                <div className="text-ink-subtle">Tax Included</div>
                <div className="mt-0.5 font-medium text-ink">
                  <CurrencyDisplay amount={detailInvoice.tax_amount} currency={detailInvoice.currency} />
                </div>
              </div>
              <div>
                <div className="text-ink-subtle">Amount Paid</div>
                <div className="mt-0.5 font-semibold text-positive">
                  <CurrencyDisplay amount={detailInvoice.amount_paid} currency={detailInvoice.currency} />
                </div>
              </div>
              <div>
                <div className="text-ink-subtle">Outstanding</div>
                <div className="mt-0.5 font-semibold text-ink">
                  <CurrencyDisplay
                    amount={detailInvoice.outstanding_amount}
                    currency={detailInvoice.currency}
                  />
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-ink-subtle">
                  {detailInvoice.invoice_type === 'CUSTOMER_INVOICE' ? 'Customer' : 'Supplier'}
                </div>
                <div className="mt-0.5 font-medium text-ink">
                  {detailInvoice.customer
                    ? customerMap.get(detailInvoice.customer) || 'Customer'
                    : detailInvoice.supplier
                      ? supplierMap.get(detailInvoice.supplier) || 'Supplier'
                      : 'Unassigned'}
                </div>
              </div>
              <div>
                <div className="text-ink-subtle">Issue / Due</div>
                <div className="mt-0.5 text-ink">
                  {formatDate(detailInvoice.issue_date, i18n.language)} →{' '}
                  {formatDate(detailInvoice.due_date, i18n.language)}
                </div>
              </div>
              <div>
                <div className="text-ink-subtle">Status</div>
                <div className="mt-0.5">
                  <StatusBadge tone={toneForStatus(detailInvoice.payment_status)}>
                    {formatEnumLabel(detailInvoice.payment_status)}
                  </StatusBadge>
                </div>
              </div>
            </div>

            <div>
              <h4 className="mb-2 font-semibold text-ink">Payment History</h4>
              {detailInvoice.payments.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-4 text-center text-ink-subtle">
                  No payments recorded against this invoice yet.
                </p>
              ) : (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {detailInvoice.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between px-3.5 py-2.5">
                      <div>
                        <p className="font-medium text-ink">
                          {formatDate(p.payment_date, i18n.language)}
                        </p>
                        <p className="text-[11px] text-ink-subtle">
                          {p.payment_reference || 'No reference'}
                        </p>
                      </div>
                      <CurrencyDisplay
                        amount={p.amount}
                        currency={detailInvoice.currency}
                        className="font-semibold text-positive"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteTarget(detailInvoice);
                }}
                className="text-danger hover:bg-danger-soft/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setEditDueDate(detailInvoice.due_date);
                    setEditStatus(detailInvoice.payment_status);
                    setEditNotes(detailInvoice.notes);
                    setEditModalOpen(true);
                  }}
                >
                  {t('common.edit')}
                </Button>
                {detailInvoice.payment_status !== 'PAID' &&
                  detailInvoice.payment_status !== 'CANCELLED' && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setPayAmount(detailInvoice.outstanding_amount);
                        setPaymentModalOpen(true);
                      }}
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      {t('records.invoices.recordPayment')}
                    </Button>
                  )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Record Partial Payment Modal */}
      <Modal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title={t('records.invoices.recordPayment')}
        subtitle={
          detailInvoice
            ? `Outstanding: ${detailInvoice.outstanding_amount} ${detailInvoice.currency}`
            : undefined
        }
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          {recordInvoicePayment.error && (
            <ErrorState error={recordInvoicePayment.error as Error} />
          )}
          <FormField id="pay-date" label="Payment date" required>
            <input
              id="pay-date"
              type="date"
              required
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              className={INPUT_CLASSES}
            />
          </FormField>
          <FormField id="pay-amount" label="Payment amount" required>
            <input
              id="pay-amount"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className={`${INPUT_CLASSES} font-mono`}
            />
          </FormField>
          <FormField id="pay-ref" label="Payment reference">
            <input
              id="pay-ref"
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              className={INPUT_CLASSES}
              placeholder="NEFT / UPI Ref"
            />
          </FormField>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={() => setPaymentModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={recordInvoicePayment.isPending}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Invoice Modal */}
      <Modal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title="Edit Invoice"
      >
        <form onSubmit={handleEditInvoice} className="space-y-4">
          {updateInvoice.error && <ErrorState error={updateInvoice.error as Error} />}
          <FormField id="edit-due" label="Due date">
            <input
              id="edit-due"
              type="date"
              value={editDueDate}
              onChange={(e) => setEditDueDate(e.target.value)}
              className={INPUT_CLASSES}
            />
          </FormField>
          <FormField id="edit-status" label="Payment status">
            <select
              id="edit-status"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as InvoicePaymentStatus)}
              className={INPUT_CLASSES}
            >
              <option value="UNPAID">Unpaid</option>
              <option value="OVERDUE">Overdue</option>
              <option value="DISPUTED">Disputed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </FormField>
          <FormField id="edit-notes" label="Notes">
            <input
              id="edit-notes"
              type="text"
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className={INPUT_CLASSES}
            />
          </FormField>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={() => setEditModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={updateInvoice.isPending}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create Invoice Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t('records.invoices.add')}
      >
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          {createInvoice.error && <ErrorState error={createInvoice.error as Error} />}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="inv-num" label="Invoice number" required>
              <input
                id="inv-num"
                type="text"
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className={INPUT_CLASSES}
                placeholder="INV-2026-001"
              />
            </FormField>

            <FormField id="inv-type" label="Invoice type" required>
              <select
                id="inv-type"
                value={invoiceType}
                onChange={(e) => {
                  setInvoiceType(e.target.value as InvoiceType);
                  setCounterpartyId('');
                }}
                className={INPUT_CLASSES}
              >
                <option value="CUSTOMER_INVOICE">Customer Invoice (Receivable)</option>
                <option value="SUPPLIER_INVOICE">Supplier Invoice (Payable)</option>
              </select>
            </FormField>
          </div>

          <FormField
            id="inv-cp"
            label={invoiceType === 'CUSTOMER_INVOICE' ? 'Customer' : 'Supplier'}
          >
            <select
              id="inv-cp"
              value={counterpartyId}
              onChange={(e) => setCounterpartyId(e.target.value)}
              className={INPUT_CLASSES}
            >
              <option value="">Unassigned</option>
              {(invoiceType === 'CUSTOMER_INVOICE' ? customers : suppliers).map((cp) => (
                <option key={cp.id} value={cp.id}>
                  {cp.name}
                </option>
              ))}
            </select>
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="inv-issue" label="Issue date" required>
              <input
                id="inv-issue"
                type="date"
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>

            <FormField id="inv-due" label="Due date" required>
              <input
                id="inv-due"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="inv-total" label="Total amount" required>
              <input
                id="inv-total"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
              />
            </FormField>
            <FormField id="inv-tax" label="Tax amount (optional)">
              <input
                id="inv-tax"
                type="number"
                step="0.01"
                min="0.00"
                value={taxAmount}
                onChange={(e) => setTaxAmount(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
              />
            </FormField>
          </div>

          <FormField id="inv-notes" label="Notes">
            <input
              id="inv-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={INPUT_CLASSES}
            />
          </FormField>

          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={createInvoice.isPending}>
              {t('common.create')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Invoice"
        message={
          deleteTarget
            ? `Delete invoice ${deleteTarget.invoice_number}? Invoices with recorded payments cannot be deleted.`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={() => void handleConfirmDeleteInvoice()}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        isLoading={deleteInvoice.isPending}
      />
    </div>
  );
}
