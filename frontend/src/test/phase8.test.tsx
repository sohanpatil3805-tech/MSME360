import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import * as notificationsApi from '../api/notifications';
import { NormalizedApiError } from '../api/types';
import { ProtectedRoute } from '../components/layout/ProtectedRoute';
import { PublicLayout } from '../components/layout/PublicLayout';
import { TopBar } from '../components/layout/TopBar';
import { LoginPage } from '../features/auth/LoginPage';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';
import type { AuthSessionData } from '../types/api';

function renderAuthApp(initialEntry = '/login') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<div>Register Destination</div>} />
              </Route>
              <Route element={<ProtectedRoute />}>
                <Route
                  path="/"
                  element={
                    <div>
                      <TopBar
                        pageTitle="Dashboard"
                        onOpenMobileMenu={() => undefined}
                        onOpenCreateBusiness={() => undefined}
                      />
                      <div>Workspace Home</div>
                    </div>
                  }
                />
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

describe('Phase 8: Login interface', () => {
  it('renders required login fields, autocomplete attributes, and register link', () => {
    renderAuthApp('/login');

    expect(screen.getByLabelText(/email address/i)).toHaveAttribute('autocomplete', 'email');
    expect(screen.getByLabelText(/^password/i)).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /create account/i })).toHaveAttribute(
      'href',
      '/register',
    );
  });

  it('blocks API submission for invalid email values', async () => {
    const loginSpy = vi.spyOn(authApi, 'loginAccount');
    const user = userEvent.setup();
    renderAuthApp('/login');

    await user.type(screen.getByLabelText(/email address/i), 'not-an-email');
    await user.type(screen.getByLabelText(/^password/i), 'StrongPass!2026');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/enter a valid email address/i)).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();
  });

  it('submits trimmed credentials on Enter, disables button while pending, and navigates on success', async () => {
    let resolveLogin!: (value: AuthSessionData) => void;
    const loginSpy = vi.spyOn(authApi, 'loginAccount').mockImplementation(
      () =>
        new Promise<AuthSessionData>((resolve) => {
          resolveLogin = resolve;
        }),
    );
    vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(DEMO_BUSINESSES);
    vi.spyOn(notificationsApi, 'listNotifications').mockResolvedValue({
      items: [],
      pagination: { count: 0, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
    });

    const user = userEvent.setup();
    renderAuthApp('/login');

    await user.type(screen.getByLabelText(/email address/i), '  owner@example.com  ');
    await user.type(screen.getByLabelText(/^password/i), 'StrongPass!2026{Enter}');

    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledTimes(1);
    });
    expect(loginSpy).toHaveBeenCalledWith({
      email: 'owner@example.com',
      password: 'StrongPass!2026',
    });

    const pendingButton = screen.getByRole('button', { name: /signing in/i });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute('aria-busy', 'true');

    await user.click(pendingButton);
    expect(loginSpy).toHaveBeenCalledTimes(1);

    resolveLogin({
      user: { ...DEMO_USER, email: 'owner@example.com' },
      tokens: { access: 'access-ok', refresh: 'refresh-ok' },
    });

    expect(await screen.findByText('Workspace Home')).toBeInTheDocument();
    expect(window.sessionStorage.getItem('msme360.refresh_token')).toBe('refresh-ok');
  });

  it('displays invalid credentials (401) in ErrorBanner and preserves entered email', async () => {
    vi.spyOn(authApi, 'loginAccount').mockRejectedValue(
      new NormalizedApiError({
        message: 'Invalid email or password.',
        code: 'AUTHENTICATION_REQUIRED',
        status: 401,
        requestId: 'req_bad_creds',
      }),
    );

    const user = userEvent.setup();
    renderAuthApp('/login');

    await user.type(screen.getByLabelText(/email address/i), 'owner@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'WrongPassword');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('AUTHENTICATION_REQUIRED (HTTP 401)')).toBeInTheDocument();
    expect(screen.getByText('Invalid email or password.')).toBeInTheDocument();
    expect(screen.getByText('Request ID: req_bad_creds')).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toHaveValue('owner@example.com');
  });

  it('maps backend VALIDATION_ERROR field errors inline beside the matching inputs', async () => {
    vi.spyOn(authApi, 'loginAccount').mockRejectedValue(
      new NormalizedApiError({
        message: 'One or more fields are invalid.',
        code: 'VALIDATION_ERROR',
        status: 400,
        details: {
          email: ['Email domain is not allowed.'],
          password: ['Password cannot be blank.'],
        },
      }),
    );

    const user = userEvent.setup();
    renderAuthApp('/login');

    await user.type(screen.getByLabelText(/email address/i), 'owner@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'SomePassword12');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Email domain is not allowed.')).toBeInTheDocument();
    expect(screen.getByText('Password cannot be blank.')).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/^password/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/VALIDATION_ERROR/i)).not.toBeInTheDocument();
  });

  it('handles network failures gracefully through ErrorBanner', async () => {
    vi.spyOn(authApi, 'loginAccount').mockRejectedValue(
      new NormalizedApiError({
        message: 'Cannot reach backend API.',
        code: 'NETWORK_ERROR',
      }),
    );

    const user = userEvent.setup();
    renderAuthApp('/login');

    await user.type(screen.getByLabelText(/email address/i), 'owner@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'StrongPass!2026');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('NETWORK_ERROR')).toBeInTheDocument();
    expect(screen.getByText('Cannot reach backend API.')).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toHaveValue('owner@example.com');
  });

  it('navigates to registration page via create account link', async () => {
    renderAuthApp('/login');
    await userEvent.click(screen.getByRole('link', { name: /create account/i }));
    expect(await screen.findByText('Register Destination')).toBeInTheDocument();
  });
});

describe('Phase 8: User-facing logout flow', () => {
  function seedAuthenticatedSession() {
    window.sessionStorage.setItem('msme360.refresh_token', 'active-refresh');
    vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
      access: 'access-1',
      refresh: 'active-refresh',
    });
    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
    vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(DEMO_BUSINESSES);
    vi.spyOn(notificationsApi, 'listNotifications').mockResolvedValue({
      items: [],
      pagination: { count: 0, page: 1, page_size: 25, total_pages: 1, next: null, previous: null },
    });
  }

  it('shows pending state during logout, prevents repeat clicks, clears session, and redirects to /login', async () => {
    seedAuthenticatedSession();
    let resolveLogout!: () => void;
    const logoutSpy = vi.spyOn(authApi, 'logoutAccount').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveLogout = resolve;
        }),
    );

    const user = userEvent.setup();
    renderAuthApp('/');

    expect(await screen.findByText('Workspace Home')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /user account menu/i }));
    await user.click(screen.getByRole('button', { name: /^sign out$/i }));

    const pendingLogout = await screen.findByRole('button', { name: /signing out/i });
    expect(pendingLogout).toBeDisabled();
    expect(pendingLogout).toHaveAttribute('aria-busy', 'true');
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(logoutSpy).toHaveBeenCalledWith('active-refresh');

    await user.click(pendingLogout);
    expect(logoutSpy).toHaveBeenCalledTimes(1);

    resolveLogout();

    expect(await screen.findByText(/sign in to msme360/i)).toBeInTheDocument();
    expect(window.sessionStorage.getItem('msme360.refresh_token')).toBeNull();
  });

  it('clears session and redirects to /login even when logout API fails', async () => {
    seedAuthenticatedSession();
    const logoutSpy = vi.spyOn(authApi, 'logoutAccount').mockRejectedValue(
      new NormalizedApiError({
        message: 'Invalid or expired refresh token.',
        code: 'VALIDATION_ERROR',
        status: 400,
      }),
    );

    const user = userEvent.setup();
    renderAuthApp('/');

    expect(await screen.findByText('Workspace Home')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /user account menu/i }));
    await user.click(screen.getByRole('button', { name: /^sign out$/i }));

    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalledWith('active-refresh');
    });
    expect(await screen.findByText(/sign in to msme360/i)).toBeInTheDocument();
    expect(window.sessionStorage.getItem('msme360.refresh_token')).toBeNull();
  });
});
