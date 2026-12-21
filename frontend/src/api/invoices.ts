import { apiClient } from './client';
import type { ApiSuccessEnvelope } from './types';
import type { PaginatedResult } from './financialData';
import type {
  Customer,
  Invoice,
  InvoicePayment,
  InvoicePaymentStatus,
  InvoiceType,
  Supplier,
} from '../types/api';

export interface InvoiceFilters {
  page?: number;
  page_size?: number;
  invoice_type?: InvoiceType | '';
  payment_status?: InvoicePaymentStatus | '';
}

export interface InvoiceCreatePayload {
  invoice_number: string;
  invoice_type: InvoiceType;
  customer?: string | null;
  supplier?: string | null;
  issue_date: string;
  due_date: string;
  total_amount: string;
  tax_amount?: string | null;
  currency?: string;
  payment_status?: InvoicePaymentStatus;
  notes?: string;
}

export async function listInvoices(
  businessId: string,
  filters: InvoiceFilters = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<Invoice>> {
  const params = Object.fromEntries(
    Object.entries(filters).filter(([, v]) => v !== undefined && v !== ''),
  );
  const response = await apiClient.get<ApiSuccessEnvelope<Invoice[]>>(
    `/businesses/${businessId}/invoices/`,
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

export async function createInvoice(
  businessId: string,
  payload: InvoiceCreatePayload,
): Promise<Invoice> {
  const response = await apiClient.post<ApiSuccessEnvelope<Invoice>>(
    `/businesses/${businessId}/invoices/`,
    payload,
  );
  return response.data.data;
}

export async function updateInvoice(
  businessId: string,
  invoiceId: string,
  payload: { due_date?: string; payment_status?: InvoicePaymentStatus; notes?: string },
): Promise<Invoice> {
  const response = await apiClient.patch<ApiSuccessEnvelope<Invoice>>(
    `/businesses/${businessId}/invoices/${invoiceId}/`,
    payload,
  );
  return response.data.data;
}

export async function recordInvoicePayment(
  businessId: string,
  invoiceId: string,
  payload: {
    payment_date: string;
    amount: string;
    payment_reference?: string;
    linked_transaction?: string | null;
    notes?: string;
  },
): Promise<{ payment: InvoicePayment; invoice: Invoice }> {
  const response = await apiClient.post<
    ApiSuccessEnvelope<{ payment: InvoicePayment; invoice: Invoice }>
  >(`/businesses/${businessId}/invoices/${invoiceId}/payments/`, payload);
  return response.data.data;
}

export async function listCustomers(
  businessId: string,
  signal?: AbortSignal,
): Promise<Customer[]> {
  const response = await apiClient.get<ApiSuccessEnvelope<Customer[]>>(
    `/businesses/${businessId}/customers/`,
    { params: { page_size: 100 }, signal },
  );
  return response.data.data;
}

export async function getCustomer(
  businessId: string,
  customerId: string,
  signal?: AbortSignal,
): Promise<Customer> {
  const response = await apiClient.get<ApiSuccessEnvelope<Customer>>(
    `/businesses/${businessId}/customers/${customerId}/`,
    { signal },
  );
  return response.data.data;
}

export async function createCustomer(
  businessId: string,
  payload: {
    name: string;
    customer_identifier?: string;
    contact_email?: string;
    contact_phone?: string;
    industry_or_category?: string;
    notes?: string;
  },
): Promise<Customer> {
  const response = await apiClient.post<ApiSuccessEnvelope<Customer>>(
    `/businesses/${businessId}/customers/`,
    payload,
  );
  return response.data.data;
}

export async function updateCustomer(
  businessId: string,
  customerId: string,
  payload: Partial<Customer>,
): Promise<Customer> {
  const response = await apiClient.patch<ApiSuccessEnvelope<Customer>>(
    `/businesses/${businessId}/customers/${customerId}/`,
    payload,
  );
  return response.data.data;
}

export async function listSuppliers(
  businessId: string,
  signal?: AbortSignal,
): Promise<Supplier[]> {
  const response = await apiClient.get<ApiSuccessEnvelope<Supplier[]>>(
    `/businesses/${businessId}/suppliers/`,
    { params: { page_size: 100 }, signal },
  );
  return response.data.data;
}

export async function getSupplier(
  businessId: string,
  supplierId: string,
  signal?: AbortSignal,
): Promise<Supplier> {
  const response = await apiClient.get<ApiSuccessEnvelope<Supplier>>(
    `/businesses/${businessId}/suppliers/${supplierId}/`,
    { signal },
  );
  return response.data.data;
}

export async function createSupplier(
  businessId: string,
  payload: {
    name: string;
    supplier_identifier?: string;
    contact_email?: string;
    contact_phone?: string;
    category?: string;
    notes?: string;
  },
): Promise<Supplier> {
  const response = await apiClient.post<ApiSuccessEnvelope<Supplier>>(
    `/businesses/${businessId}/suppliers/`,
    payload,
  );
  return response.data.data;
}

export async function updateSupplier(
  businessId: string,
  supplierId: string,
  payload: Partial<Supplier>,
): Promise<Supplier> {
  const response = await apiClient.patch<ApiSuccessEnvelope<Supplier>>(
    `/businesses/${businessId}/suppliers/${supplierId}/`,
    payload,
  );
  return response.data.data;
}
