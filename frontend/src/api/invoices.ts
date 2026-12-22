import { requestData, requestPaginated } from './client';
import { API_ENDPOINTS } from './endpoints';
import type { PaginatedResult } from './types';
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
  search?: string;
  customer?: string;
  supplier?: string;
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

export function listInvoices(
  businessId: string,
  filters: InvoiceFilters = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<Invoice>> {
  return requestPaginated<Invoice>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.invoices(businessId),
    params: filters,
    signal,
  });
}

export function createInvoice(
  businessId: string,
  payload: InvoiceCreatePayload,
): Promise<Invoice> {
  return requestData<Invoice>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.invoices(businessId),
    data: payload,
  });
}

export function updateInvoice(
  businessId: string,
  invoiceId: string,
  payload: { due_date?: string; payment_status?: InvoicePaymentStatus; notes?: string },
): Promise<Invoice> {
  return requestData<Invoice>({
    method: 'PATCH',
    url: API_ENDPOINTS.businesses.invoiceDetail(businessId, invoiceId),
    data: payload,
  });
}

export function deleteInvoice(
  businessId: string,
  invoiceId: string,
): Promise<{ deleted: boolean; id: string }> {
  return requestData<{ deleted: boolean; id: string }>({
    method: 'DELETE',
    url: API_ENDPOINTS.businesses.invoiceDetail(businessId, invoiceId),
  });
}

export function recordInvoicePayment(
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
  return requestData<{ payment: InvoicePayment; invoice: Invoice }>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.invoicePayments(businessId, invoiceId),
    data: payload,
  });
}

export function listCustomers(
  businessId: string,
  signal?: AbortSignal,
): Promise<Customer[]> {
  return requestData<Customer[]>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.customers(businessId),
    params: { page_size: 100 },
    signal,
  });
}

export function getCustomer(
  businessId: string,
  customerId: string,
  signal?: AbortSignal,
): Promise<Customer> {
  return requestData<Customer>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.customerDetail(businessId, customerId),
    signal,
  });
}

export function createCustomer(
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
  return requestData<Customer>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.customers(businessId),
    data: payload,
  });
}

export function updateCustomer(
  businessId: string,
  customerId: string,
  payload: Partial<Customer>,
): Promise<Customer> {
  return requestData<Customer>({
    method: 'PATCH',
    url: API_ENDPOINTS.businesses.customerDetail(businessId, customerId),
    data: payload,
  });
}

export function deleteCustomer(
  businessId: string,
  customerId: string,
): Promise<{ deleted: boolean; id: string }> {
  return requestData<{ deleted: boolean; id: string }>({
    method: 'DELETE',
    url: API_ENDPOINTS.businesses.customerDetail(businessId, customerId),
  });
}

export function listSuppliers(
  businessId: string,
  signal?: AbortSignal,
): Promise<Supplier[]> {
  return requestData<Supplier[]>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.suppliers(businessId),
    params: { page_size: 100 },
    signal,
  });
}

export function getSupplier(
  businessId: string,
  supplierId: string,
  signal?: AbortSignal,
): Promise<Supplier> {
  return requestData<Supplier>({
    method: 'GET',
    url: API_ENDPOINTS.businesses.supplierDetail(businessId, supplierId),
    signal,
  });
}

export function createSupplier(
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
  return requestData<Supplier>({
    method: 'POST',
    url: API_ENDPOINTS.businesses.suppliers(businessId),
    data: payload,
  });
}

export function updateSupplier(
  businessId: string,
  supplierId: string,
  payload: Partial<Supplier>,
): Promise<Supplier> {
  return requestData<Supplier>({
    method: 'PATCH',
    url: API_ENDPOINTS.businesses.supplierDetail(businessId, supplierId),
    data: payload,
  });
}

export function deleteSupplier(
  businessId: string,
  supplierId: string,
): Promise<{ deleted: boolean; id: string }> {
  return requestData<{ deleted: boolean; id: string }>({
    method: 'DELETE',
    url: API_ENDPOINTS.businesses.supplierDetail(businessId, supplierId),
  });
}
