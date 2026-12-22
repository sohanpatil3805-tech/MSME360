import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as qualityApi from '../api/quality';
import { DataQualityPage } from '../features/data-quality/DataQualityPage';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';

const SAMPLE_SUMMARY: qualityApi.QualitySummary = {
  overall_score: 84.5,
  dimensions: {
    completeness: 90,
    consistency: 85,
    uniqueness: 80,
    relationship_accuracy: 95,
    reconciliation_status: 70,
  },
  weights: {
    completeness: 0.25,
    consistency: 0.25,
    uniqueness: 0.2,
    relationship_accuracy: 0.15,
    reconciliation_status: 0.15,
  },
  total_records_analysed: 20,
  transactions_analysed: 15,
  invoices_analysed: 5,
  valid_records: 18,
  records_requiring_review: 2,
  records_with_errors: 1,
  potential_duplicates: 1,
  exact_duplicates: 0,
  probable_duplicates: 1,
  unreconciled_transactions: 3,
  unreconciled_invoices: 1,
  missing_or_incomplete: 1,
  findings_by_severity: { ERROR: 1, WARNING: 1, INFO: 0 },
  last_analysed_at: '2026-12-22T10:00:00Z',
};

const SAMPLE_FINDINGS: qualityApi.QualityFinding[] = [
  {
    id: 'f-dup-1',
    business_id: DEMO_BUSINESSES[0].id,
    category: 'DUPLICATE',
    finding_type: 'PROBABLE_DUPLICATE',
    severity: 'WARNING',
    status: 'OPEN',
    entity_type: 'FinancialTransaction',
    entity_id: 'tx-2',
    entity_label: 'Vendor Steel Supply',
    field: 'description',
    explanation: 'Same date, amount, direction, and similar description.',
    recommended_action: 'Verify whether these are two separate payments.',
    resolution_note: '',
    reviewed_by: null,
    reviewed_at: null,
    details: {
      original: {
        transaction_date: '2026-11-15',
        amount: '42000.00',
        currency: 'INR',
        direction: 'DEBIT',
        external_reference: '',
        description: 'Vendor Steel Supply',
      },
      duplicate: {
        transaction_date: '2026-11-15',
        amount: '42000.00',
        currency: 'INR',
        direction: 'DEBIT',
        external_reference: '',
        description: 'Vendor Steel Supply copy',
      },
    },
  },
];

function setupAuthenticated() {
  window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
  vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
    access: 'access-1',
    refresh: 'refresh-2',
  });
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
  vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue([DEMO_BUSINESSES[0]]);
  vi.spyOn(qualityApi, 'getQualitySummary').mockResolvedValue(SAMPLE_SUMMARY);
  vi.spyOn(qualityApi, 'getReconciliationSummary').mockResolvedValue({
    invoices_checked: 5,
    mismatched_invoices: 1,
    mismatched_payments: 0,
    total_invoice_payments_recorded: '100000.00',
    reconciliation_findings_count: 1,
    unreconciled_transactions: 3,
    last_run_at: '2026-12-22T10:00:00Z',
  });
  vi.spyOn(qualityApi, 'listQualityFindings').mockResolvedValue(SAMPLE_FINDINGS);
  vi.spyOn(qualityApi, 'runQualityAnalysis').mockResolvedValue(SAMPLE_SUMMARY);
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={['/data-quality']}>
            <Routes>
              <Route path="/data-quality" element={<DataQualityPage />} />
              <Route path="/transactions" element={<div>Transactions</div>} />
              <Route path="/invoices" element={<div>Invoices</div>} />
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

describe('Phase 15: Financial Data Quality & Reconciliation UI', () => {
  it('renders quality score, dimension breakdown, findings table, and duplicate review modal', async () => {
    setupAuthenticated();
    const updateSpy = vi.spyOn(qualityApi, 'updateQualityFinding').mockResolvedValue({
      ...SAMPLE_FINDINGS[0],
      status: 'NOT_A_DUPLICATE',
      resolution_note: 'Verified separate deliveries',
    });

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('84.5')).toBeInTheDocument();
    expect(screen.getByText('Completeness')).toBeInTheDocument();
    expect(screen.getByText('Relationship Accuracy')).toBeInTheDocument();
    expect(await screen.findByText('Vendor Steel Supply')).toBeInTheDocument();

    // Open side-by-side duplicate modal & save review
    await user.click(screen.getByText('Vendor Steel Supply'));
    expect(await screen.findByText('Original Record')).toBeInTheDocument();
    expect(screen.getByText('Suspected Duplicate')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Resolution \/ Review Note/i), 'Verified separate deliveries');
    await user.click(screen.getByRole('button', { name: /Save Review/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(DEMO_BUSINESSES[0].id, 'f-dup-1', {
        status: 'NOT_A_DUPLICATE',
        resolution_note: 'Verified separate deliveries',
      });
    });
  });

  it('triggers re-run analysis and shows unavailable state when business has no records', async () => {
    setupAuthenticated();
    vi.spyOn(qualityApi, 'getQualitySummary').mockResolvedValue({
      ...SAMPLE_SUMMARY,
      overall_score: null,
      total_records_analysed: 0,
      dimensions: {
        completeness: null,
        consistency: null,
        uniqueness: null,
        relationship_accuracy: null,
        reconciliation_status: null,
      },
    });
    vi.spyOn(qualityApi, 'listQualityFindings').mockResolvedValue([]);

    const user = userEvent.setup();
    renderPage();

    expect(
      await screen.findByText('Score unavailable — no financial records yet'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Re-run Analysis/i }));
    await waitFor(() => {
      expect(qualityApi.runQualityAnalysis).toHaveBeenCalledWith(DEMO_BUSINESSES[0].id);
    });
  });
});
