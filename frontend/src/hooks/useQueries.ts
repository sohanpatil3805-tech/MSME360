import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addBusinessMember, createBusiness, listBusinessMembers, updateBusiness } from '../api/businesses';
import { getBusinessStress, getCashflowRescue } from '../api/businessStress';
import { getCreditPassport } from '../api/creditPassport';
import {
  getGrowthAdvice,
  getTwinBaseline,
  runSimulation,
  type HorizonMonths,
  type SimulationRequest,
} from '../api/digitalTwin';
import { getFinancialHealth } from '../api/financialHealth';
import {
  createDataSource,
  createInventoryItem,
  createLoan,
  createTransaction,
  deleteInventoryItem,
  deleteLoan,
  deleteTransaction,
  listDataSources,
  listInventoryItems,
  listInventoryMovements,
  listLoans,
  listTransactions,
  recordInventoryMovement,
  updateInventoryItem,
  updateLoan,
  updateTransaction,
  type TransactionCreatePayload,
  type TransactionFilters,
  type LoanWritePayload,
} from '../api/financialData';
import {
  createCustomer,
  createInvoice,
  createSupplier,
  deleteCustomer,
  deleteInvoice,
  deleteSupplier,
  listCustomers,
  listInvoices,
  listSuppliers,
  recordInvoicePayment,
  updateCustomer,
  updateInvoice,
  updateSupplier,
  type InvoiceCreatePayload,
  type InvoiceFilters,
} from '../api/invoices';
import {
  getNotificationPreferences,
  listNotifications,
  markNotificationRead,
  updateNotificationPreferences,
} from '../api/notifications';
import {
  DEMO_CUSTOMERS,
  DEMO_DATA_SOURCES,
  DEMO_INVENTORY,
  DEMO_INVOICES,
  DEMO_LOANS,
  DEMO_NOTIFICATION_PREFERENCE,
  DEMO_NOTIFICATIONS,
  DEMO_SUPPLIERS,
  DEMO_TRANSACTIONS,
} from '../fixtures/demoData';
import type {
  BusinessWritePayload,
  DataSourceType,
  InventoryMovementType,
  InvoicePaymentStatus,
  MembershipRole,
  NotificationPreference,
  ProcessingStatus,
} from '../types/api';
import { useAuth } from './useAuth';

export function useTransactionsQuery(businessId: string | null, filters: TransactionFilters = {}) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'transactions', filters, isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) => {
      if (isDemoMode) {
        const items = DEMO_TRANSACTIONS.filter((tx) => {
          if (tx.business !== businessId) return false;
          if (filters.transaction_type && tx.transaction_type !== filters.transaction_type) return false;
          if (filters.direction && tx.direction !== filters.direction) return false;
          if (filters.reconciliation_status && tx.reconciliation_status !== filters.reconciliation_status) {
            return false;
          }
          if (filters.date_from && tx.transaction_date < filters.date_from) return false;
          if (filters.date_to && tx.transaction_date > filters.date_to) return false;
          return true;
        });
        return Promise.resolve({
          items,
          pagination: {
            count: items.length,
            page: 1,
            page_size: 25,
            total_pages: 1,
            next: null,
            previous: null,
          },
        });
      }
      return listTransactions(businessId!, filters, signal);
    },
    enabled: Boolean(businessId),
  });
}

export function useInvoicesQuery(businessId: string | null, filters: InvoiceFilters = {}) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'invoices', filters, isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) => {
      if (isDemoMode) {
        const items = DEMO_INVOICES.filter((inv) => {
          if (inv.business !== businessId) return false;
          if (filters.invoice_type && inv.invoice_type !== filters.invoice_type) return false;
          if (filters.payment_status && inv.payment_status !== filters.payment_status) return false;
          return true;
        });
        return Promise.resolve({
          items,
          pagination: {
            count: items.length,
            page: 1,
            page_size: 25,
            total_pages: 1,
            next: null,
            previous: null,
          },
        });
      }
      return listInvoices(businessId!, filters, signal);
    },
    enabled: Boolean(businessId),
  });
}

export function useCustomersQuery(businessId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'customers', isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) =>
      isDemoMode
        ? Promise.resolve(DEMO_CUSTOMERS.filter((c) => c.business === businessId))
        : listCustomers(businessId!, signal),
    enabled: Boolean(businessId),
  });
}

export function useSuppliersQuery(businessId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'suppliers', isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) =>
      isDemoMode
        ? Promise.resolve(DEMO_SUPPLIERS.filter((s) => s.business === businessId))
        : listSuppliers(businessId!, signal),
    enabled: Boolean(businessId),
  });
}

export function useInventoryQuery(
  businessId: string | null,
  pageOrParams: number | { page?: number; page_size?: number; search?: string; low_stock?: boolean } = 1,
) {
  const { isDemoMode } = useAuth();
  const params = typeof pageOrParams === 'number' ? { page: pageOrParams } : pageOrParams;
  return useQuery({
    queryKey: ['business', businessId, 'inventory', params, isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) => {
      if (isDemoMode) {
        const q = params.search?.trim().toLowerCase() ?? '';
        const items = DEMO_INVENTORY.filter((i) => {
          if (i.business !== businessId) return false;
          if (q && !i.name.toLowerCase().includes(q) && !i.sku.toLowerCase().includes(q)) {
            return false;
          }
          return true;
        });
        return Promise.resolve({
          items,
          pagination: { count: items.length, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
        });
      }
      return listInventoryItems(businessId!, params, signal);
    },
    enabled: Boolean(businessId),
  });
}

export function useInventoryMovementsQuery(businessId: string | null, itemId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'inventory', itemId, 'movements', isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) =>
      isDemoMode ? Promise.resolve([]) : listInventoryMovements(businessId!, itemId!, signal),
    enabled: Boolean(businessId && itemId),
  });
}

export function useLoansQuery(
  businessId: string | null,
  pageOrParams:
    | number
    | { page?: number; page_size?: number; search?: string; loan_status?: string; loan_type?: string } = 1,
) {
  const { isDemoMode } = useAuth();
  const params = typeof pageOrParams === 'number' ? { page: pageOrParams } : pageOrParams;
  return useQuery({
    queryKey: ['business', businessId, 'loans', params, isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) => {
      if (isDemoMode) {
        const q = params.search?.trim().toLowerCase() ?? '';
        const items = DEMO_LOANS.filter((l) => {
          if (l.business !== businessId) return false;
          if (params.loan_status && l.loan_status !== params.loan_status) return false;
          if (q && !l.lender_name.toLowerCase().includes(q) && !l.notes.toLowerCase().includes(q)) {
            return false;
          }
          return true;
        });
        return Promise.resolve({
          items,
          pagination: { count: items.length, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
        });
      }
      return listLoans(
        businessId!,
        params as Parameters<typeof listLoans>[1],
        signal,
      );
    },
    enabled: Boolean(businessId),
  });
}

export function useDataSourcesQuery(businessId: string | null, page = 1) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'data-sources', page, isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) => {
      if (isDemoMode) {
        const items = DEMO_DATA_SOURCES.filter((d) => d.business === businessId);
        return Promise.resolve({
          items,
          pagination: { count: items.length, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
        });
      }
      return listDataSources(businessId!, { page }, signal);
    },
    enabled: Boolean(businessId),
  });
}

export function useBusinessMembersQuery(businessId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'members', isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) =>
      isDemoMode ? Promise.resolve([]) : listBusinessMembers(businessId!, signal),
    enabled: Boolean(businessId),
  });
}

export function useNotificationsQuery(params: { page?: number; is_read?: boolean; business_id?: string } = {}) {
  const { isAuthenticated, isDemoMode, user } = useAuth();
  return useQuery({
    queryKey: ['notifications', user?.id ?? 'anon', params, isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) => {
      if (isDemoMode) {
        const items = DEMO_NOTIFICATIONS.filter((n) => {
          if (params.is_read !== undefined && n.is_read !== params.is_read) return false;
          if (params.business_id && n.business !== params.business_id) return false;
          return true;
        });
        return Promise.resolve({
          items,
          pagination: { count: items.length, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
        });
      }
      return listNotifications(params, signal);
    },
    enabled: isAuthenticated,
  });
}

export function useNotificationPreferencesQuery() {
  const { isAuthenticated, isDemoMode, user } = useAuth();
  return useQuery({
    queryKey: ['notifications', 'preferences', user?.id ?? 'anon', isDemoMode ? 'demo' : 'live'],
    queryFn: ({ signal }) =>
      isDemoMode ? Promise.resolve(DEMO_NOTIFICATION_PREFERENCE) : getNotificationPreferences(signal),
    enabled: isAuthenticated,
  });
}

export function useBusinessMutations(businessId: string | null) {
  const queryClient = useQueryClient();

  const invalidateBusiness = () => {
    queryClient.invalidateQueries({ queryKey: ['businesses'] });
    if (businessId) {
      queryClient.invalidateQueries({ queryKey: ['business', businessId] });
    }
  };

  return {
    createBusiness: useMutation({
      mutationFn: (payload: BusinessWritePayload) => createBusiness(payload),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['businesses'] }),
    }),
    updateBusiness: useMutation({
      mutationFn: (payload: Partial<BusinessWritePayload>) => updateBusiness(businessId!, payload),
      onSuccess: invalidateBusiness,
    }),
    addMember: useMutation({
      mutationFn: (payload: { email: string; role: MembershipRole }) =>
        addBusinessMember(businessId!, payload),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['business', businessId, 'members'] }),
    }),
    createTransaction: useMutation({
      mutationFn: (payload: TransactionCreatePayload) => createTransaction(businessId!, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'transactions'] }),
    }),
    updateTransaction: useMutation({
      mutationFn: ({ id, payload }: { id: string; payload: Partial<TransactionCreatePayload> }) =>
        updateTransaction(businessId!, id, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'transactions'] }),
    }),
    deleteTransaction: useMutation({
      mutationFn: (id: string) => deleteTransaction(businessId!, id),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'transactions'] }),
    }),
    createInvoice: useMutation({
      mutationFn: (payload: InvoiceCreatePayload) => createInvoice(businessId!, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'invoices'] }),
    }),
    updateInvoice: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: string;
        payload: { due_date?: string; payment_status?: InvoicePaymentStatus; notes?: string };
      }) => updateInvoice(businessId!, id, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'invoices'] }),
    }),
    deleteInvoice: useMutation({
      mutationFn: (id: string) => deleteInvoice(businessId!, id),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'invoices'] }),
    }),
    recordInvoicePayment: useMutation({
      mutationFn: ({
        invoiceId,
        payload,
      }: {
        invoiceId: string;
        payload: { payment_date: string; amount: string; payment_reference?: string; notes?: string };
      }) => recordInvoicePayment(businessId!, invoiceId, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'invoices'] }),
    }),
    createCustomer: useMutation({
      mutationFn: (payload: Parameters<typeof createCustomer>[1]) =>
        createCustomer(businessId!, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'customers'] }),
    }),
    updateCustomer: useMutation({
      mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateCustomer>[2] }) =>
        updateCustomer(businessId!, id, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'customers'] }),
    }),
    deleteCustomer: useMutation({
      mutationFn: (id: string) => deleteCustomer(businessId!, id),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'customers'] }),
    }),
    createSupplier: useMutation({
      mutationFn: (payload: Parameters<typeof createSupplier>[1]) =>
        createSupplier(businessId!, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'suppliers'] }),
    }),
    updateSupplier: useMutation({
      mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof updateSupplier>[2] }) =>
        updateSupplier(businessId!, id, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'suppliers'] }),
    }),
    deleteSupplier: useMutation({
      mutationFn: (id: string) => deleteSupplier(businessId!, id),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'suppliers'] }),
    }),
    createInventoryItem: useMutation({
      mutationFn: (payload: Parameters<typeof createInventoryItem>[1]) =>
        createInventoryItem(businessId!, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'inventory'] }),
    }),
    updateInventoryItem: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: string;
        payload: Parameters<typeof updateInventoryItem>[2];
      }) => updateInventoryItem(businessId!, id, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'inventory'] }),
    }),
    deleteInventoryItem: useMutation({
      mutationFn: (id: string) => deleteInventoryItem(businessId!, id),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'inventory'] }),
    }),
    recordInventoryMovement: useMutation({
      mutationFn: ({
        itemId,
        payload,
      }: {
        itemId: string;
        payload: {
          movement_type: InventoryMovementType;
          quantity_delta: string;
          unit_cost_at_movement?: string | null;
          reference_note?: string;
          occurred_at: string;
        };
      }) => recordInventoryMovement(businessId!, itemId, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'inventory'] }),
    }),
    createLoan: useMutation({
      mutationFn: (payload: LoanWritePayload) => createLoan(businessId!, payload),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['business', businessId, 'loans'] }),
    }),
    updateLoan: useMutation({
      mutationFn: ({ id, payload }: { id: string; payload: Partial<LoanWritePayload> }) =>
        updateLoan(businessId!, id, payload),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['business', businessId, 'loans'] }),
    }),
    deleteLoan: useMutation({
      mutationFn: (id: string) => deleteLoan(businessId!, id),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['business', businessId, 'loans'] }),
    }),
    createDataSource: useMutation({
      mutationFn: (payload: {
        source_type: DataSourceType;
        original_filename: string;
        file_storage_ref: string;
        file_checksum_sha256?: string;
        processing_status?: ProcessingStatus;
        reporting_period_start?: string | null;
        reporting_period_end?: string | null;
        reporting_period_label?: string;
      }) => createDataSource(businessId!, payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'data-sources'] }),
    }),
  };
}

export function useNotificationMutations() {
  const queryClient = useQueryClient();
  return {
    markRead: useMutation({
      mutationFn: (notificationId: string) => markNotificationRead(notificationId),
      onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    }),
    updatePreferences: useMutation({
      mutationFn: (payload: Partial<Omit<NotificationPreference, 'id' | 'updated_at'>>) =>
        updateNotificationPreferences(payload),
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: ['notifications', 'preferences'] }),
    }),
  };
}

export function useFinancialHealthQuery(businessId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'financial-health'],
    queryFn: ({ signal }) => getFinancialHealth(businessId!, signal),
    // the score only exists on the server, so demo mode has nothing to show
    enabled: Boolean(businessId) && !isDemoMode,
  });
}

export function useCreditPassportQuery(businessId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'credit-passport'],
    queryFn: ({ signal }) => getCreditPassport(businessId!, signal),
    enabled: Boolean(businessId) && !isDemoMode,
  });
}

export function useCashflowRescueQuery(businessId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'cashflow-rescue'],
    queryFn: ({ signal }) => getCashflowRescue(businessId!, signal),
    enabled: Boolean(businessId) && !isDemoMode,
  });
}

export function useBusinessStressQuery(businessId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'stress-radar'],
    queryFn: ({ signal }) => getBusinessStress(businessId!, signal),
    enabled: Boolean(businessId) && !isDemoMode,
  });
}

export function useTwinBaselineQuery(businessId: string | null, horizon: HorizonMonths) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'digital-twin', horizon],
    queryFn: ({ signal }) => getTwinBaseline(businessId!, horizon, signal),
    enabled: Boolean(businessId) && !isDemoMode,
    // keeps the page in place while another horizon loads, but only for the same business
    placeholderData: (previous, query) =>
      query?.queryKey[1] === businessId ? previous : undefined,
  });
}

export function useGrowthAdviceQuery(businessId: string | null) {
  const { isDemoMode } = useAuth();
  return useQuery({
    queryKey: ['business', businessId, 'growth-advisor'],
    queryFn: ({ signal }) => getGrowthAdvice(businessId!, signal),
    enabled: Boolean(businessId) && !isDemoMode,
  });
}

// nothing is saved on the server, so no other query has to be refreshed
export function useSimulationMutation(businessId: string | null) {
  return useMutation({
    mutationFn: (scenario: SimulationRequest) => runSimulation(businessId!, scenario),
  });
}
