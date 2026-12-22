import { requestData } from './client';
import { API_ENDPOINTS } from './endpoints';
import type { DataSourceType, ProcessingStatus } from '../types/api';

export type ImportRowStatus = 'VALID' | 'WARNING' | 'DUPLICATE_CANDIDATE' | 'INVALID';

export interface ImportValidationSummary {
  total: number;
  valid: number;
  warning: number;
  duplicate_candidate: number;
  invalid: number;
  total_valid_amount: string;
}

export interface ImportNormalizedRow {
  transaction_date: string | null;
  description: string;
  amount: string | null;
  direction: 'CREDIT' | 'DEBIT' | null;
  transaction_type: string;
  category: string;
  counterparty: string;
  external_reference: string;
  currency: string;
}

export interface ImportValidatedRow {
  row_number: number;
  status: ImportRowStatus;
  original: Record<string, string>;
  normalized: ImportNormalizedRow;
  errors: string[];
  warnings: string[];
  duplicate_reason: string | null;
}

export interface ImportResultPayload {
  import_id: string;
  filename: string;
  status: ProcessingStatus;
  total_rows: number;
  imported_count: number;
  skipped_count: number;
  failed_count: number;
  failures: Array<{ row_number: number; error: string }>;
}

export interface ImportInspectionPayload {
  import_id: string;
  filename: string;
  source_type: DataSourceType;
  processing_status: ProcessingStatus;
  uploaded_at: string;
  headers: string[];
  total_rows: number;
  empty_columns: string[];
  suggested_mapping: Record<string, string>;
  mapping: Record<string, string>;
  preview_rows: Array<Record<string, string>>;
  validation_summary: ImportValidationSummary | null;
  import_result: ImportResultPayload | null;
}

export interface ImportValidationPayload {
  import_id: string;
  summary: ImportValidationSummary;
  rows: ImportValidatedRow[];
}

export interface ImportHistoryItem {
  id: string;
  business: string;
  filename: string;
  source_type: DataSourceType;
  processing_status: ProcessingStatus;
  uploaded_at: string;
  total_rows: number;
  imported_count: number;
  skipped_count: number;
  failed_count: number;
  validation_summary: ImportValidationSummary | null;
  import_result: ImportResultPayload | null;
}

export function listImportHistory(
  businessId: string,
  signal?: AbortSignal,
): Promise<ImportHistoryItem[]> {
  return requestData<ImportHistoryItem[]>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.imports(businessId),
    signal,
  });
}

export function getImportDetail(
  businessId: string,
  importId: string,
  signal?: AbortSignal,
): Promise<ImportInspectionPayload> {
  return requestData<ImportInspectionPayload>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.importDetail(businessId, importId),
    signal,
  });
}

export function uploadImportFile(
  businessId: string,
  file: File,
  sourceType: DataSourceType,
  onUploadProgress?: (percent: number) => void,
): Promise<ImportInspectionPayload> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('source_type', sourceType);
  return requestData<ImportInspectionPayload>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.importUpload(businessId),
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (evt) => {
      if (onUploadProgress && evt.total) {
        onUploadProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    },
  });
}

export function saveImportMapping(
  businessId: string,
  importId: string,
  mapping: Record<string, string>,
): Promise<ImportInspectionPayload> {
  return requestData<ImportInspectionPayload>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.importMapping(businessId, importId),
    data: { mapping },
  });
}

export function validateImport(
  businessId: string,
  importId: string,
): Promise<ImportValidationPayload> {
  return requestData<ImportValidationPayload>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.importValidate(businessId, importId),
  });
}

export function confirmImport(
  businessId: string,
  importId: string,
  payload: { approved_row_numbers?: number[]; include_duplicates?: boolean },
): Promise<ImportResultPayload> {
  return requestData<ImportResultPayload>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.importConfirm(businessId, importId),
    data: payload,
  });
}
