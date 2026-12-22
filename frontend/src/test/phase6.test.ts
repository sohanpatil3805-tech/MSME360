import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  API_ENDPOINTS,
  apiClient,
  buildPaginatedResult,
  cleanQueryParams,
  configureApiClient,
  createTransaction,
  fetchBackendHealth,
  generateRequestId,
  isNormalizedApiError,
  listInvoices,
  listNotifications,
  listTransactions,
  NormalizedApiError,
  requestData,
  resetApiClientConfig,
  resolveApiBaseUrl,
  resolveApiTimeoutMs,
  unwrapSuccessEnvelope,
  type ApiErrorEnvelope,
  type ApiSuccessEnvelope,
} from '../api';

function makeResponse<T>(
  config: InternalAxiosRequestConfig,
  data: T,
  status = 200,
  headers: Record<string, string> = {},
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: String(status),
    headers,
    config,
  };
}

function makeAxiosError(
  config: InternalAxiosRequestConfig,
  options: {
    status?: number;
    code?: string;
    message?: string;
    data?: ApiErrorEnvelope | Record<string, unknown>;
    headers?: Record<string, string>;
  },
): AxiosError {
  const response =
    options.status !== undefined
      ? makeResponse(config, options.data ?? {}, options.status, options.headers ?? {})
      : undefined;
  return new AxiosError(
    options.message ?? 'Request failed',
    options.code,
    config,
    undefined,
    response,
  );
}

function okEnvelope<T>(data: T, extraMeta: Record<string, unknown> = {}): ApiSuccessEnvelope<T> {
  return {
    success: true,
    data,
    meta: {
      request_id: 'req_server_123',
      timestamp: '2026-12-22T07:00:00Z',
      ...extraMeta,
    },
  };
}

function readHeader(config: InternalAxiosRequestConfig, name: string): string | undefined {
  if (config.headers instanceof AxiosHeaders) {
    const val = config.headers.get(name);
    return typeof val === 'string' ? val : undefined;
  }
  const entry = Object.entries(config.headers ?? {}).find(
    ([key]) => key.toLowerCase() === name.toLowerCase(),
  );
  return typeof entry?.[1] === 'string' ? entry[1] : undefined;
}

const originalAdapter = apiClient.defaults.adapter;

beforeEach(() => {
  resetApiClientConfig();
  apiClient.defaults.adapter = originalAdapter;
});

afterEach(() => {
  resetApiClientConfig();
  apiClient.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
});

describe('Phase 6: Centralized API client configuration & helpers', () => {
  it('resolves base URL and timeout safely with fallbacks', () => {
    expect(resolveApiBaseUrl('  https://api.example.com/api/v1/// ')).toBe(
      'https://api.example.com/api/v1',
    );
    expect(resolveApiBaseUrl('')).toBe('http://127.0.0.1:8000/api/v1');
    expect(resolveApiTimeoutMs('15000')).toBe(15000);
    expect(resolveApiTimeoutMs('not-a-number')).toBe(10000);
    expect(resolveApiTimeoutMs('-50')).toBe(10000);
    expect(resolveApiTimeoutMs('0')).toBe(10000);
  });

  it('encodes dynamic segments in API_ENDPOINTS safely', () => {
    expect(API_ENDPOINTS.businesses.detail('biz/with space')).toBe(
      '/businesses/biz%2Fwith%20space/',
    );
    expect(API_ENDPOINTS.businesses.invoicePayments('b-1', 'inv/2026')).toBe(
      '/businesses/b-1/invoices/inv%2F2026/payments/',
    );
    expect(API_ENDPOINTS.notifications.markRead('n 1')).toBe('/notifications/n%201/read/');
  });

  it('cleans query params while preserving zero and converting booleans', () => {
    expect(
      cleanQueryParams({
        page: 0,
        page_size: 25,
        is_read: false,
        empty: '',
        missing: undefined,
        nothing: null,
        category: 'SALES',
      }),
    ).toEqual({
      page: 0,
      page_size: 25,
      is_read: 'false',
      category: 'SALES',
    });
    expect(cleanQueryParams({ empty: '', missing: undefined })).toBeUndefined();
  });

  it('builds consistent pagination fallback metadata when omitted', () => {
    const result = buildPaginatedResult(okEnvelope([{ id: '1' }, { id: '2' }]), 50);
    expect(result).toEqual({
      items: [{ id: '1' }, { id: '2' }],
      pagination: {
        count: 2,
        page: 1,
        page_size: 50,
        total_pages: 1,
        next: null,
        previous: null,
      },
    });
  });

  it('validates canonical success envelope and rejects malformed 200 payloads', () => {
    const valid = okEnvelope({ ok: true });
    expect(unwrapSuccessEnvelope(valid)).toEqual(valid);

    try {
      unwrapSuccessEnvelope('<html>SPA fallback</html>', 200, 'req_hdr_1');
      expect.fail('Expected INVALID_RESPONSE error');
    } catch (error) {
      expect(isNormalizedApiError(error)).toBe(true);
      const apiErr = error as NormalizedApiError;
      expect(apiErr.code).toBe('INVALID_RESPONSE');
      expect(apiErr.status).toBe(200);
      expect(apiErr.requestId).toBe('req_hdr_1');
    }
  });

  it('generates bounded request IDs matching backend middleware constraints', () => {
    const id = generateRequestId();
    expect(id.length).toBeLessThanOrEqual(64);
    expect(/^[a-zA-Z0-9_-]+$/.test(id)).toBe(true);
  });
});

describe('Phase 6: Interceptors, error normalization & single-flight token refresh', () => {
  it('injects Authorization, Accept-Language, X-Request-ID, and optional Idempotency-Key', async () => {
    configureApiClient({
      getAccessToken: () => 'access-123',
      getLanguage: () => 'mr',
    });

    let captured: InternalAxiosRequestConfig | undefined;
    const adapter: AxiosAdapter = async (config) => {
      captured = config;
      return makeResponse(config, okEnvelope({ saved: true }));
    };
    apiClient.defaults.adapter = adapter;

    const data = await requestData<{ saved: boolean }>({
      method: 'POST',
      url: API_ENDPOINTS.businesses.transactions('biz-1'),
      data: { amount: '100.00' },
      idempotencyKey: 'idem-001',
    });

    expect(data).toEqual({ saved: true });
    expect(captured).toBeDefined();
    expect(readHeader(captured!, 'Authorization')).toBe('Bearer access-123');
    expect(readHeader(captured!, 'Accept-Language')).toBe('mr');
    expect(readHeader(captured!, 'X-Client-Platform')).toBe('web');
    expect(readHeader(captured!, 'Idempotency-Key')).toBe('idem-001');
    expect(readHeader(captured!, 'X-Request-ID')).toMatch(/^req_[a-zA-Z0-9]+$/);
  });

  it('preserves caller-supplied X-Request-ID header', async () => {
    let capturedId: string | undefined;
    apiClient.defaults.adapter = async (config) => {
      capturedId = readHeader(config, 'X-Request-ID');
      return makeResponse(config, okEnvelope({ ok: true }));
    };

    await requestData({
      method: 'GET',
      url: API_ENDPOINTS.health,
      headers: { 'X-Request-ID': 'custom_req_99' },
    });

    expect(capturedId).toBe('custom_req_99');
  });

  it('normalizes canonical API error envelopes and extracts field errors', async () => {
    apiClient.defaults.adapter = async (config) => {
      throw makeAxiosError(config, {
        status: 400,
        data: {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'One or more fields are invalid.',
            details: {
              email: ['Enter a valid email address.'],
              amount: 'Must be positive.',
            },
          },
          meta: {
            request_id: 'req_err_42',
            timestamp: '2026-12-22T07:00:00Z',
          },
        },
      });
    };

    try {
      await requestData({ method: 'POST', url: API_ENDPOINTS.businesses.list, data: {} });
      expect.fail('Expected NormalizedApiError');
    } catch (error) {
      expect(isNormalizedApiError(error)).toBe(true);
      const apiErr = error as NormalizedApiError;
      expect(apiErr.code).toBe('VALIDATION_ERROR');
      expect(apiErr.status).toBe(400);
      expect(apiErr.requestId).toBe('req_err_42');
      expect(apiErr.isRetryable).toBe(false);
      expect(apiErr.isAuthError).toBe(false);
      expect(apiErr.getFieldErrors()).toEqual({
        email: 'Enter a valid email address.',
        amount: 'Must be positive.',
      });
    }
  });

  it('normalizes timeout, network, and cancellation errors accurately', async () => {
    apiClient.defaults.adapter = async (config) => {
      throw makeAxiosError(config, { code: 'ECONNABORTED', message: 'timeout exceeded' });
    };
    await expect(requestData({ method: 'GET', url: '/businesses/' })).rejects.toMatchObject({
      code: 'TIMEOUT',
      isTimeoutError: true,
      isRetryable: true,
    });

    apiClient.defaults.adapter = async (config) => {
      throw makeAxiosError(config, { message: 'Network Error' });
    };
    await expect(requestData({ method: 'GET', url: '/businesses/' })).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      isNetworkError: true,
      isRetryable: true,
    });

    apiClient.defaults.adapter = async () => {
      throw new axios.CanceledError('aborted');
    };
    await expect(requestData({ method: 'GET', url: '/businesses/' })).rejects.toMatchObject({
      code: 'CANCELLED',
      isCancelled: true,
      isRetryable: false,
    });
  });

  it('deduplicates concurrent 401 refreshes into a single refresh call and retries both requests', async () => {
    let currentToken = 'expired-token';
    const onRefreshToken = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      currentToken = 'fresh-token';
      return currentToken;
    });
    const onSessionExpired = vi.fn();

    configureApiClient({
      getAccessToken: () => currentToken,
      onRefreshToken,
      onSessionExpired,
    });

    apiClient.defaults.adapter = async (config) => {
      const authHeader = readHeader(config, 'Authorization');
      if (authHeader !== 'Bearer fresh-token') {
        throw makeAxiosError(config, {
          status: 401,
          data: {
            success: false,
            error: { code: 'AUTHENTICATION_REQUIRED', message: 'Token expired.' },
            meta: { request_id: 'req_401', timestamp: '2026-12-22T07:00:00Z' },
          },
        });
      }
      return makeResponse(config, okEnvelope({ url: config.url }));
    };

    const [first, second] = await Promise.all([
      requestData<{ url: string }>({ method: 'GET', url: '/businesses/' }),
      requestData<{ url: string }>({ method: 'GET', url: '/notifications/' }),
    ]);

    expect(onRefreshToken).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(first.url).toBe('/businesses/');
    expect(second.url).toBe('/notifications/');
  });

  it('calls onSessionExpired when refresh fails and skips refresh on non-refreshable endpoints', async () => {
    const onRefreshToken = vi.fn(async () => null);
    const onSessionExpired = vi.fn();

    configureApiClient({
      getAccessToken: () => 'expired-token',
      onRefreshToken,
      onSessionExpired,
    });

    apiClient.defaults.adapter = async (config) => {
      throw makeAxiosError(config, {
        status: 401,
        data: {
          success: false,
          error: { code: 'AUTHENTICATION_REQUIRED', message: 'Unauthorized.' },
          meta: { request_id: 'req_unauth', timestamp: '2026-12-22T07:00:00Z' },
        },
      });
    };

    // Non-refreshable path (even with query string) must not invoke refresh or session expiry.
    await expect(
      requestData({ method: 'POST', url: `${API_ENDPOINTS.auth.login}?next=/dashboard` }),
    ).rejects.toMatchObject({ code: 'AUTHENTICATION_REQUIRED', status: 401, isAuthError: true });
    expect(onRefreshToken).not.toHaveBeenCalled();
    expect(onSessionExpired).not.toHaveBeenCalled();

    // Protected path triggers refresh once, then invokes session expiry callback.
    await expect(requestData({ method: 'GET', url: '/businesses/' })).rejects.toMatchObject({
      code: 'AUTHENTICATION_REQUIRED',
      status: 401,
      isAuthError: true,
    });
    expect(onRefreshToken).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('still attempts refresh when a non-refreshable path appears only inside query params', async () => {
    let token = 'old';
    const onRefreshToken = vi.fn(async () => {
      token = 'new';
      return token;
    });

    configureApiClient({
      getAccessToken: () => token,
      onRefreshToken,
    });

    apiClient.defaults.adapter = async (config) => {
      if (readHeader(config, 'Authorization') !== 'Bearer new') {
        throw makeAxiosError(config, { status: 401 });
      }
      return makeResponse(config, okEnvelope({ ok: true }));
    };

    const res = await requestData<{ ok: boolean }>({
      method: 'GET',
      url: '/businesses/b1/transactions/?ref=/auth/login/',
    });
    expect(res).toEqual({ ok: true });
    expect(onRefreshToken).toHaveBeenCalledTimes(1);
  });
});

describe('Phase 6: Domain API modules delegate cleanly through centralized client', () => {
  it('forwards filters, idempotency key, and AbortSignal for transactions, invoices, notifications, and health', async () => {
    const calls: InternalAxiosRequestConfig[] = [];
    const controller = new AbortController();

    apiClient.defaults.adapter = async (config) => {
      calls.push(config);
      if (config.url === API_ENDPOINTS.health) {
        return makeResponse(
          config,
          okEnvelope({
            status: 'ok',
            service: 'msme360-backend',
            api_version: 'v1',
            environment: 'test',
            database: { status: 'ok', engine: 'postgresql' },
            supported_languages: ['en', 'mr', 'hi'],
          }),
        );
      }
      return makeResponse(config, okEnvelope([]));
    };

    await listTransactions(
      'biz-1',
      { page: 1, transaction_type: 'SALES', category: '' },
      controller.signal,
    );
    await createTransaction('biz-1', {
      transaction_date: '2026-12-22',
      transaction_type: 'SALES',
      amount: '500.00',
      direction: 'CREDIT',
      idempotency_key: 'tx-idem-1',
    });
    await listInvoices('biz-1', { page: 2, invoice_type: '' }, controller.signal);
    await listNotifications({ is_read: false, business_id: '' }, controller.signal);
    const health = await fetchBackendHealth(controller.signal);

    expect(calls[0].url).toBe('/businesses/biz-1/transactions/');
    expect(calls[0].params).toEqual({ page: 1, transaction_type: 'SALES' });
    expect(calls[0].signal).toBe(controller.signal);

    expect(calls[1].url).toBe('/businesses/biz-1/transactions/');
    expect(readHeader(calls[1], 'Idempotency-Key')).toBe('tx-idem-1');

    expect(calls[2].url).toBe('/businesses/biz-1/invoices/');
    expect(calls[2].params).toEqual({ page: 2 });

    expect(calls[3].url).toBe('/notifications/');
    expect(calls[3].params).toEqual({ is_read: 'false' });

    expect(health.envelope.data.status).toBe('ok');
    expect(health.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
