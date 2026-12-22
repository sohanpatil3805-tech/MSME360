import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as financialDataApi from '../api/financialData';
import * as invoicesApi from '../api/invoices';
import { CounterpartiesPage } from '../features/customers-suppliers/CounterpartiesPage';
import { InventoryPage } from '../features/inventory/InventoryPage';
import { InvoicesPage } from '../features/invoices/InvoicesPage';
import { LoansPage } from '../features/loans/LoansPage';
import { TransactionsPage } from '../features/transactions/TransactionsPage';
import {
  DEMO_BUSINESSES,
  DEMO_CUSTOMERS,
  DEMO_INVENTORY,
  DEMO_INVOICES,
  DEMO_LOANS,
  DEMO_SUPPLIERS,
  DEMO_TRANSACTIONS,
  DEMO_USER,
} from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';

const PAGINATION = {
  count: 1,
  page: 1,
  page_size: 25,
  total_pages: 1,
  next: null,
  previous: null,
};

function setupMocks() {
  window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
  vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
    access: 'access-1',
    refresh: 'refresh-2',
  });
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
  vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue([DEMO_BUSINESSES[0]]);
  vi.spyOn(financialDataApi, 'listTransactions').mockResolvedValue({
    items: DEMO_TRANSACTIONS,
    pagination: { ...PAGINATION, count: DEMO_TRANSACTIONS.length },
  });
  vi.spyOn(financialDataApi, 'deleteTransaction').mockResolvedValue({
    deleted: true,
    id: DEMO_TRANSACTIONS[0].id,
  });
  vi.spyOn(invoicesApi, 'listInvoices').mockResolvedValue({
    items: DEMO_INVOICES,
    pagination: { ...PAGINATION, count: DEMO_INVOICES.length },
  });
  vi.spyOn(invoicesApi, 'listCustomers').mockResolvedValue(DEMO_CUSTOMERS);
  vi.spyOn(invoicesApi, 'getCustomer').mockResolvedValue(DEMO_CUSTOMERS[0]);
  vi.spyOn(invoicesApi, 'listSuppliers').mockResolvedValue(DEMO_SUPPLIERS);
  vi.spyOn(invoicesApi, 'getSupplier').mockResolvedValue(DEMO_SUPPLIERS[0]);
  vi.spyOn(financialDataApi, 'listInventoryItems').mockResolvedValue({
    items: DEMO_INVENTORY,
    pagination: { ...PAGINATION, count: DEMO_INVENTORY.length },
  });
  vi.spyOn(financialDataApi, 'listInventoryMovements').mockResolvedValue([]);
  vi.spyOn(financialDataApi, 'listLoans').mockResolvedValue({
    items: DEMO_LOANS,
    pagination: { ...PAGINATION, count: DEMO_LOANS.length },
  });
}

function renderWorkspace(node: React.ReactNode, initialRoute = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={[initialRoute]}>
            <Routes>
              <Route path="*" element={node} />
            </Routes>
          </MemoryRouter>
        </BusinessProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

describe('Phase 13: Financial Records Workspace', () => {
  it('renders TransactionsPage with summary strip, search, detail modal, and delete confirmation', async () => {
    setupMocks();
    const user = userEvent.setup();
    renderWorkspace(<TransactionsPage />, '/transactions');

    expect(await screen.findByText(DEMO_TRANSACTIONS[0].description)).toBeInTheDocument();
    expect(screen.getByText('Total Matching Records')).toBeInTheDocument();
    expect(screen.getByLabelText('Search transactions')).toBeInTheDocument();

    await user.click(screen.getByText(DEMO_TRANSACTIONS[0].description));
    expect(await screen.findByText('Transaction Details')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    expect(await screen.findByText('Delete Transaction')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /^delete$/i })[1]);
    await waitFor(() => {
      expect(financialDataApi.deleteTransaction).toHaveBeenCalledWith(
        DEMO_BUSINESSES[0].id,
        DEMO_TRANSACTIONS[0].id,
      );
    });
  });

  it('renders InvoicesPage with summary strip, tax breakdown, and payment history modal', async () => {
    setupMocks();
    const user = userEvent.setup();
    renderWorkspace(<InvoicesPage />, '/invoices');

    expect(await screen.findByText(DEMO_INVOICES[0].invoice_number)).toBeInTheDocument();
    expect(screen.getByText('Page Total Invoiced')).toBeInTheDocument();
    expect(screen.getByLabelText('Search invoices')).toBeInTheDocument();

    await user.click(screen.getByText(DEMO_INVOICES[0].invoice_number));
    expect(await screen.findByText('Tax Included')).toBeInTheDocument();
    expect(screen.getByText('Payment History')).toBeInTheDocument();
  });

  it('renders CounterpartiesPage with exposure columns, search, and linked invoices', async () => {
    setupMocks();
    const user = userEvent.setup();
    renderWorkspace(<CounterpartiesPage initialTab="customers" />, '/customers');

    expect(await screen.findByText(DEMO_CUSTOMERS[0].name)).toBeInTheDocument();
    expect(screen.getByText('Loaded Receivables Exposure')).toBeInTheDocument();

    await user.click(screen.getByText(DEMO_CUSTOMERS[0].name));
    expect(
      await screen.findByRole('heading', { name: /Linked Invoices/i }),
    ).toBeInTheDocument();
  });

  it('renders InventoryPage with search, low-stock toggle, summary strip, and edit modal', async () => {
    setupMocks();
    const user = userEvent.setup();
    renderWorkspace(<InventoryPage />, '/inventory');

    expect(await screen.findByText(DEMO_INVENTORY[0].sku)).toBeInTheDocument();
    expect(screen.getByText('Matching SKUs')).toBeInTheDocument();
    expect(screen.getByLabelText('Search inventory')).toBeInTheDocument();
    expect(screen.getByLabelText(/low stock only/i)).toBeInTheDocument();

    await user.click(screen.getByText(DEMO_INVENTORY[0].sku));
    expect(await screen.findByRole('button', { name: /record movement/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /edit/i })).toBeInTheDocument();
  });

  it('renders LoansPage with summary strip, search, status filter, and detail modal', async () => {
    setupMocks();
    const user = userEvent.setup();
    renderWorkspace(<LoansPage />, '/loans');

    expect(await screen.findByText(DEMO_LOANS[0].lender_name)).toBeInTheDocument();
    expect(screen.getByText('Total Facilities')).toBeInTheDocument();
    expect(screen.getByLabelText('Search loans')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by loan status')).toBeInTheDocument();

    await user.click(screen.getByText(DEMO_LOANS[0].lender_name));
    expect(await screen.findByText('Principal Amount')).toBeInTheDocument();
    expect(screen.getByText('Maturity Date')).toBeInTheDocument();
  });
});
