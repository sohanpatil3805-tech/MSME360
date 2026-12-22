import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as financialDataApi from '../api/financialData';
import * as importsApi from '../api/imports';
import { DataSourcesPage } from '../features/data-sources/DataSourcesPage';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';

function setupAuthenticated() {
  window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
  vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
    access: 'access-1',
    refresh: 'refresh-2',
  });
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
  vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue([DEMO_BUSINESSES[0]]);
  vi.spyOn(financialDataApi, 'listDataSources').mockResolvedValue({
    items: [],
    pagination: { count: 0, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
  });
  vi.spyOn(importsApi, 'listImportHistory').mockResolvedValue([
    {
      id: 'imp-hist-1',
      business: DEMO_BUSINESSES[0].id,
      filename: 'bank_oct_2026.csv',
      source_type: 'BANK_STATEMENT',
      processing_status: 'PROCESSED',
      uploaded_at: '2026-12-20T10:00:00Z',
      total_rows: 12,
      imported_count: 10,
      skipped_count: 2,
      failed_count: 0,
      validation_summary: null,
      import_result: null,
    },
  ]);
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={['/data-sources']}>
            <Routes>
              <Route path="/data-sources" element={<DataSourcesPage />} />
              <Route path="/transactions" element={<div>Transactions Page</div>} />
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

describe('Phase 14: Financial Data Import UI', () => {
  it('completes CSV upload -> map -> validate -> confirm -> result workflow', async () => {
    setupAuthenticated();
    vi.spyOn(importsApi, 'uploadImportFile').mockResolvedValue({
      import_id: 'imp-1',
      filename: 'txns.csv',
      source_type: 'BANK_STATEMENT',
      processing_status: 'PENDING',
      uploaded_at: '2026-12-22T10:00:00Z',
      headers: ['Date', 'Narration', 'Amount'],
      total_rows: 2,
      empty_columns: [],
      suggested_mapping: {
        transaction_date: 'Date',
        description: 'Narration',
        amount: 'Amount',
      },
      mapping: {
        transaction_date: 'Date',
        description: 'Narration',
        amount: 'Amount',
      },
      preview_rows: [
        { Date: '2026-12-01', Narration: 'Sale A', Amount: '10000' },
        { Date: 'bad', Narration: 'Broken', Amount: 'abc' },
      ],
      validation_summary: null,
      import_result: null,
    });
    vi.spyOn(importsApi, 'saveImportMapping').mockResolvedValue({
      import_id: 'imp-1',
      filename: 'txns.csv',
      source_type: 'BANK_STATEMENT',
      processing_status: 'VALIDATING',
      uploaded_at: '2026-12-22T10:00:00Z',
      headers: ['Date', 'Narration', 'Amount'],
      total_rows: 2,
      empty_columns: [],
      suggested_mapping: {},
      mapping: { transaction_date: 'Date', description: 'Narration', amount: 'Amount' },
      preview_rows: [],
      validation_summary: null,
      import_result: null,
    });
    vi.spyOn(importsApi, 'validateImport').mockResolvedValue({
      import_id: 'imp-1',
      summary: {
        total: 2,
        valid: 1,
        warning: 0,
        duplicate_candidate: 0,
        invalid: 1,
        total_valid_amount: '10000.00',
      },
      rows: [
        {
          row_number: 1,
          status: 'VALID',
          original: { Date: '2026-12-01', Narration: 'Sale A', Amount: '10000' },
          normalized: {
            transaction_date: '2026-12-01',
            description: 'Sale A',
            amount: '10000.00',
            direction: 'CREDIT',
            transaction_type: 'SALES',
            category: 'SALES',
            counterparty: '',
            external_reference: '',
            currency: 'INR',
          },
          errors: [],
          warnings: [],
          duplicate_reason: null,
        },
        {
          row_number: 2,
          status: 'INVALID',
          original: { Date: 'bad', Narration: 'Broken', Amount: 'abc' },
          normalized: {
            transaction_date: null,
            description: 'Broken',
            amount: null,
            direction: null,
            transaction_type: 'EXPENSE',
            category: 'EXPENSE',
            counterparty: '',
            external_reference: '',
            currency: 'INR',
          },
          errors: ["Invalid or missing date: 'bad'."],
          warnings: [],
          duplicate_reason: null,
        },
      ],
    });
    const confirmSpy = vi.spyOn(importsApi, 'confirmImport').mockResolvedValue({
      import_id: 'imp-1',
      filename: 'txns.csv',
      status: 'PARTIAL',
      total_rows: 2,
      imported_count: 1,
      skipped_count: 1,
      failed_count: 0,
      failures: [],
    });

    const user = userEvent.setup();
    renderPage();

    const fileInput = await screen.findByLabelText(/Upload CSV or Excel file/i);
    const file = new File(['Date,Narration,Amount\n2026-12-01,Sale A,10000'], 'txns.csv', {
      type: 'text/csv',
    });
    await user.upload(fileInput, file);
    expect(await screen.findByText('txns.csv')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Upload & Inspect/i }));
    expect(await screen.findByText(/Map Columns — txns.csv/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Validate & Review/i }));
    expect(await screen.findByText('Review Normalized Rows')).toBeInTheDocument();
    expect(screen.getByText("Invalid or missing date: 'bad'.")).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Confirm Import \(1\)/i }));
    expect(await screen.findByText('Confirm Transaction Import')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Import Records/i }));

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledWith(DEMO_BUSINESSES[0].id, 'imp-1', {
        approved_row_numbers: [1],
        include_duplicates: true,
      });
    });
    expect(await screen.findByText('Import Completed')).toBeInTheDocument();
  });

  it('displays import history tab and opens batch details modal', async () => {
    setupAuthenticated();
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: /Import History/i }));
    expect(await screen.findByText('bank_oct_2026.csv')).toBeInTheDocument();

    await user.click(screen.getByText('bank_oct_2026.csv'));
    expect(await screen.findByText('Imported / Skipped / Failed')).toBeInTheDocument();
  });
});
