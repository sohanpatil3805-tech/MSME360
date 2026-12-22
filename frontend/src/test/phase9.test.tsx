import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, requestData, resetApiClientConfig } from '../api/client';
import * as authApi from '../api/auth';
import * as businessApi from '../api/businesses';
import { NormalizedApiError, type ApiErrorEnvelope, type ApiSuccessEnvelope } from '../api/types';
import { GuestOnlyRoute } from '../components/layout/GuestOnlyRoute';
import { ProtectedRoute } from '../components/layout/ProtectedRoute';
import { PublicLayout } from '../components/layout/PublicLayout';
import { LoginPage } from '../features/auth/LoginPage';
import { DEMO_BUSINESSES, DEMO_USER } from '../fixtures/demoData';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { BusinessProvider } from '../hooks/useBusiness';
import { changeAppLanguage } from '../i18n';
import { resolveSafeRedirect } from '../utils/authRedirect';

function makeResponse<T>(
  config: InternalAxiosRequestConfig,
  data: T,
  status = 200,
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: String(status),
    headers: {},
    config,
  };
}

function make401(config: InternalAxiosRequestConfig): AxiosError<ApiErrorEnvelope> {
  return new AxiosError(
    'Unauthorized',
    'ERR_BAD_REQUEST',
    config,
    undefined,
    makeResponse<ApiErrorEnvelope>(
      config,
      {
        success: false,
        error: { code: 'AUTHENTICATION_REQUIRED', message: 'Token expired.' },
        meta: { request_id: 'req_401', timestamp: '2026-12-22T07:30:00Z' },
      },
      401,
    ),
  );
}

function okEnvelope<T>(data: T): ApiSuccessEnvelope<T> {
  return {
    success: true,
    data,
    meta: { request_id: 'req_ok', timestamp: '2026-12-22T07:30:00Z' },
  };
}

function LocationEcho({ label }: { label: string }) {
  const loc = useLocation();
  return (
    <div>
      {label}:{loc.pathname}
      {loc.search}
      {loc.hash}
    </div>
  );
}

function renderLifecycleApp(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function ProtectedProbe() {
    const { user } = useAuth();
    return (
      <div>
        <LocationEcho label="PROTECTED" />
        <span>USER:{user?.email ?? 'none'}</span>
      </div>
    );
  }

  function LoginRedirectProbe() {
    const loc = useLocation();
    const state = loc.state as { from?: string } | null;
    return (
      <div>
        <LoginPage />
        <span data-testid="from-state">{state?.from ?? ''}</span>
      </div>
    );
  }

  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BusinessProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route element={<GuestOnlyRoute />}>
                  <Route path="/login" element={<LoginRedirectProbe />} />
                  <Route path="/register" element={<div>Register Screen</div>} />
                </Route>
              </Route>
              <Route element={<ProtectedRoute />}>
                <Route path="/" element={<ProtectedProbe />} />
                <Route path="/invoices" element={<ProtectedProbe />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </BusinessProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const originalAdapter = apiClient.defaults.adapter;

beforeEach(() => {
  vi.restoreAllMocks();
  resetApiClientConfig();
  apiClient.defaults.adapter = originalAdapter;
  window.sessionStorage.clear();
  window.localStorage.clear();
  changeAppLanguage('en');
});

afterEach(() => {
  resetApiClientConfig();
  apiClient.defaults.adapter = originalAdapter;
});

describe('Phase 9: Safe redirect helper', () => {
  it('preserves safe internal paths with query and hash while rejecting external or loop targets', () => {
    expect(resolveSafeRedirect({ from: '/invoices?payment_status=OVERDUE#top' })).toBe(
      '/invoices?payment_status=OVERDUE#top',
    );
    expect(resolveSafeRedirect({ from: '/login' })).toBe('/');
    expect(resolveSafeRedirect({ from: '/register?ref=home' })).toBe('/');
    expect(resolveSafeRedirect({ from: 'https://evil.example/phish' })).toBe('/');
    expect(resolveSafeRedirect({ from: '//evil.example/phish' })).toBe('/');
    expect(resolveSafeRedirect(null, '/dashboard')).toBe('/dashboard');
  });
});

describe('Phase 9: Authentication hydration & token lifecycle', () => {
  it('shows hydration state on protected routes and restores user via refresh + /auth/me/', async () => {
    window.sessionStorage.setItem('msme360.refresh_token', 'refresh-v1');
    let resolveRefresh!: (tokens: { access: string; refresh: string }) => void;
    const refreshSpy = vi.spyOn(authApi, 'refreshAuthToken').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    const meSpy = vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
    vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(DEMO_BUSINESSES);

    renderLifecycleApp('/invoices?status=OVERDUE');

    expect(screen.getByText(/restoring msme360 session/i)).toBeInTheDocument();

    await act(async () => {
      resolveRefresh({ access: 'access-v2', refresh: 'refresh-v2' });
    });

    expect(await screen.findByText('PROTECTED:/invoices?status=OVERDUE')).toBeInTheDocument();
    expect(screen.getByText(`USER:${DEMO_USER.email}`)).toBeInTheDocument();
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy).toHaveBeenCalledWith('refresh-v1');
    expect(meSpy).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem('msme360.refresh_token')).toBe('refresh-v2');
  });

  it('preserves existing refresh token when a refresh response omits a rotated refresh token', async () => {
    window.sessionStorage.setItem('msme360.refresh_token', 'refresh-static');
    vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
      access: 'access-new',
      refresh: '',
    });
    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
    vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(DEMO_BUSINESSES);

    renderLifecycleApp('/invoices');

    expect(await screen.findByText('PROTECTED:/invoices')).toBeInTheDocument();
    expect(window.sessionStorage.getItem('msme360.refresh_token')).toBe('refresh-static');
  });

  it('clears state and shows session expired message when /auth/me/ fails after refresh', async () => {
    window.sessionStorage.setItem('msme360.refresh_token', 'refresh-v1');
    vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
      access: 'access-v2',
      refresh: 'refresh-v2',
    });
    vi.spyOn(authApi, 'fetchCurrentUser').mockRejectedValue(
      new NormalizedApiError({
        message: 'Unauthorized',
        code: 'AUTHENTICATION_REQUIRED',
        status: 401,
      }),
    );

    renderLifecycleApp('/invoices');

    expect(await screen.findByText(/your session has expired/i)).toBeInTheDocument();
    expect(window.sessionStorage.getItem('msme360.refresh_token')).toBeNull();
  });

  it('notifies onSessionExpired once when concurrent 401 requests fail refresh and never loops', async () => {
    let accessToken = 'expired-access';
    const onRefreshToken = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      throw new NormalizedApiError({
        message: 'Refresh expired',
        code: 'AUTHENTICATION_REQUIRED',
        status: 401,
      });
    });
    const onSessionExpired = vi.fn(() => {
      accessToken = '';
    });

    const { configureApiClient } = await import('../api/client');
    configureApiClient({
      getAccessToken: () => accessToken || null,
      onRefreshToken,
      onSessionExpired,
    });

    apiClient.defaults.adapter = async (config) => {
      throw make401(config);
    };

    const results = await Promise.allSettled([
      requestData({ method: 'GET', url: '/businesses/' }),
      requestData({ method: 'GET', url: '/notifications/' }),
    ]);

    expect(results.every((r) => r.status === 'rejected')).toBe(true);
    expect(onRefreshToken).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('retries once on 401 with refreshed token and stops if the retry also returns 401', async () => {
    let calls = 0;
    let currentToken = 'old-token';
    const onRefreshToken = vi.fn(async () => {
      currentToken = 'new-token';
      return currentToken;
    });
    const { configureApiClient } = await import('../api/client');
    configureApiClient({
      getAccessToken: () => currentToken,
      onRefreshToken,
    });

    apiClient.defaults.adapter = async (config) => {
      calls += 1;
      const auth =
        config.headers instanceof AxiosHeaders ? config.headers.get('Authorization') : undefined;
      if (calls === 2) {
        expect(auth).toBe('Bearer new-token');
      }
      throw make401(config);
    };

    await expect(requestData({ method: 'GET', url: '/businesses/' })).rejects.toMatchObject({
      status: 401,
      code: 'AUTHENTICATION_REQUIRED',
    });
    expect(onRefreshToken).toHaveBeenCalledTimes(1);
    expect(calls).toBe(2);
  });
});

describe('Phase 9: Protected & guest-only routing', () => {
  it('preserves pathname, search, and hash when redirecting unauthenticated users to /login', async () => {
    renderLifecycleApp('/invoices?payment_status=OVERDUE#aging');

    expect(await screen.findByText(/sign in to msme360/i)).toBeInTheDocument();
    expect(screen.getByTestId('from-state')).toHaveTextContent(
      '/invoices?payment_status=OVERDUE#aging',
    );
  });

  it('redirects authenticated users away from guest-only routes after hydration without flashing the form', async () => {
    window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
    let resolveMe!: (user: typeof DEMO_USER) => void;
    vi.spyOn(authApi, 'refreshAuthToken').mockResolvedValue({
      access: 'access-ok',
      refresh: 'valid-refresh-2',
    });
    const meSpy = vi.spyOn(authApi, 'fetchCurrentUser').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveMe = resolve;
        }),
    );
    vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(DEMO_BUSINESSES);

    renderLifecycleApp('/login');

    expect(screen.getByText(/restoring msme360 session/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(meSpy).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      resolveMe(DEMO_USER);
    });

    await waitFor(() => {
      expect(screen.getByText('PROTECTED:/')).toBeInTheDocument();
    });
  });

  it('redirects an expired active session to /login with the session-expired message', async () => {
    window.sessionStorage.setItem('msme360.refresh_token', 'valid-refresh');
    vi.spyOn(authApi, 'refreshAuthToken')
      .mockResolvedValueOnce({ access: 'access-ok', refresh: 'refresh-2' })
      .mockRejectedValueOnce(
        new NormalizedApiError({
          message: 'Refresh token expired.',
          code: 'AUTHENTICATION_REQUIRED',
          status: 401,
        }),
      );
    vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue(DEMO_USER);
    vi.spyOn(businessApi, 'listBusinesses').mockResolvedValue(DEMO_BUSINESSES);

    renderLifecycleApp('/invoices');
    expect(await screen.findByText('PROTECTED:/invoices')).toBeInTheDocument();

    apiClient.defaults.adapter = async (config) => {
      if (config.url === '/auth/token/refresh/') {
        throw make401(config);
      }
      throw make401(config);
    };

    await act(async () => {
      await expect(requestData({ method: 'GET', url: '/notifications/' })).rejects.toMatchObject({
        status: 401,
      });
    });

    expect(await screen.findByText(/your session has expired/i)).toBeInTheDocument();
    expect(window.sessionStorage.getItem('msme360.refresh_token')).toBeNull();
  });

  it('clears state cleanly on valid API call after successful refresh retry', async () => {
    let token = 'expired-access';
    const onRefreshToken = vi.fn(async () => {
      token = 'fresh-access';
      return token;
    });
    const { configureApiClient } = await import('../api/client');
    configureApiClient({
      getAccessToken: () => token,
      onRefreshToken,
    });

    apiClient.defaults.adapter = async (config) => {
      const auth =
        config.headers instanceof AxiosHeaders ? config.headers.get('Authorization') : undefined;
      if (auth !== 'Bearer fresh-access') {
        throw make401(config);
      }
      return makeResponse(config, okEnvelope({ restored: true }));
    };

    const data = await requestData<{ restored: boolean }>({ method: 'GET', url: '/auth/me/' });
    expect(data).toEqual({ restored: true });
    expect(onRefreshToken).toHaveBeenCalledTimes(1);
  });
});
