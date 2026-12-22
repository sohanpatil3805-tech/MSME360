import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import { NormalizedApiError } from '../api/types';
import { ProtectedRoute } from '../components/layout/ProtectedRoute';
import { OnboardingPage } from '../features/businesses/OnboardingPage';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider, useBusiness } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';
import type { Business, UserProfile } from '../types/api';

function renderOnboardingApp(options?: {
  authenticated?: boolean;
  user?: UserProfile;
  existingBusinesses?: Business[];
}) {
  const authenticated = options?.authenticated ?? true;
  const user = options?.user ?? DEMO_USER;
  const existingBusinesses = options?.existingBusinesses ?? [];

  if (authenticated) {
    window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
    vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
      access: 'access-1',
      refresh: 'refresh-2',
    });
    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(user);
    vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(existingBusinesses);
  }

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function DashboardProbe() {
    const { selectedBusiness } = useBusiness();
    return <div>DASHBOARD:{selectedBusiness?.business_name ?? 'none'}</div>;
  }

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={['/onboarding']}>
            <Routes>
              <Route path="/login" element={<div>Login Page</div>} />
              <Route element={<ProtectedRoute />}>
                <Route path="/onboarding" element={<OnboardingPage />} />
                <Route path="/dashboard" element={<DashboardProbe />} />
                <Route path="/business-profile" element={<div>Business Profile Page</div>} />
              </Route>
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

describe('Phase 10: Business Onboarding (Basic Profile)', () => {
  it('redirects unauthenticated users away from /onboarding to /login', async () => {
    renderOnboardingApp({ authenticated: false });
    expect(await screen.findByText('Login Page')).toBeInTheDocument();
  });

  it('renders basic profile fields without PAN, Aadhaar, or bank credential inputs', async () => {
    renderOnboardingApp();

    expect(
      await screen.findByRole('heading', { name: /register your msme business profile/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/business name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/business type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/industry/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/registration type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/gstin/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/establishment date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/city/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/state/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/pincode/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/country/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/preferred currency/i)).toBeInTheDocument();

    expect(screen.queryByLabelText(/^pan/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/aadhaar/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/bank account|ifsc/i)).not.toBeInTheDocument();
  });

  it('validates required business name and invalid Indian GSTIN/pincode/currency before API submission', async () => {
    const createSpy = vi.spyOn(businessApi, 'createBusiness');
    const user = userEvent.setup();
    renderOnboardingApp();

    await user.click(await screen.findByRole('button', { name: /create business/i }));
    expect(await screen.findByText('Business name is required.')).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/business name/i), 'Pune Precision Tools');
    await user.type(screen.getByLabelText(/gstin/i), 'INVALID');
    await user.type(screen.getByLabelText(/pincode/i), '41A0');
    const currencyInput = screen.getByLabelText(/preferred currency/i);
    await user.clear(currencyInput);
    await user.type(currencyInput, '12');

    await user.click(screen.getByRole('button', { name: /create business/i }));

    expect(
      await screen.findByText('GSTIN must be a valid 15-character Indian GSTIN.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Indian pincode must be 6 digits.')).toBeInTheDocument();
    expect(screen.getByText('Currency must be a 3-letter ISO code (e.g. INR).')).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('submits typed payload, disables submit while pending, selects new business, and navigates to /dashboard', async () => {
    const createdBusiness: Business = {
      ...DEMO_BUSINESSES[0],
      id: 'biz-new-10',
      business_name: 'Konkan Foods LLP',
      business_type: 'LLP',
      industry: 'AGRI_FOOD',
      registration_type: 'UDYAM',
      gstin: null,
      city: 'Ratnagiri',
      state: 'Maharashtra',
      pincode: '415612',
      country: 'India',
      preferred_currency: 'INR',
    };

    let resolveCreate!: (biz: Business) => void;
    const createSpy = vi.spyOn(businessApi, 'createBusiness').mockImplementation(
      () =>
        new Promise<Business>((resolve) => {
          resolveCreate = resolve;
        }),
    );
    const listSpy = vi.spyOn(businessApi, 'listBusinesses');

    const user = userEvent.setup();
    renderOnboardingApp({ existingBusinesses: [] });

    await user.type(
      await screen.findByLabelText(/business name/i),
      '  Konkan Foods LLP  ',
    );
    await user.selectOptions(screen.getByLabelText(/business type/i), 'LLP');
    await user.selectOptions(screen.getByLabelText(/industry/i), 'AGRI_FOOD');
    await user.selectOptions(screen.getByLabelText(/registration type/i), 'UDYAM');
    await user.type(screen.getByLabelText(/city/i), 'Ratnagiri');
    await user.type(screen.getByLabelText(/state/i), 'Maharashtra');
    await user.type(screen.getByLabelText(/pincode/i), '415612');

    await user.click(screen.getByRole('button', { name: /create business/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
    });
    expect(createSpy).toHaveBeenCalledWith({
      business_name: 'Konkan Foods LLP',
      business_type: 'LLP',
      industry: 'AGRI_FOOD',
      registration_type: 'UDYAM',
      gstin: null,
      establishment_date: null,
      address: '',
      city: 'Ratnagiri',
      state: 'Maharashtra',
      pincode: '415612',
      country: 'India',
      annual_turnover_range: 'UNDISCLOSED',
      employee_count_range: 'UNDISCLOSED',
      preferred_currency: 'INR',
    });

    const pendingButton = screen.getByRole('button', { name: /creating business/i });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute('aria-busy', 'true');
    await user.click(pendingButton);
    expect(createSpy).toHaveBeenCalledTimes(1);

    listSpy.mockResolvedValue([createdBusiness]);
    resolveCreate(createdBusiness);

    expect(await screen.findByText('DASHBOARD:Konkan Foods LLP')).toBeInTheDocument();
  });

  it('maps backend VALIDATION_ERROR field details inline and preserves entered values', async () => {
    vi.spyOn(businessApi, 'createBusiness').mockRejectedValue(
      new NormalizedApiError({
        message: 'One or more fields are invalid.',
        code: 'VALIDATION_ERROR',
        status: 400,
        details: {
          gstin: ['GSTIN checksum is invalid.'],
          pincode: ['Indian pincode must be 6 digits.'],
        },
      }),
    );

    const user = userEvent.setup();
    renderOnboardingApp();

    await user.type(await screen.findByLabelText(/business name/i), 'Sahyadri Foods');
    await user.type(screen.getByLabelText(/gstin/i), '27AABCU9603R1ZM');
    await user.click(screen.getByRole('button', { name: /create business/i }));

    expect(await screen.findByText('GSTIN checksum is invalid.')).toBeInTheDocument();
    expect(screen.getByText('Indian pincode must be 6 digits.')).toBeInTheDocument();
    expect(screen.getByLabelText(/gstin/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/VALIDATION_ERROR/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/business name/i)).toHaveValue('Sahyadri Foods');
  });

  it('displays general API errors (409 CONFLICT and NETWORK_ERROR) in ErrorBanner', async () => {
    const createSpy = vi
      .spyOn(businessApi, 'createBusiness')
      .mockRejectedValueOnce(
        new NormalizedApiError({
          message: 'A business with this GSTIN already exists.',
          code: 'CONFLICT',
          status: 409,
          requestId: 'req_gstin_dup',
        }),
      )
      .mockRejectedValueOnce(
        new NormalizedApiError({
          message: 'Cannot reach backend API.',
          code: 'NETWORK_ERROR',
        }),
      );

    const user = userEvent.setup();
    renderOnboardingApp();

    await user.type(await screen.findByLabelText(/business name/i), 'Deccan Mills');
    await user.type(screen.getByLabelText(/gstin/i), '27AABCU9603R1ZM');
    await user.click(screen.getByRole('button', { name: /create business/i }));

    expect(await screen.findByText('CONFLICT (HTTP 409)')).toBeInTheDocument();
    expect(screen.getByText('A business with this GSTIN already exists.')).toBeInTheDocument();
    expect(screen.getByText('Request ID: req_gstin_dup')).toBeInTheDocument();
    expect(screen.getByLabelText(/business name/i)).toHaveValue('Deccan Mills');

    await user.click(screen.getByRole('button', { name: /create business/i }));
    expect(await screen.findByText('NETWORK_ERROR')).toBeInTheDocument();
    expect(createSpy).toHaveBeenCalledTimes(2);
  });

  it('shows multi-business banner when existing businesses exist and blocks lender self-creation', async () => {
    const { unmount } = renderOnboardingApp({ existingBusinesses: DEMO_BUSINESSES });
    expect(await screen.findByText(/you already manage 2 business profiles/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /dashboard/i })).toHaveAttribute('href', '/dashboard');
    unmount();

    renderOnboardingApp({ user: { ...DEMO_USER, role: 'LENDER' } });
    expect(
      await screen.findByText(/lender accounts can inspect authorized msme assessments/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create business/i })).not.toBeInTheDocument();
  });
});
