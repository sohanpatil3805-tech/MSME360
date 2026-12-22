import { useMemo, useState, type FormEvent } from 'react';
import { ArrowLeftRight, Boxes, Plus, Trash2 } from 'lucide-react';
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
import { StatusBadge } from '../../components/ui/StatusBadge';
import { SummaryStatStrip } from '../../components/ui/SummaryStatStrip';
import { useBusiness } from '../../hooks/useBusiness';
import {
  useBusinessMutations,
  useInventoryMovementsQuery,
  useInventoryQuery,
} from '../../hooks/useQueries';
import type { InventoryItem, InventoryMovementType } from '../../types/api';
import { formatCurrencyFull, parseDecimalDisplay } from '../../utils/currency';
import { formatTimestamp } from '../../utils/format';

export function InventoryPage() {
  const { t, i18n } = useTranslation();
  const { selectedBusiness, selectedBusinessId } = useBusiness();
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [movementOpen, setMovementOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [deleteError, setDeleteError] = useState<Error | null>(null);

  // Item form
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [uom, setUom] = useState('PCS');
  const [initialQty, setInitialQty] = useState('0');
  const [unitCost, setUnitCost] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [reorderThreshold, setReorderThreshold] = useState('');

  // Movement form
  const [moveType, setMoveType] = useState<InventoryMovementType>('PURCHASE');
  const [moveDelta, setMoveDelta] = useState('');
  const [moveNote, setMoveNote] = useState('');

  const invQuery = useInventoryQuery(selectedBusinessId, {
    page,
    page_size: 25,
    search: searchTerm.trim() || undefined,
    low_stock: lowStockOnly || undefined,
  });
  const movementsQuery = useInventoryMovementsQuery(selectedBusinessId, selectedItem?.id ?? null);
  const {
    createInventoryItem,
    updateInventoryItem,
    deleteInventoryItem,
    recordInventoryMovement,
  } = useBusinessMutations(selectedBusinessId);

  const rows = useMemo(() => invQuery.data?.items ?? [], [invQuery.data?.items]);
  const currency = selectedBusiness?.preferred_currency || 'INR';

  const summary = useMemo(() => {
    let lowCount = 0;
    let estValue = 0;
    for (const item of rows) {
      const qty = parseDecimalDisplay(item.current_stock_quantity);
      if (
        item.reorder_threshold !== null &&
        qty <= parseDecimalDisplay(item.reorder_threshold)
      ) {
        lowCount += 1;
      }
      if (item.unit_cost !== null) {
        estValue += qty * parseDecimalDisplay(item.unit_cost);
      }
    }
    return {
      totalCount: invQuery.data?.pagination?.count ?? rows.length,
      lowCount,
      estValue,
    };
  }, [invQuery.data?.pagination?.count, rows]);

  if (!selectedBusinessId) {
    return (
      <EmptyState
        icon={<Boxes className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('common.selectBusinessFirst')}
      />
    );
  }

  const openCreateItem = () => {
    setEditingItem(null);
    setName('');
    setSku('');
    setUom('PCS');
    setInitialQty('0');
    setUnitCost('');
    setSellingPrice('');
    setReorderThreshold('');
    setItemModalOpen(true);
  };

  const openEditItem = (item: InventoryItem) => {
    setEditingItem(item);
    setName(item.name);
    setSku(item.sku);
    setUom(item.unit_of_measurement);
    setInitialQty(item.current_stock_quantity);
    setUnitCost(item.unit_cost ?? '');
    setSellingPrice(item.selling_price ?? '');
    setReorderThreshold(item.reorder_threshold ?? '');
    setSelectedItem(null);
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (editingItem) {
      await updateInventoryItem.mutateAsync({
        id: editingItem.id,
        payload: {
          name: name.trim(),
          sku: sku.trim().toUpperCase(),
          unit_of_measurement: uom.trim().toUpperCase() || 'PCS',
          unit_cost: unitCost.trim() ? unitCost.trim() : null,
          selling_price: sellingPrice.trim() ? sellingPrice.trim() : null,
          reorder_threshold: reorderThreshold.trim() ? reorderThreshold.trim() : null,
        },
      });
    } else {
      await createInventoryItem.mutateAsync({
        name: name.trim(),
        sku: sku.trim().toUpperCase(),
        unit_of_measurement: uom.trim().toUpperCase() || 'PCS',
        current_stock_quantity: initialQty.trim() || '0',
        unit_cost: unitCost.trim() ? unitCost.trim() : null,
        selling_price: sellingPrice.trim() ? sellingPrice.trim() : null,
        reorder_threshold: reorderThreshold.trim() ? reorderThreshold.trim() : null,
        currency,
      });
    }
    setItemModalOpen(false);
  };

  const handleRecordMovement = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    await recordInventoryMovement.mutateAsync({
      itemId: selectedItem.id,
      payload: {
        movement_type: moveType,
        quantity_delta: moveDelta.trim(),
        reference_note: moveNote.trim(),
        occurred_at: new Date().toISOString(),
      },
    });
    setMovementOpen(false);
    setMoveDelta('');
    setMoveNote('');
    void movementsQuery.refetch();
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteInventoryItem.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
      setSelectedItem(null);
    } catch (err) {
      setDeleteError(err as Error);
    }
  };

  const columns: FinancialColumn<InventoryItem>[] = [
    { key: 'sku', header: 'SKU', render: (item) => <span className="font-mono font-semibold">{item.sku}</span> },
    { key: 'name', header: 'Item Name', render: (item) => <span className="font-medium">{item.name}</span> },
    {
      key: 'stock',
      header: 'Current Stock',
      align: 'right',
      render: (item) => {
        const low =
          item.reorder_threshold !== null &&
          parseDecimalDisplay(item.current_stock_quantity) <=
            parseDecimalDisplay(item.reorder_threshold);
        return (
          <div className="inline-flex items-center gap-2">
            <span className="font-mono tabular-nums">
              {item.current_stock_quantity} {item.unit_of_measurement}
            </span>
            {low && <StatusBadge tone="warn">Low</StatusBadge>}
          </div>
        );
      },
    },
    {
      key: 'unit_cost',
      header: 'Purchase Cost',
      align: 'right',
      render: (item) => <CurrencyDisplay amount={item.unit_cost} currency={item.currency} />,
    },
    {
      key: 'selling_price',
      header: 'Selling Price',
      align: 'right',
      render: (item) => <CurrencyDisplay amount={item.selling_price} currency={item.currency} />,
    },
    {
      key: 'threshold',
      header: 'Reorder At',
      align: 'right',
      render: (item) => (
        <span className="font-mono text-ink-muted">{item.reorder_threshold ?? '—'}</span>
      ),
    },
  ];

  const itemFormError = (createInventoryItem.error || updateInventoryItem.error) as Error | null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('records.inventory.title')}
        subtitle={t('records.inventory.subtitle')}
        actions={
          <Button variant="primary" size="sm" onClick={openCreateItem}>
            <Plus className="h-4 w-4" />
            {t('records.inventory.addItem')}
          </Button>
        }
      />

      <SummaryStatStrip
        items={[
          { label: 'Matching SKUs', value: summary.totalCount },
          {
            label: 'Low Stock (This Page)',
            value: summary.lowCount,
            tone: summary.lowCount > 0 ? 'warn' : 'positive',
          },
          {
            label: 'Page Stock Value (at Cost)',
            value: formatCurrencyFull(summary.estValue, currency),
            tone: 'brand',
          },
          {
            label: 'Items Displayed',
            value: rows.length,
          },
        ]}
      />

      {deleteError && <ErrorState error={deleteError} />}

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={searchTerm}
          onChange={(val) => {
            setSearchTerm(val);
            setPage(1);
          }}
          placeholder="Search SKU or item name…"
          ariaLabel="Search inventory"
          className="sm:max-w-sm sm:flex-1"
        />
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-muted">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => {
              setLowStockOnly(e.target.checked);
              setPage(1);
            }}
            className="h-4 w-4 rounded border-border accent-brand"
          />
          Low stock only
        </label>
      </div>

      <FinancialTable
        columns={columns}
        rows={rows}
        rowKey={(i) => i.id}
        isLoading={invQuery.isLoading}
        error={invQuery.error}
        onRetry={() => void invQuery.refetch()}
        pagination={invQuery.data?.pagination}
        onPageChange={setPage}
        onRowClick={(item) => setSelectedItem(item)}
        emptyTitle="No inventory items found"
        emptyBody="Add SKUs and stock levels to track purchase, sale, adjustment, and return movements."
      />

      {/* Detail & Movement History Modal */}
      <Modal
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={selectedItem ? `${selectedItem.name} (${selectedItem.sku})` : 'Inventory Item'}
        subtitle={
          selectedItem
            ? `Current stock: ${selectedItem.current_stock_quantity} ${selectedItem.unit_of_measurement}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedItem && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => openEditItem(selectedItem)}>
                  {t('common.edit')}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteTarget(selectedItem);
                  }}
                  className="text-danger hover:bg-danger-soft/50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
              </div>
              <Button variant="primary" size="sm" onClick={() => setMovementOpen(true)}>
                <ArrowLeftRight className="h-3.5 w-3.5" />
                {t('records.inventory.recordMovement')}
              </Button>
            </div>

            {movementsQuery.error && <ErrorState error={movementsQuery.error} />}
            {(movementsQuery.data ?? []).length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-5 text-center text-ink-subtle">
                No stock movements recorded for this item yet.
              </p>
            ) : (
              <div className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {(movementsQuery.data ?? []).map((m) => (
                  <div key={m.id} className="flex items-center justify-between px-4 py-2.5">
                    <div>
                      <p className="font-semibold text-ink">{m.movement_type}</p>
                      <p className="text-[11px] text-ink-subtle">
                        {formatTimestamp(m.occurred_at, i18n.language)} · {m.reference_note || '—'}
                      </p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="font-semibold text-ink">Delta: {m.quantity_delta}</p>
                      <p className="text-[11px] text-ink-subtle">After: {m.quantity_after}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Record Movement Modal */}
      <Modal
        open={movementOpen}
        onClose={() => setMovementOpen(false)}
        title={t('records.inventory.recordMovement')}
      >
        <form onSubmit={handleRecordMovement} className="space-y-4">
          {recordInventoryMovement.error && (
            <ErrorState error={recordInventoryMovement.error as Error} />
          )}
          <FormField id="move-type" label="Movement type" required>
            <select
              id="move-type"
              value={moveType}
              onChange={(e) => setMoveType(e.target.value as InventoryMovementType)}
              className={INPUT_CLASSES}
            >
              <option value="PURCHASE">Purchase (+)</option>
              <option value="SALE">Sale (-)</option>
              <option value="ADJUSTMENT">Adjustment (+/-)</option>
              <option value="RETURN">Return (+/-)</option>
            </select>
          </FormField>
          <FormField id="move-delta" label="Quantity delta" required>
            <input
              id="move-delta"
              type="number"
              step="0.0001"
              required
              value={moveDelta}
              onChange={(e) => setMoveDelta(e.target.value)}
              className={`${INPUT_CLASSES} font-mono`}
            />
          </FormField>
          <FormField id="move-note" label="Reference note">
            <input
              id="move-note"
              type="text"
              value={moveNote}
              onChange={(e) => setMoveNote(e.target.value)}
              className={INPUT_CLASSES}
            />
          </FormField>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={() => setMovementOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={recordInventoryMovement.isPending}>
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Item Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? 'Edit Inventory Item' : t('records.inventory.addItem')}
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          {itemFormError && <ErrorState error={itemFormError} />}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="inv-item-name" label="Item name" required>
              <input
                id="inv-item-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
            <FormField id="inv-item-sku" label="SKU" required>
              <input
                id="inv-item-sku"
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className={`${INPUT_CLASSES} font-mono uppercase`}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="inv-item-uom" label="Unit" required>
              <input
                id="inv-item-uom"
                type="text"
                required
                value={uom}
                onChange={(e) => setUom(e.target.value)}
                className={INPUT_CLASSES}
              />
            </FormField>
            {!editingItem && (
              <FormField id="inv-item-qty" label="Initial stock">
                <input
                  id="inv-item-qty"
                  type="number"
                  step="0.0001"
                  min="0"
                  value={initialQty}
                  onChange={(e) => setInitialQty(e.target.value)}
                  className={`${INPUT_CLASSES} font-mono`}
                />
              </FormField>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField id="inv-item-cost" label="Purchase cost">
              <input
                id="inv-item-cost"
                type="number"
                step="0.0001"
                min="0"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
              />
            </FormField>
            <FormField id="inv-item-price" label="Selling price">
              <input
                id="inv-item-price"
                type="number"
                step="0.0001"
                min="0"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
              />
            </FormField>
            <FormField id="inv-item-threshold" label="Reorder threshold">
              <input
                id="inv-item-threshold"
                type="number"
                step="0.0001"
                min="0"
                value={reorderThreshold}
                onChange={(e) => setReorderThreshold(e.target.value)}
                className={`${INPUT_CLASSES} font-mono`}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={() => setItemModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={createInventoryItem.isPending || updateInventoryItem.isPending}
            >
              {t('common.save')}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Inventory Item"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}" (${deleteTarget.sku})? Items with recorded stock movements cannot be deleted.`
            : ''
        }
        confirmLabel="Delete"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        isLoading={deleteInventoryItem.isPending}
      />
    </div>
  );
}
