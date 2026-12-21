import { apiClient } from './client';
import type { ApiMeta, ApiSuccessEnvelope } from './types';
import type {
  DataSourceType,
  FinancialDataSource,
  FinancialTransaction,
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  LoanLiability,
  LoanStatus,
  LoanType,
  ProcessingStatus,
  ReconciliationStatus,
  RepaymentFrequency,
  TransactionDirection,
  TransactionType,
} from '../types/api';

export interface PaginatedResult<T> {
  items: T[];
  pagination: NonNullable<ApiMeta['pagination']>;
}

export interface TransactionFilters {
  page?: number;
  page_size?: number;
  transaction_type?: TransactionType | '';
  category?: string;
  direction?: TransactionDirection | '';
  reconciliation_status?: ReconciliationStatus | '';
  date_from?: string;
  date_to?: string;
}

export interface TransactionCreatePayload {
  transaction_date: string;
  description?: string;
  transaction_type: TransactionType;
  category?: string;
  amount: string;
  currency?: string;
  direction: TransactionDirection;
  counterparty?: string;
  external_reference?: string;
  idempotency_key?: string | null;
  customer?: string | null;
  supplier?: string | null;
  data_source?: string | null;
  reconciliation_status?: ReconciliationStatus;
}

export async function listTransactions(
  businessId: string,
  filters: TransactionFilters = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<FinancialTransaction>> {
  const params = Object.fromEntries(
    Object.entries(filters).filter(([, v]) => v !== undefined && v !== ''),
  );
  const response = await apiClient.get<ApiSuccessEnvelope<FinancialTransaction[]>>(
    `/businesses/${businessId}/transactions/`,
    { params, signal },
  );
  return {
    items: response.data.data,
    pagination: response.data.meta.pagination ?? {
      count: response.data.data.length,
      page: 1,
      page_size: response.data.data.length || 25,
      total_pages: 1,
      next: null,
      previous: null,
    },
  };
}

export async function createTransaction(
  businessId: string,
  payload: TransactionCreatePayload,
): Promise<FinancialTransaction> {
  const response = await apiClient.post<ApiSuccessEnvelope<FinancialTransaction>>(
    `/businesses/${businessId}/transactions/`,
    payload,
  );
  return response.data.data;
}

export async function updateTransaction(
  businessId: string,
  txId: string,
  payload: Partial<TransactionCreatePayload>,
): Promise<FinancialTransaction> {
  const response = await apiClient.patch<ApiSuccessEnvelope<FinancialTransaction>>(
    `/businesses/${businessId}/transactions/${txId}/`,
    payload,
  );
  return response.data.data;
}

export async function listDataSources(
  businessId: string,
  params: { page?: number; page_size?: number; source_type?: DataSourceType | '' } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<FinancialDataSource>> {
  const cleaned = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== ''),
  );
  const response = await apiClient.get<ApiSuccessEnvelope<FinancialDataSource[]>>(
    `/businesses/${businessId}/data-sources/`,
    { params: cleaned, signal },
  );
  return {
    items: response.data.data,
    pagination: response.data.meta.pagination ?? {
      count: response.data.data.length,
      page: 1,
      page_size: 25,
      total_pages: 1,
      next: null,
      previous: null,
    },
  };
}

export async function createDataSource(
  businessId: string,
  payload: {
    source_type: DataSourceType;
    original_filename: string;
    file_storage_ref: string;
    file_checksum_sha256?: string;
    processing_status?: ProcessingStatus;
    reporting_period_start?: string | null;
    reporting_period_end?: string | null;
    reporting_period_label?: string;
  },
): Promise<FinancialDataSource> {
  const response = await apiClient.post<ApiSuccessEnvelope<FinancialDataSource>>(
    `/businesses/${businessId}/data-sources/`,
    payload,
  );
  return response.data.data;
}

export async function listInventoryItems(
  businessId: string,
  params: { page?: number; page_size?: number } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<InventoryItem>> {
  const response = await apiClient.get<ApiSuccessEnvelope<InventoryItem[]>>(
    `/businesses/${businessId}/inventory/`,
    { params, signal },
  );
  return {
    items: response.data.data,
    pagination: response.data.meta.pagination ?? {
      count: response.data.data.length,
      page: 1,
      page_size: 25,
      total_pages: 1,
      next: null,
      previous: null,
    },
  };
}

export async function createInventoryItem(
  businessId: string,
  payload: {
    name: string;
    sku: string;
    unit_of_measurement: string;
    current_stock_quantity?: string;
    unit_cost?: string | null;
    selling_price?: string | null;
    reorder_threshold?: string | null;
    currency?: string;
  },
): Promise<InventoryItem> {
  const response = await apiClient.post<ApiSuccessEnvelope<InventoryItem>>(
    `/businesses/${businessId}/inventory/`,
    payload,
  );
  return response.data.data;
}

export async function listInventoryMovements(
  businessId: string,
  itemId: string,
  signal?: AbortSignal,
): Promise<InventoryMovement[]> {
  const response = await apiClient.get<ApiSuccessEnvelope<InventoryMovement[]>>(
    `/businesses/${businessId}/inventory/${itemId}/movements/`,
    { params: { page_size: 50 }, signal },
  );
  return response.data.data;
}

export async function recordInventoryMovement(
  businessId: string,
  itemId: string,
  payload: {
    movement_type: InventoryMovementType;
    quantity_delta: string;
    unit_cost_at_movement?: string | null;
    reference_note?: string;
    occurred_at: string;
  },
): Promise<InventoryMovement> {
  const response = await apiClient.post<ApiSuccessEnvelope<InventoryMovement>>(
    `/businesses/${businessId}/inventory/${itemId}/movements/`,
    payload,
  );
  return response.data.data;
}

export interface LoanWritePayload {
  lender_name: string;
  loan_type: LoanType;
  principal_amount?: string | null;
  outstanding_amount?: string | null;
  interest_rate?: string | null;
  emi_amount?: string | null;
  repayment_frequency?: RepaymentFrequency;
  currency?: string;
  start_date?: string | null;
  maturity_date?: string | null;
  next_payment_date?: string | null;
  loan_status?: LoanStatus;
  notes?: string;
}

export async function listLoans(
  businessId: string,
  params: { page?: number; page_size?: number } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<LoanLiability>> {
  const response = await apiClient.get<ApiSuccessEnvelope<LoanLiability[]>>(
    `/businesses/${businessId}/loans/`,
    { params, signal },
  );
  return {
    items: response.data.data,
    pagination: response.data.meta.pagination ?? {
      count: response.data.data.length,
      page: 1,
      page_size: 25,
      total_pages: 1,
      next: null,
      previous: null,
    },
  };
}

export async function createLoan(
  businessId: string,
  payload: LoanWritePayload,
): Promise<LoanLiability> {
  const response = await apiClient.post<ApiSuccessEnvelope<LoanLiability>>(
    `/businesses/${businessId}/loans/`,
    payload,
  );
  return response.data.data;
}

export async function updateLoan(
  businessId: string,
  loanId: string,
  payload: Partial<LoanWritePayload>,
): Promise<LoanLiability> {
  const response = await apiClient.patch<ApiSuccessEnvelope<LoanLiability>>(
    `/businesses/${businessId}/loans/${loanId}/`,
    payload,
  );
  return response.data.data;
}
