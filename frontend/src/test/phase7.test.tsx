import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import { NormalizedApiError } from '../api/types';
import { PublicLayout } from '../components/layout/PublicLayout';
import { RegisterPage } from '../features/auth/RegisterPage';
import { DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';
import type { AuthSessionData } from '../types/api';

function renderRegisterRoute() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={['/register']}>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/login" element={<div>Login Destination</div>} />
              </Route>
              <Route path="/" element={<div>Workspace Home</div>} />
            </Routes>
          </MemoryRouter>
        </BusinessProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

async function fillValidRegistrationForm(overrides?: {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  language?: string;
  role?: string;
  password?: string;
  confirmPassword?: string;
}) {
  const user = userEvent.setup();
  const firstName = overrides?.firstName ?? '  Asha  ';
  const lastName = overrides?.lastName ?? '  Kulkarni  ';
  const email = overrides?.email ?? '  asha@example.com  ';
  const phone = overrides?.phone ?? '';
  const password = overrides?.password ?? 'StrongPass!2026';
  const confirmPassword = overrides?.confirmPassword ?? password;

  await user.type(screen.getByLabelText(/first name/i), firstName);
  if (lastName) {
    await user.type(screen.getByLabelText(/last name/i), lastName);
  }
  await user.type(screen.getByLabelText(/email address/i), email);
  if (phone) {
    await user.type(screen.getByLabelText(/phone number/i), phone);
  }
  if (overrides?.language) {
    await user.selectOptions(screen.getByLabelText(/preferred language/i), overrides.language);
  }
  if (overrides?.role) {
    await user.selectOptions(screen.getByLabelText(/account type/i), overrides.role);
  }
  await user.type(screen.getByLabelText(/^password/i), password);
  await user.type(screen.getByLabelText(/confirm password/i), confirmPassword);
  return user;
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

describe('Phase 7: Registration interface', () => {
  it('renders all supported registration fields with autocomplete attributes and login link', () => {
    renderRegisterRoute();

    expect(screen.getByLabelText(/first name/i)).toHaveAttribute('autocomplete', 'given-name');
    expect(screen.getByLabelText(/last name/i)).toHaveAttribute('autocomplete', 'family-name');
    expect(screen.getByLabelText(/email address/i)).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText(/phone number/i)).toHaveAttribute('autocomplete', 'tel');
    expect(screen.getByLabelText(/preferred language/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/account type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password/i)).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText(/confirm password/i)).toHaveAttribute(
      'autocomplete',
      'new-password',
    );
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/login');
  });

  it('shows validation errors on empty submit without calling registerAccount', async () => {
    const registerSpy = vi.spyOn(authApi, 'registerAccount');
    renderRegisterRoute();

    await userEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(screen.getByText(/first name is required/i)).toBeInTheDocument();
    expect(screen.getByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/at least 10 characters/i)).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('blocks submission for invalid phone numbers and values exceeding backend max length', async () => {
    const registerSpy = vi.spyOn(authApi, 'registerAccount');
    const user = userEvent.setup();
    renderRegisterRoute();

    await user.type(screen.getByLabelText(/first name/i), 'A'.repeat(76));
    await user.type(screen.getByLabelText(/email address/i), 'asha@example.com');
    await user.type(screen.getByLabelText(/phone number/i), 'invalid-phone');
    await user.type(screen.getByLabelText(/^password/i), 'StrongPass!2026');
    await user.type(screen.getByLabelText(/confirm password/i), 'StrongPass!2026');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText(/at most 75 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/enter a valid phone number/i)).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('submits the trimmed API payload, disables submit while pending, and redirects on success', async () => {
    let resolveRequest!: (value: AuthSessionData) => void;
    const registerSpy = vi.spyOn(authApi, 'registerAccount').mockImplementation(
      () =>
        new Promise<AuthSessionData>((resolve) => {
          resolveRequest = resolve;
        }),
    );

    renderRegisterRoute();
    const user = await fillValidRegistrationForm({
      language: 'mr',
      role: 'LENDER',
    });

    const submitButton = screen.getByRole('button', { name: /create account/i });
    await user.click(submitButton);

    await waitFor(() => {
      expect(registerSpy).toHaveBeenCalledTimes(1);
    });
    expect(registerSpy).toHaveBeenCalledWith({
      email: 'asha@example.com',
      password: 'StrongPass!2026',
      first_name: 'Asha',
      last_name: 'Kulkarni',
      phone_number: null,
      preferred_language: 'mr',
      role: 'LENDER',
    });

    const pendingButton = screen.getByRole('button', { name: /creating account/i });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute('aria-busy', 'true');

    await user.click(pendingButton);
    expect(registerSpy).toHaveBeenCalledTimes(1);

    resolveRequest({
      user: { ...DEMO_USER, email: 'asha@example.com', preferred_language: 'mr', role: 'LENDER' },
      tokens: { access: 'access-new', refresh: 'refresh-new' },
    });

    expect(await screen.findByText('Workspace Home')).toBeInTheDocument();
    expect(window.sessionStorage.getItem('msme360.refresh_token')).toBe('refresh-new');
  });

  it('maps backend VALIDATION_ERROR field details inline beside the matching inputs', async () => {
    vi.spyOn(authApi, 'registerAccount').mockRejectedValue(
      new NormalizedApiError({
        message: 'One or more fields are invalid.',
        code: 'VALIDATION_ERROR',
        status: 400,
        requestId: 'req_val_7',
        details: {
          email: ['Enter a valid email address from your organization.'],
          password: ['This password is too common.'],
        },
      }),
    );

    renderRegisterRoute();
    const user = await fillValidRegistrationForm();
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(
      await screen.findByText('Enter a valid email address from your organization.'),
    ).toBeInTheDocument();
    expect(screen.getByText('This password is too common.')).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/^password/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/VALIDATION_ERROR/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/first name/i)).toHaveValue('  Asha  ');
  });

  it('renders general API errors (409 CONFLICT) inside ErrorBanner and preserves entered fields', async () => {
    vi.spyOn(authApi, 'registerAccount').mockRejectedValue(
      new NormalizedApiError({
        message: 'An account with this email already exists.',
        code: 'CONFLICT',
        status: 409,
        requestId: 'req_dup_409',
      }),
    );

    renderRegisterRoute();
    const user = await fillValidRegistrationForm();
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText('CONFLICT (HTTP 409)')).toBeInTheDocument();
    expect(screen.getByText('An account with this email already exists.')).toBeInTheDocument();
    expect(screen.getByText('Request ID: req_dup_409')).toBeInTheDocument();
    expect(screen.getByLabelText(/first name/i)).toHaveValue('  Asha  ');
    expect(screen.getByLabelText(/email address/i)).toHaveValue('asha@example.com');
  });

  it('handles network failures gracefully through ErrorBanner', async () => {
    vi.spyOn(authApi, 'registerAccount').mockRejectedValue(
      new NormalizedApiError({
        message: 'Cannot reach backend API.',
        code: 'NETWORK_ERROR',
      }),
    );

    renderRegisterRoute();
    const user = await fillValidRegistrationForm();
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText('NETWORK_ERROR')).toBeInTheDocument();
    expect(screen.getByText('Cannot reach backend API.')).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toHaveValue('asha@example.com');
  });

  it('navigates to the login page via the sign-in link', async () => {
    renderRegisterRoute();
    await userEvent.click(screen.getByRole('link', { name: /sign in/i }));
    expect(await screen.findByText('Login Destination')).toBeInTheDocument();
  });
});
