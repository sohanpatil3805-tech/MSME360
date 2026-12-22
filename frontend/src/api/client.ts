import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import { NON_REFRESHABLE_ENDPOINTS } from './endpoints';
import type {
  ApiErrorEnvelope,
  ApiPaginationMeta,
  ApiSuccessEnvelope,
  PaginatedResult,
} from './types';
import { NormalizedApiError } from './types';

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api/v1';
const DEFAULT_API_TIMEOUT_MS = 10000;
const DEFAULT_PAGE_SIZE = 25;

export function resolveApiBaseUrl(raw?: string): string {
  const trimmed = raw?.trim();
  return (trimmed || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
}

export function resolveApiTimeoutMs(raw?: string): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_API_TIMEOUT_MS;
  }
  return Math.floor(parsed);
}

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
export const API_TIMEOUT_MS = resolveApiTimeoutMs(import.meta.env.VITE_API_TIMEOUT_MS);

type RetryableRequestConfig = InternalAxiosRequestConfig & { _retry?: boolean };

export interface ApiClientConfigOptions {
  getAccessToken?: () => string | null;
  getLanguage?: () => string;
  onRefreshToken?: (() => Promise<string | null>) | null;
  onSessionExpired?: (() => void) | null;
}

export interface ApiRequestOptions extends AxiosRequestConfig {
  idempotencyKey?: string;
}

let accessTokenGetter: (() => string | null) | null = null;
let activeLanguageGetter: (() => string) | null = null;
let refreshTokenHandler: (() => Promise<string | null>) | null = null;
let sessionExpiredHandler: (() => void) | null = null;
let inflightRefresh: Promise<string | null> | null = null;
let sessionExpiredNotifiedForCurrentRefresh = false;

export function configureApiClient(options: ApiClientConfigOptions): void {
  if (options.getAccessToken !== undefined) accessTokenGetter = options.getAccessToken;
  if (options.getLanguage !== undefined) activeLanguageGetter = options.getLanguage;
  if (options.onRefreshToken !== undefined) refreshTokenHandler = options.onRefreshToken;
  if (options.onSessionExpired !== undefined) sessionExpiredHandler = options.onSessionExpired;
}

export function resetApiClientConfig(): void {
  accessTokenGetter = null;
  activeLanguageGetter = null;
  refreshTokenHandler = null;
  sessionExpiredHandler = null;
  inflightRefresh = null;
  sessionExpiredNotifiedForCurrentRefresh = false;
}

/**
 * Generates a bounded correlation ID matching backend RequestIdMiddleware rules.
 */
export function generateRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  const timestamp = Date.now().toString(16);
  const counter = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0');
  return `req_${timestamp}${counter}`.slice(0, 20);
}

function getHeaderValue(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null;
  if (headers instanceof AxiosHeaders) {
    const value = headers.get(name);
    return typeof value === 'string' && value.trim() ? value : null;
  }
  const record = headers as Record<string, unknown>;
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(record)) {
    if (key.toLowerCase() === target && typeof value === 'string' && value.trim()) {
      return value;
    }
  }
  return null;
}

function setHeaderValue(config: InternalAxiosRequestConfig | AxiosRequestConfig, name: string, value: string): void {
  if (config.headers instanceof AxiosHeaders) {
    config.headers.set(name, value);
    return;
  }
  config.headers = {
    ...(config.headers as Record<string, string> | undefined),
    [name]: value,
  };
}

function normalizeRequestPath(url?: string): string {
  if (!url) return '';
  let path = url;
  if (/^https?:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch {
      return '';
    }
  }
  path = path.split('?')[0]?.split('#')[0] ?? '';
  if (API_BASE_URL) {
    try {
      const basePath = new URL(API_BASE_URL).pathname.replace(/\/+$/, '');
      if (basePath && path.startsWith(basePath)) {
        path = path.slice(basePath.length);
      }
    } catch {
      // Ignore relative API_BASE_URL values.
    }
  }
  return path.startsWith('/') ? path : `/${path}`;
}

function shouldAttemptRefresh(config: RetryableRequestConfig | undefined): boolean {
  if (!config || config._retry || !refreshTokenHandler) return false;
  const normalizedPath = normalizeRequestPath(config.url);
  return !NON_REFRESHABLE_ENDPOINTS.has(normalizedPath);
}

export function cleanQueryParams(
  params?: Record<string, unknown>,
): Record<string, string | number> | undefined {
  if (!params) return undefined;
  const entries: [string, string | number][] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (typeof value === 'boolean') {
      entries.push([key, String(value)]);
    } else if (typeof value === 'number' || typeof value === 'string') {
      entries.push([key, value]);
    }
  }
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

export function unwrapSuccessEnvelope<T>(
  payload: unknown,
  status?: number,
  headerRequestId?: string | null,
): ApiSuccessEnvelope<T> {
  if (
    payload &&
    typeof payload === 'object' &&
    'success' in payload &&
    (payload as { success?: unknown }).success === true &&
    'data' in payload
  ) {
    return payload as ApiSuccessEnvelope<T>;
  }

  throw new NormalizedApiError({
    message: 'Received an unexpected response format from the backend API.',
    code: 'INVALID_RESPONSE',
    status,
    requestId: headerRequestId ?? null,
  });
}

export function buildPaginatedResult<T>(
  envelope: ApiSuccessEnvelope<T[]>,
  fallbackPageSize = DEFAULT_PAGE_SIZE,
): PaginatedResult<T> {
  const items = Array.isArray(envelope.data) ? envelope.data : [];
  const pagination: ApiPaginationMeta = envelope.meta?.pagination ?? {
    count: items.length,
    page: 1,
    page_size: fallbackPageSize,
    total_pages: 1,
    next: null,
    previous: null,
  };
  return { items, pagination };
}

export function normalizeAxiosError(error: unknown): NormalizedApiError {
  if (error instanceof NormalizedApiError) {
    return error;
  }

  if (axios.isCancel(error)) {
    return new NormalizedApiError({
      message: 'Request cancelled.',
      code: 'CANCELLED',
    });
  }

  if (axios.isAxiosError<ApiErrorEnvelope>(error)) {
    const headerRequestId = getHeaderValue(error.response?.headers, 'x-request-id');

    if (error.code === 'ERR_CANCELED') {
      return new NormalizedApiError({
        message: 'Request cancelled.',
        code: 'CANCELLED',
        requestId: headerRequestId,
      });
    }

    const responseData = error.response?.data;
    if (
      responseData &&
      typeof responseData === 'object' &&
      'error' in responseData &&
      responseData.error &&
      typeof responseData.error === 'object'
    ) {
      return new NormalizedApiError({
        message: responseData.error.message || 'Request failed.',
        code: responseData.error.code || 'API_ERROR',
        status: error.response?.status,
        requestId: responseData.meta?.request_id ?? headerRequestId,
        details: responseData.error.details,
      });
    }

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return new NormalizedApiError({
        message: 'Request timed out while contacting the backend API.',
        code: 'TIMEOUT',
        requestId: headerRequestId,
      });
    }

    if (!error.response) {
      return new NormalizedApiError({
        message: `Cannot reach backend API at ${API_BASE_URL}. Confirm the Django server is running and CORS is enabled.`,
        code: 'NETWORK_ERROR',
      });
    }

    return new NormalizedApiError({
      message: error.message || 'Unexpected API error.',
      code: 'HTTP_ERROR',
      status: error.response.status,
      requestId: headerRequestId,
    });
  }

  if (error instanceof Error) {
    return new NormalizedApiError({
      message: error.message || 'Unexpected API error.',
      code: 'UNKNOWN_ERROR',
    });
  }

  return new NormalizedApiError({
    message: 'Unexpected API error.',
    code: 'UNKNOWN_ERROR',
  });
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Client-Platform': 'web',
  },
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const token = accessTokenGetter?.();
  if (token) {
    setHeaderValue(config, 'Authorization', `Bearer ${token}`);
  }
  const lang = activeLanguageGetter?.();
  if (lang) {
    setHeaderValue(config, 'Accept-Language', lang);
  }
  if (!getHeaderValue(config.headers, 'x-request-id')) {
    setHeaderValue(config, 'X-Request-ID', generateRequestId());
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorEnvelope>) => {
    const originalConfig = error.config as RetryableRequestConfig | undefined;

    if (error.response?.status === 401 && shouldAttemptRefresh(originalConfig)) {
      originalConfig!._retry = true;
      let shouldNotifyExpired = false;
      try {
        if (!inflightRefresh) {
          sessionExpiredNotifiedForCurrentRefresh = false;
          inflightRefresh = refreshTokenHandler!().finally(() => {
            inflightRefresh = null;
          });
        }
        const nextAccessToken = await inflightRefresh;
        if (nextAccessToken && originalConfig) {
          setHeaderValue(originalConfig, 'Authorization', `Bearer ${nextAccessToken}`);
          return apiClient(originalConfig);
        }
        shouldNotifyExpired = true;
      } catch {
        shouldNotifyExpired = true;
      }
      if (shouldNotifyExpired && !sessionExpiredNotifiedForCurrentRefresh) {
        sessionExpiredNotifiedForCurrentRefresh = true;
        sessionExpiredHandler?.();
      }
    }

    return Promise.reject(normalizeAxiosError(error));
  },
);

function buildRequestConfig(options: ApiRequestOptions): AxiosRequestConfig {
  const { idempotencyKey, params, ...rest } = options;
  const config: AxiosRequestConfig = { ...rest };
  if (params !== undefined) {
    config.params = cleanQueryParams(params as Record<string, unknown>);
  }
  if (idempotencyKey) {
    setHeaderValue(config, 'Idempotency-Key', idempotencyKey);
  }
  return config;
}

export async function requestEnvelope<T>(
  options: ApiRequestOptions,
): Promise<ApiSuccessEnvelope<T>> {
  const response = await apiClient.request<ApiSuccessEnvelope<T>>(buildRequestConfig(options));
  return unwrapSuccessEnvelope<T>(
    response.data,
    response.status,
    getHeaderValue(response.headers, 'x-request-id'),
  );
}

export async function requestData<T>(options: ApiRequestOptions): Promise<T> {
  const envelope = await requestEnvelope<T>(options);
  return envelope.data;
}

export async function requestPaginated<T>(
  options: ApiRequestOptions,
  fallbackPageSize = DEFAULT_PAGE_SIZE,
): Promise<PaginatedResult<T>> {
  const envelope = await requestEnvelope<T[]>(options);
  return buildPaginatedResult<T>(envelope, fallbackPageSize);
}
