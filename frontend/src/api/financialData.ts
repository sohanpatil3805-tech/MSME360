import { requestData, requestPaginated } from './client';
import { API_ENDPOINTS } from './endpoints';
import type { PaginatedResult } from './types';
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

export type { PaginatedResult } from './types';

export interface TransactionFilters {
  page?: number;
  page_size?: number;
  transaction_type?: TransactionType | '';
  category?: string;
  direction?: TransactionDirection | '';
  reconciliation_status?: ReconciliationStatus | '';
  date_from?: string;
  date_to?: string;
  search?: string;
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

export function listTransactions(
  businessId: string,
  filters: TransactionFilters = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<FinancialTransaction>> {
  return requestPaginated<FinancialTransaction>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.transactions(businessId),
    params: filters,
    signal,
  });
}

export function createTransaction(
  businessId: string,
  payload: TransactionCreatePayload,
): Promise<FinancialTransaction> {
  return requestData<FinancialTransaction>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.transactions(businessId),
    data: payload,
    idempotencyKey: payload.idempotency_key ?? undefined,
  });
}

export function updateTransaction(
  businessId: string,
  txId: string,
  payload: Partial<TransactionCreatePayload>,
): Promise<FinancialTransaction> {
  return requestData<FinancialTransaction>({
    method: 'PATCH',
    url: API_ENDPOINTS.businesses.transactionDetail(businessId, txId),
    data: payload,
  });
}

export function deleteTransaction(
  businessId: string,
  txId: string,
): Promise<{ deleted: boolean; id: string }> {
  return requestData<{ deleted: boolean; id: string }>({
    method: 'DELETE',
    url: API_ENDPOINTS.businesses.transactionDetail(businessId, txId),
  });
}

export function listDataSources(
  businessId: string,
  params: { page?: number; page_size?: number; source_type?: DataSourceType | '' } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<FinancialDataSource>> {
  return requestPaginated<FinancialDataSource>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.dataSources(businessId),
    params,
    signal,
  });
}

export function createDataSource(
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
  return requestData<FinancialDataSource>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.dataSources(businessId),
    data: payload,
  });
}

export function listInventoryItems(
  businessId: string,
  params: { page?: number; page_size?: number; search?: string; low_stock?: boolean } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<InventoryItem>> {
  return requestPaginated<InventoryItem>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.inventory(businessId),
    params,
    signal,
  });
}

export function createInventoryItem(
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
  return requestData<InventoryItem>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.inventory(businessId),
    data: payload,
  });
}

export function updateInventoryItem(
  businessId: string,
  itemId: string,
  payload: Partial<{
    name: string;
    sku: string;
    unit_of_measurement: string;
    unit_cost: string | null;
    selling_price: string | null;
    reorder_threshold: string | null;
    is_active: boolean;
  }>,
): Promise<InventoryItem> {
  return requestData<InventoryItem>({
    method: 'PATCH',
    url: API_ENDPOINTS.businesses.inventoryDetail(businessId, itemId),
    data: payload,
  });
}

export function deleteInventoryItem(
  businessId: string,
  itemId: string,
): Promise<{ deleted: boolean; id: string }> {
  return requestData<{ deleted: boolean; id: string }>({
    method: 'DELETE',
    url: API_ENDPOINTS.businesses.inventoryDetail(businessId, itemId),
  });
}

export function listInventoryMovements(
  businessId: string,
  itemId: string,
  signal?: AbortSignal,
): Promise<InventoryMovement[]> {
  return requestData<InventoryMovement[]>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.inventoryMovements(businessId, itemId),
    params: { page_size: 50 },
    signal,
  });
}

export function recordInventoryMovement(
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
  return requestData<InventoryMovement>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.inventoryMovements(businessId, itemId),
    data: payload,
  });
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

export function listLoans(
  businessId: string,
  params: {
    page?: number;
    page_size?: number;
    search?: string;
    loan_status?: LoanStatus | '';
    loan_type?: LoanType | '';
  } = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<LoanLiability>> {
  return requestPaginated<LoanLiability>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.loans(businessId),
    params,
    signal,
  });
}

export function createLoan(
  businessId: string,
  payload: LoanWritePayload,
): Promise<LoanLiability> {
  return requestData<LoanLiability>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.loans(businessId),
    data: payload,
  });
}

export function updateLoan(
  businessId: string,
  loanId: string,
  payload: Partial<LoanWritePayload>,
): Promise<LoanLiability> {
  return requestData<LoanLiability>({
    method: 'PATCH',
    url: API_ENDPOINTS.businesses.loanDetail(businessId, loanId),
    data: payload,
  });
}

export function deleteLoan(
  businessId: string,
  loanId: string,
): Promise<{ deleted: boolean; id: string }> {
  return requestData<{ deleted: boolean; id: string }>({
    method: 'DELETE',
    url: API_ENDPOINTS.businesses.loanDetail(businessId, loanId),
  });
}
