import { useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  UploadCloud,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  confirmImport,
  saveImportMapping,
  uploadImportFile,
  validateImport,
  type ImportInspectionPayload,
  type ImportResultPayload,
  type ImportRowStatus,
  type ImportValidationPayload,
} from '../../api/imports';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { CurrencyDisplay } from '../../components/ui/CurrencyDisplay';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { StatusBadge, type StatusTone } from '../../components/ui/StatusBadge';
import { SummaryStatStrip } from '../../components/ui/SummaryStatStrip';
import { DATA_SOURCE_TYPES, type DataSourceType } from '../../types/api';
import { formatCurrencyFull } from '../../utils/currency';
import { formatEnumLabel } from '../../utils/format';

const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const MAPPING_FIELDS: Array<{ key: string; label: string; required?: boolean; hint?: string }> = [
  { key: 'transaction_date', label: 'Transaction Date', required: true },
  { key: 'description', label: 'Description / Narration' },
  { key: 'amount', label: 'Single Amount Column', hint: 'Or map Debit / Credit columns below' },
  { key: 'debit_amount', label: 'Debit / Outflow Column' },
  { key: 'credit_amount', label: 'Credit / Inflow Column' },
  { key: 'direction', label: 'Direction (CR / DR)' },
  { key: 'transaction_type', label: 'Transaction Type' },
  { key: 'category', label: 'Category' },
  { key: 'counterparty', label: 'Customer / Supplier' },
  { key: 'external_reference', label: 'Reference Number (UTR / Cheque)' },
];

type WizardStep = 'upload' | 'mapping' | 'review' | 'result';

interface FinancialImportWizardProps {
  businessId: string;
  currency: string;
  onImportComplete: () => void;
}

function toneForRowStatus(status: ImportRowStatus): StatusTone {
  switch (status) {
    case 'VALID':
      return 'positive';
    case 'WARNING':
      return 'warn';
    case 'DUPLICATE_CANDIDATE':
      return 'brand';
    case 'INVALID':
      return 'danger';
  }
}

export function FinancialImportWizard({
  businessId,
  currency,
  onImportComplete,
}: FinancialImportWizardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<WizardStep>('upload');
  const [isDragging, setIsDragging] = useState(false);
  const [sourceType, setSourceType] = useState<DataSourceType>('BANK_STATEMENT');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const [inspection, setInspection] = useState<ImportInspectionPayload | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState<ImportValidationPayload | null>(null);
  const [approvedRows, setApprovedRows] = useState<Set<number>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<ImportResultPayload | null>(null);

  const validateSelectedFile = (file: File): string | null => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx')) {
      return 'Unsupported file format. Select a .csv or .xlsx file.';
    }
    if (file.size > MAX_SIZE_BYTES) {
      return 'File exceeds the 5 MB upload limit.';
    }
    return null;
  };

  const handleFilePick = (file: File | null) => {
    setError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const validationErr = validateSelectedFile(file);
    if (validationErr) {
      setSelectedFile(null);
      setError(new Error(validationErr));
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    handleFilePick(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setError(null);
    setIsBusy(true);
    setUploadProgress(0);
    try {
      const data = await uploadImportFile(businessId, selectedFile, sourceType, setUploadProgress);
      setInspection(data);
      setMapping(data.suggested_mapping ?? {});
      setStep('mapping');
    } catch (err) {
      setError(err as Error);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveAndValidate = async () => {
    if (!inspection) return;
    setError(null);
    setIsBusy(true);
    try {
      await saveImportMapping(businessId, inspection.import_id, mapping);
      const valRes = await validateImport(businessId, inspection.import_id);
      setValidation(valRes);
      const defaultApproved = new Set<number>(
        valRes.rows
          .filter((r) => r.status === 'VALID' || r.status === 'WARNING')
          .map((r) => r.row_number),
      );
      setApprovedRows(defaultApproved);
      setStep('review');
    } catch (err) {
      setError(err as Error);
    } finally {
      setIsBusy(false);
    }
  };

  const toggleRowApproval = (rowNum: number) => {
    setApprovedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowNum)) next.delete(rowNum);
      else next.add(rowNum);
      return next;
    });
  };

  const handleConfirmImport = async () => {
    if (!inspection) return;
    setError(null);
    setIsBusy(true);
    try {
      const res = await confirmImport(businessId, inspection.import_id, {
        approved_row_numbers: Array.from(approvedRows),
        include_duplicates: true,
      });
      setResult(res);
      setConfirmOpen(false);
      setStep('result');
      onImportComplete();
    } catch (err) {
      setError(err as Error);
      setConfirmOpen(false);
    } finally {
      setIsBusy(false);
    }
  };

  const resetWizard = () => {
    setStep('upload');
    setSelectedFile(null);
    setUploadProgress(0);
    setInspection(null);
    setMapping({});
    setValidation(null);
    setApprovedRows(new Set());
    setResult(null);
    setError(null);
  };

  const steps: Array<{ id: WizardStep; label: string }> = [
    { id: 'upload', label: '1. Upload' },
    { id: 'mapping', label: '2. Map Columns' },
    { id: 'review', label: '3. Validate & Review' },
    { id: 'result', label: '4. Results' },
  ];

  return (
    <div className="space-y-5">
      {/* Stepper */}
      <nav
        aria-label="Import workflow steps"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-3"
      >
        {steps.map((s) => {
          const active = step === s.id;
          return (
            <span
              key={s.id}
              aria-current={active ? 'step' : undefined}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                active ? 'bg-brand text-white' : 'bg-canvas text-ink-muted'
              }`}
            >
              {s.label}
            </span>
          );
        })}
      </nav>

      {error && <ErrorState error={error} />}

      {/* Step 1: Upload */}
      {step === 'upload' && (
        <Card>
          <CardHeader>
            <div>
              <h3 className="text-sm font-semibold text-ink">Upload Financial Spreadsheet</h3>
              <p className="text-xs text-ink-subtle">
                Supported formats: UTF-8 CSV (.csv) and Excel (.xlsx). Max 5 MB / 2,000 rows. PDF &amp; OCR arrive in Phase 23.
              </p>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            <FormField id="imp-source-type" label="Source Type" required>
              <select
                id="imp-source-type"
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

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                isDragging ? 'border-brand bg-brand-soft/40' : 'border-border bg-canvas/50'
              }`}
            >
              <UploadCloud className="mb-3 h-8 w-8 text-brand" />
              <p className="text-sm font-medium text-ink">
                Drag and drop your CSV or Excel file here
              </p>
              <p className="mt-1 text-xs text-ink-subtle">or browse from your computer</p>
              <input
                ref={inputRef}
                type="file"
                accept=".csv,.xlsx"
                aria-label="Upload CSV or Excel file"
                className="sr-only"
                onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => inputRef.current?.click()}
              >
                Choose File
              </Button>
              {selectedFile && (
                <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink">
                  <FileSpreadsheet className="h-4 w-4 text-brand" />
                  <span className="font-medium">{selectedFile.name}</span>
                  <span className="text-ink-subtle">
                    ({(selectedFile.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
              )}
            </div>

            {isBusy && uploadProgress > 0 && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-ink-muted">
                  <span>Uploading…</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-subtle">
                  <div
                    className="h-full rounded-full bg-brand transition-[width]"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <Button
                variant="primary"
                disabled={!selectedFile || isBusy}
                onClick={() => void handleUpload()}
              >
                <span>{isBusy ? 'Inspecting…' : 'Upload & Inspect'}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Step 2: Map Columns & Preview */}
      {step === 'mapping' && inspection && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Map Columns — {inspection.filename}
                </h3>
                <p className="text-xs text-ink-subtle">
                  Detected {inspection.total_rows} rows and {inspection.headers.length} columns.
                  {inspection.empty_columns.length > 0 &&
                    ` Empty columns: ${inspection.empty_columns.join(', ')}.`}
                </p>
              </div>
              <StatusBadge tone="brand">{inspection.total_rows} rows</StatusBadge>
            </CardHeader>
            <CardBody className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {MAPPING_FIELDS.map((field) => (
                <FormField
                  key={field.key}
                  id={`map-${field.key}`}
                  label={field.label}
                  required={field.required}
                  hint={field.hint}
                >
                  <select
                    id={`map-${field.key}`}
                    value={mapping[field.key] ?? ''}
                    onChange={(e) =>
                      setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className={INPUT_CLASSES}
                  >
                    <option value="">— Not mapped —</option>
                    {inspection.headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </FormField>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="text-sm font-semibold text-ink">
                Raw File Preview (First {inspection.preview_rows.length} rows)
              </h3>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="border-b border-border bg-canvas/80 text-[11px] text-ink-subtle uppercase">
                  <tr>
                    {inspection.headers.map((h) => (
                      <th key={h} className="px-3 py-2 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {inspection.preview_rows.slice(0, 8).map((row, idx) => (
                    <tr key={idx}>
                      {inspection.headers.map((h) => (
                        <td key={h} className="px-3 py-2 whitespace-nowrap text-ink-muted">
                          {row[h] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="flex items-center justify-between">
            <Button variant="secondary" onClick={resetWizard}>
              <ArrowLeft className="h-4 w-4" />
              Start Over
            </Button>
            <Button
              variant="primary"
              disabled={isBusy}
              onClick={() => void handleSaveAndValidate()}
            >
              <span>{isBusy ? 'Validating…' : 'Validate & Review'}</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Validation Review */}
      {step === 'review' && validation && (
        <div className="space-y-5">
          <SummaryStatStrip
            items={[
              { label: 'Total Rows', value: validation.summary.total },
              {
                label: 'Valid / Warnings',
                value: `${validation.summary.valid} / ${validation.summary.warning}`,
                tone: 'positive',
              },
              {
                label: 'Duplicates / Invalid',
                value: `${validation.summary.duplicate_candidate} / ${validation.summary.invalid}`,
                tone:
                  validation.summary.invalid > 0 || validation.summary.duplicate_candidate > 0
                    ? 'warn'
                    : 'default',
              },
              {
                label: 'Total Valid Amount',
                value: formatCurrencyFull(validation.summary.total_valid_amount, currency),
                tone: 'brand',
              },
            ]}
          />

          <Card>
            <CardHeader>
              <div>
                <h3 className="text-sm font-semibold text-ink">Review Normalized Rows</h3>
                <p className="text-xs text-ink-subtle">
                  {approvedRows.size} row(s) selected for import. Invalid rows cannot be imported.
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setStep('mapping')}>
                  Edit Mapping
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={approvedRows.size === 0 || isBusy}
                  onClick={() => setConfirmOpen(true)}
                >
                  Confirm Import ({approvedRows.size})
                </Button>
              </div>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-border bg-canvas/80 text-[11px] text-ink-subtle uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Import</th>
                    <th className="px-3 py-2.5">Row</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Description</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5">Messages</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {validation.rows.map((row) => {
                    const isInvalid = row.status === 'INVALID';
                    return (
                      <tr key={row.row_number} className={isInvalid ? 'bg-danger-soft/20' : ''}>
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            disabled={isInvalid}
                            checked={approvedRows.has(row.row_number)}
                            onChange={() => toggleRowApproval(row.row_number)}
                            aria-label={`Include row ${row.row_number}`}
                            className="h-4 w-4 accent-brand"
                          />
                        </td>
                        <td className="px-3 py-2.5 font-mono text-ink-subtle">#{row.row_number}</td>
                        <td className="px-3 py-2.5">
                          <StatusBadge tone={toneForRowStatus(row.status)}>
                            {formatEnumLabel(row.status)}
                          </StatusBadge>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {row.normalized.transaction_date || '—'}
                        </td>
                        <td className="max-w-[220px] truncate px-3 py-2.5">
                          {row.normalized.description || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {row.normalized.amount ? (
                            <CurrencyDisplay
                              amount={row.normalized.amount}
                              currency={row.normalized.currency}
                            />
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="max-w-[280px] px-3 py-2.5 text-[11px]">
                          {row.errors.map((e, i) => (
                            <p key={i} className="text-danger">
                              {e}
                            </p>
                          ))}
                          {row.duplicate_reason && (
                            <p className="text-brand">{row.duplicate_reason}</p>
                          )}
                          {row.warnings.map((w, i) => (
                            <p key={i} className="text-warn">
                              {w}
                            </p>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <ConfirmDialog
            open={confirmOpen}
            title="Confirm Transaction Import"
            message={`Import ${approvedRows.size} approved row(s) from "${inspection?.filename}" into the active business ledger?`}
            confirmLabel="Import Records"
            onConfirm={() => void handleConfirmImport()}
            onCancel={() => setConfirmOpen(false)}
            isLoading={isBusy}
          />
        </div>
      )}

      {/* Step 4: Results */}
      {step === 'result' && result && (
        <Card>
          <CardBody className="space-y-5 py-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-positive-soft text-positive">
              {result.failed_count > 0 ? (
                <AlertTriangle className="h-6 w-6 text-warn" />
              ) : (
                <CheckCircle2 className="h-6 w-6" />
              )}
            </div>
            <div>
              <h3 className="text-lg font-semibold text-ink">Import Completed</h3>
              <p className="mt-1 text-xs text-ink-muted">
                {result.filename} — Status: {formatEnumLabel(result.status)}
              </p>
            </div>
            <SummaryStatStrip
              items={[
                { label: 'Total Rows', value: result.total_rows },
                { label: 'Imported', value: result.imported_count, tone: 'positive' },
                { label: 'Skipped', value: result.skipped_count, tone: 'warn' },
                {
                  label: 'Failed',
                  value: result.failed_count,
                  tone: result.failed_count > 0 ? 'danger' : 'default',
                },
              ]}
            />
            <div className="flex flex-wrap justify-center gap-3">
              <Button variant="secondary" onClick={resetWizard}>
                Import Another File
              </Button>
              <Link
                to="/transactions"
                className="inline-flex min-h-9 items-center justify-center rounded-lg bg-brand px-4 text-xs font-medium text-white hover:bg-brand-hover"
              >
                View Transactions
              </Link>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
