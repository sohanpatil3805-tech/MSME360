import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorEnvelope } from './types';
import { NormalizedApiError } from './types';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://127.0.0.1:8000/api/v1'
).replace(/\/+$/, '');

const API_TIMEOUT_MS = Number(import.meta.env.VITE_API_TIMEOUT_MS || 10000);

type RetryableRequestConfig = InternalAxiosRequestConfig & { _retry?: boolean };

let accessTokenGetter: (() => string | null) | null = null;
let activeLanguageGetter: (() => string) | null = null;
let refreshTokenHandler: (() => Promise<string | null>) | null = null;
let sessionExpiredHandler: (() => void) | null = null;
let inflightRefresh: Promise<string | null> | null = null;

export function configureApiClient(options: {
  getAccessToken?: () => string | null;
  getLanguage?: () => string;
  onRefreshToken?: (() => Promise<string | null>) | null;
  onSessionExpired?: (() => void) | null;
}): void {
  if (options.getAccessToken !== undefined) accessTokenGetter = options.getAccessToken;
  if (options.getLanguage !== undefined) activeLanguageGetter = options.getLanguage;
  if (options.onRefreshToken !== undefined) refreshTokenHandler = options.onRefreshToken;
  if (options.onSessionExpired !== undefined) sessionExpiredHandler = options.onSessionExpired;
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
    config.headers.Authorization = `Bearer ${token}`;
  }
  const lang = activeLanguageGetter?.();
  if (lang) {
    config.headers['Accept-Language'] = lang;
  }
  return config;
});

const NON_REFRESHABLE_PATHS = [
  '/auth/login/',
  '/auth/register/',
  '/auth/token/refresh/',
  '/auth/logout/',
  '/health/',
];

function shouldAttemptRefresh(config: RetryableRequestConfig | undefined): boolean {
  if (!config || config._retry || !refreshTokenHandler) return false;
  const url = config.url || '';
  return !NON_REFRESHABLE_PATHS.some((path) => url.includes(path));
}

function normalizeAxiosError(error: AxiosError<ApiErrorEnvelope>): NormalizedApiError {
  const responseData = error.response?.data;
  if (responseData && typeof responseData === 'object' && 'error' in responseData) {
    return new NormalizedApiError({
      message: responseData.error.message,
      code: responseData.error.code,
      status: error.response?.status,
      requestId: responseData.meta?.request_id ?? error.response?.headers?.['x-request-id'],
      details: responseData.error.details,
    });
  }

  if (error.code === 'ECONNABORTED') {
    return new NormalizedApiError({
      message: 'Request timed out while contacting the backend API.',
      code: 'TIMEOUT',
    });
  }

  if (axios.isCancel(error)) {
    return new NormalizedApiError({
      message: 'Request cancelled.',
      code: 'CANCELLED',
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
    requestId: error.response.headers?.['x-request-id'],
  });
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorEnvelope>) => {
    const originalConfig = error.config as RetryableRequestConfig | undefined;

    if (error.response?.status === 401 && shouldAttemptRefresh(originalConfig)) {
      originalConfig!._retry = true;
      try {
        if (!inflightRefresh) {
          inflightRefresh = refreshTokenHandler!().finally(() => {
            inflightRefresh = null;
          });
        }
        const nextAccessToken = await inflightRefresh;
        if (nextAccessToken && originalConfig) {
          originalConfig.headers.Authorization = `Bearer ${nextAccessToken}`;
          return apiClient(originalConfig);
        }
      } catch {
        // Fall through to session expiry handling.
      }
      sessionExpiredHandler?.();
    }

    return Promise.reject(normalizeAxiosError(error));
  },
);
