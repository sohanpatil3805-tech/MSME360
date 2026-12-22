import { useMemo, useState, type FormEvent } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getCustomer, getSupplier } from '../../api/invoices';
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
import { useAuth } from '../../hooks/useAuth';
import { useBusiness } from '../../hooks/useBusiness';
import {
  useBusinessMutations,
  useCustomersQuery,
  useInvoicesQuery,
  useSuppliersQuery,
} from '../../hooks/useQueries';
import type { Customer, Supplier } from '../../types/api';
import { formatCurrencyFull, parseDecimalDisplay } from '../../utils/currency';
import { formatDate, formatEnumLabel } from '../../utils/format';

type Tab = 'customers' | 'suppliers';

interface CounterpartiesPageProps {
  initialTab?: Tab;
}

export function CounterpartiesPage({ initialTab = 'customers' }: CounterpartiesPageProps) {
  const { t, i18n } = useTranslation();
  const { isDemoMode } = useAuth();
  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [searchTerm, setSearchTerm] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailRecord, setDetailRecord] = useState<Customer | Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | Supplier | null>(null);
  const [deleteError, setDeleteError] = useState<Error | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const custQuery = useCustomersQuery(selectedBusinessId);
  const suppQuery = useSuppliersQuery(selectedBusinessId);
  const invQuery = useInvoicesQuery(selectedBusinessId, { page: 1, page_size: 100 });
  const {
    createCustomer,
    updateCustomer,
    deleteCustomer,
    createSupplier,
    updateSupplier,
    deleteSupplier,
  } = useBusinessMutations(selectedBusinessId);

  const currency = selectedBusiness?.preferred_currency || 'INR';
  const invoices = useMemo(() => invQuery.data?.items ?? [], [invQuery.data?.items]);

  const customerExposure = useMemo(() => {
    const map = new Map<string, { outstanding: number; billed: number; count: number }>();
    for (const inv of invoices) {
      if (inv.invoice_type !== 'CUSTOMER_INVOICE' || !inv.customer) continue;
      if (inv.payment_status === 'CANCELLED') continue;
      const cur = map.get(inv.customer) ?? { outstanding: 0, billed: 0, count: 0 };
      cur.outstanding += parseDecimalDisplay(inv.outstanding_amount);
      cur.billed += parseDecimalDisplay(inv.total_amount);
      cur.count += 1;
      map.set(inv.customer, cur);
    }
    return map;
  }, [invoices]);

  const supplierExposure = useMemo(() => {
    const map = new Map<string, { outstanding: number; billed: number; count: number }>();
    for (const inv of invoices) {
      if (inv.invoice_type !== 'SUPPLIER_INVOICE' || !inv.supplier) continue;
      if (inv.payment_status === 'CANCELLED') continue;
      const cur = map.get(inv.supplier) ?? { outstanding: 0, billed: 0, count: 0 };
      cur.outstanding += parseDecimalDisplay(inv.outstanding_amount);
      cur.billed += parseDecimalDisplay(inv.total_amount);
      cur.count += 1;
      map.set(inv.supplier, cur);
    }
    return map;
  }, [invoices]);

  const filteredCustomers = useMemo(() => {
    const rows = custQuery.data ?? [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.customer_identifier.toLowerCase().includes(q) ||
        (c.contact_email ?? '').toLowerCase().includes(q) ||
        c.industry_or_category.toLowerCase().includes(q),
    );
  }, [custQuery.data, searchTerm]);

  const filteredSuppliers = useMemo(() => {
    const rows = suppQuery.data ?? [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.supplier_identifier.toLowerCase().includes(q) ||
        (s.contact_email ?? '').toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q),
    );
  }, [searchTerm, suppQuery.data]);

  const detailInvoices = useMemo(() => {
    if (!detailRecord) return [];
    return invoices.filter((inv) =>
      tab === 'customers' ? inv.customer === detailRecord.id : inv.supplier === detailRecord.id,
    );
  }, [detailRecord, invoices, tab]);

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<Users className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const totalCustOutstanding = Array.from(customerExposure.values()).reduce(
    (s, v) => s + v.outstanding,
    0,
  );
  const totalSuppOutstanding = Array.from(supplierExposure.values()).reduce(
    (s, v) => s + v.outstanding,
    0,
  );

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setCode('');
    setCategory('');
    setEmail('');
    setPhone('');
    setNotes('');
    setCreateOpen(true);
  };

  const openDetail = async (row: Customer | Supplier) => {
    if (isDemoMode) {
      setDetailRecord(row);
      return;
    }
    const detail =
      tab === 'customers'
        ? await getCustomer(selectedBusinessId, row.id)
        : await getSupplier(selectedBusinessId, row.id);
    setDetailRecord(detail);
  };

  const openEditFromDetail = (record: Customer | Supplier) => {
    setEditingId(record.id);
    setName(record.name);
    setCode(
      'customer_identifier' in record ? record.customer_identifier : record.supplier_identifier,
    );
    setCategory('industry_or_category' in record ? record.industry_or_category : record.category);
    setEmail(record.contact_email ?? '');
    setPhone(record.contact_phone ?? '');
    setNotes(record.notes ?? '');
    setDetailRecord(null);
    setCreateOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (tab === 'customers') {
      const payload = {
        name: name.trim(),
        customer_identifier: code.trim(),
        industry_or_category: category.trim(),
        contact_email: email.trim(),
        contact_phone: phone.trim(),
        notes: notes.trim(),
      };
      if (editingId) {
        await updateCustomer.mutateAsync({ id: editingId, payload });
      } else {
        await createCustomer.mutateAsync(payload);
      }
    } else {
      const payload = {
        name: name.trim(),
        supplier_identifier: code.trim(),
        category: category.trim(),
        contact_email: email.trim(),
        contact_phone: phone.trim(),
        notes: notes.trim(),
      };
      if (editingId) {
        await updateSupplier.mutateAsync({ id: editingId, payload });
      } else {
        await createSupplier.mutateAsync(payload);
      }
    }
    setCreateOpen(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      if (tab === 'customers') {
        await deleteCustomer.mutateAsync(deleteTarget.id);
      } else {
        await deleteSupplier.mutateAsync(deleteTarget.id);
      }
      setDeleteTarget(null);
      setDetailRecord(null);
    } catch (err) {
      setDeleteError(err as Error);
    }
  };

  const customerColumns: FinancialColumn<Customer>[] = [
    { key: 'name', header: 'Customer Name', render: (c) => <span className="font-medium">{c.name}</span> },
    {
      key: 'id',
      header: 'Identifier',
      render: (c) => <span className="font-mono text-ink-muted">{c.customer_identifier || '—'}</span>,
    },
    {
      key: 'industry',
      header: 'Industry / Category',
      render: (c) => <span className="text-ink-muted">{c.industry_or_category || '—'}</span>,
    },
    {
      key: 'receivables',
      header: 'Outstanding Receivables',
      align: 'right',
      render: (c) => {
        const exp = customerExposure.get(c.id);
        return exp ? (
          <CurrencyDisplay amount={exp.outstanding} currency={currency} className="font-semibold" />
        ) : (
          <span className="text-ink-subtle">—</span>
        );
      },
    },
    {
      key: 'billed',
      header: 'Total Billed',
      align: 'right',
      render: (c) => {
        const exp = customerExposure.get(c.id);
        return exp ? (
          <CurrencyDisplay amount={exp.billed} currency={currency} className="text-ink-muted" />
        ) : (
          <span className="text-ink-subtle">—</span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => (
        <StatusBadge tone={c.is_active ? 'positive' : 'neutral'}>
          {c.is_active ? 'Active' : 'Inactive'}
        </StatusBadge>
      ),
    },
  ];

  const supplierColumns: FinancialColumn<Supplier>[] = [
    { key: 'name', header: 'Supplier Name', render: (s) => <span className="font-medium">{s.name}</span> },
    {
      key: 'id',
      header: 'Identifier',
      render: (s) => <span className="font-mono text-ink-muted">{s.supplier_identifier || '—'}</span>,
    },
    {
      key: 'category',
      header: 'Category',
      render: (s) => <span className="text-ink-muted">{s.category || '—'}</span>,
    },
    {
      key: 'payables',
      header: 'Outstanding Payables',
      align: 'right',
      render: (s) => {
        const exp = supplierExposure.get(s.id);
        return exp ? (
          <CurrencyDisplay amount={exp.outstanding} currency={currency} className="font-semibold" />
        ) : (
          <span className="text-ink-subtle">—</span>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <StatusBadge tone={s.is_active ? 'positive' : 'neutral'}>
          {s.is_active ? 'Active' : 'Inactive'}
        </StatusBadge>
      ),
    },
  ];

  const formError = (
    createCustomer.error ||
    updateCustomer.error ||
    createSupplier.error ||
    updateSupplier.error
  ) as Error | null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('records.counterparties.title')}
        subtitle={t('records.counterparties.subtitle')}
        actions={
          <Button variant="primary" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            {tab === 'customers' ? 'Add Customer' : 'Add Supplier'}
          </Button>
        }
      />

      <SummaryStatStrip
        items={[
          { label: 'Total Customers', value: custQuery.data?.length ?? 0 },
          {
            label: 'Loaded Receivables Exposure',
            value: formatCurrencyFull(totalCustOutstanding, currency),
            tone: totalCustOutstanding > 0 ? 'brand' : 'default',
          },
          { label: 'Total Suppliers', value: suppQuery.data?.length ?? 0 },
          {
            label: 'Loaded Payables Exposure',
            value: formatCurrencyFull(totalSuppOutstanding, currency),
            tone: totalSuppOutstanding > 0 ? 'warn' : 'default',
          },
        ]}
      />

      {deleteError && <ErrorState error={deleteError} />}

      <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          <Button
            variant={tab === 'customers' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setTab('customers')}
          >
            {t('records.counterparties.customersTab')} ({custQuery.data?.length ?? 0})
          </Button>
          <Button
            variant={tab === 'suppliers' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setTab('suppliers')}
          >
            {t('records.counterparties.suppliersTab')} ({suppQuery.data?.length ?? 0})
          </Button>
        </div>

        <SearchInput
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder={`Search ${tab}…`}
          ariaLabel={`Search ${tab}`}
          className="sm:w-72"
        />
      </div>

      {tab === 'customers' ? (
        <FinancialTable
          columns={customerColumns}
          rows={filteredCustomers}
          rowKey={(c) => c.id}
          isLoading={custQuery.isLoading}
          error={custQuery.error}
          onRetry={() => void custQuery.refetch()}
          onRowClick={(c) => void openDetail(c)}
          emptyTitle="No customers found"
          emptyBody="Add customers to associate receivables and analyze customer concentration."
        />
      ) : (
        <FinancialTable
          columns={supplierColumns}
          rows={filteredSuppliers}
          rowKey={(s) => s.id}
          isLoading={suppQuery.isLoading}
          error={suppQuery.error}
          onRetry={() => void suppQuery.refetch()}
          onRowClick={(s) => void openDetail(s)}
          emptyTitle="No suppliers found"
          emptyBody="Add suppliers to track payables and vendor dependencies."
        />
      )}

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailRecord)}
        onClose={() => setDetailRecord(null)}
        title={detailRecord?.name || 'Counterparty'}
        maxWidthClass="max-w-xl"
      >
        {detailRecord && (
          <div className="space-y-4 text-xs">
            <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-canvas/60 p-3.5">
              <div>
                <dt className="text-ink-subtle">Email</dt>
                <dd className="text-ink">{detailRecord.contact_email || '—'}</dd>
              </div>
              <div>
                <dt className="text-ink-subtle">Phone</dt>
                <dd className="text-ink">{detailRecord.contact_phone || '—'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-ink-subtle">Notes</dt>
                <dd className="text-ink">{detailRecord.notes || '—'}</dd>
              </div>
            </dl>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="font-semibold text-ink">
                  Linked Invoices ({detailInvoices.length})
                </h4>
                {tab === 'customers' && (
                  <Link
                    to={`/invoices?customer=${detailRecord.id}`}
                    className="text-xs font-medium text-brand hover:underline"
                  >
                    Open in Invoices
                  </Link>
                )}
              </div>
              {detailInvoices.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-3 text-center text-ink-subtle">
                  No linked invoices in the loaded window.
                </p>
              ) : (
                <div className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                  {detailInvoices.slice(0, 10).map((inv) => (
                    <div key={inv.id} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <p className="font-mono font-medium text-ink">{inv.invoice_number}</p>
                        <p className="text-[11px] text-ink-subtle">
                          Due {formatDate(inv.due_date, i18n.language)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge tone={toneForStatus(inv.payment_status)}>
                          {formatEnumLabel(inv.payment_status)}
                        </StatusBadge>
                        <CurrencyDisplay
                          amount={inv.outstanding_amount}
                          currency={inv.currency}
                          className="font-semibold"
                        />
                      </div>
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
                  setDeleteTarget(detailRecord);
                }}
                className="text-danger hover:bg-danger-soft/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => openEditFromDetail(detailRecord)}>
                  {t('common.edit')}
                </Button>
                <Button variant="primary" size="sm" onClick={() => setDetailRecord(null)}>
                  {t('common.close')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Create / Edit Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`${editingId ? 'Edit' : 'Add'} ${tab === 'customers' ? 'Customer' : 'Supplier'}`}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && <ErrorState error={formError} />}
          <FormField id="cp-name" label="Name" required>
            <input
              id="cp-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={INPUT_CLASSES}
            />
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="cp-code" label="Identifier">
              <input
                id="cp-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
            <FormField id="cp-cat" label="Industry / Category">
              <input
                id="cp-cat"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="cp-email" label="Contact email">
              <input
                id="cp-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
            <FormField id="cp-phone" label="Contact phone">
              <input
                id="cp-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
          </div>
          <FormField id="cp-notes" label="Notes">
            <input
              id="cp-notes"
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
            <Button type="submit" variant="primary">
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${tab === 'customers' ? 'Customer' : 'Supplier'}`}
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? Records with linked invoices cannot be deleted.`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        isLoading={deleteCustomer.isPending || deleteSupplier.isPending}
      />
    </div>
  );
}
