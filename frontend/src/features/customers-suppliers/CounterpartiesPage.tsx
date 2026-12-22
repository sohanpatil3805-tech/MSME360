import { useState, type FormEvent } from 'react';
import { Plus, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getCustomer, getSupplier } from '../../api/invoices';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FinancialTable, type FinancialColumn } from '../../components/ui/FinancialTable';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useBusiness } from '../../hooks/useBusiness';
import {
  useBusinessMutations,
  useCustomersQuery,
  useSuppliersQuery,
} from '../../hooks/useQueries';
import type { Customer, Supplier } from '../../types/api';

type Tab = 'customers' | 'suppliers';

interface CounterpartiesPageProps {
  initialTab?: Tab;
}

export function CounterpartiesPage({ initialTab = 'customers' }: CounterpartiesPageProps) {
  const { t } = useTranslation();
  const { isDemoMode } = useAuth();
  const { selectedBusinessId } = useBusiness();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailRecord, setDetailRecord] = useState<Customer | Supplier | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [category, setCategory] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const custQuery = useCustomersQuery(selectedBusinessId);
  const suppQuery = useSuppliersQuery(selectedBusinessId);
  const { createCustomer, updateCustomer, createSupplier, updateSupplier } =
    useBusinessMutations(selectedBusinessId);

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<Users className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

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
      key: 'status',
      header: 'Status',
      render: (c) => <StatusBadge tone={c.is_active ? 'positive' : 'neutral'}>{c.is_active ? 'Active' : 'Inactive'}</StatusBadge>,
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
      key: 'status',
      header: 'Status',
      render: (s) => <StatusBadge tone={s.is_active ? 'positive' : 'neutral'}>{s.is_active ? 'Active' : 'Inactive'}</StatusBadge>,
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

      <div className="flex gap-2 border-b border-border pb-2">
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

      {tab === 'customers' ? (
        <FinancialTable
          columns={customerColumns}
          rows={custQuery.data ?? []}
          rowKey={(c) => c.id}
          isLoading={custQuery.isLoading}
          error={custQuery.error}
          onRetry={() => void custQuery.refetch()}
          onRowClick={(c) => void openDetail(c)}
          emptyTitle="No customers added"
          emptyBody="Add customers to associate receivables and analyze customer concentration."
        />
      ) : (
        <FinancialTable
          columns={supplierColumns}
          rows={suppQuery.data ?? []}
          rowKey={(s) => s.id}
          isLoading={suppQuery.isLoading}
          error={suppQuery.error}
          onRetry={() => void suppQuery.refetch()}
          onRowClick={(s) => void openDetail(s)}
          emptyTitle="No suppliers added"
          emptyBody="Add suppliers to track payables and vendor dependencies."
        />
      )}

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailRecord)}
        onClose={() => setDetailRecord(null)}
        title={detailRecord?.name || 'Counterparty'}
      >
        {detailRecord && (
          <div className="space-y-4 text-xs">
            <dl className="grid grid-cols-2 gap-3">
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
            <div className="flex justify-between border-t border-border pt-3">
              {tab === 'customers' ? (
                <Link
                  to={`/invoices?customer=${detailRecord.id}`}
                  className="text-xs font-medium text-brand hover:underline"
                >
                  View customer invoices
                </Link>
              ) : (
                <span />
              )}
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
    </div>
  );
}
