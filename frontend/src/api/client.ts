import axios, { AxiosError } from 'axios';
import type { ApiErrorEnvelope } from './types';
import { NormalizedApiError } from './types';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://127.0.0.1:8000/api/v1'
).replace(/\/+$/, '');

const API_TIMEOUT_MS = Number(import.meta.env.VITE_API_TIMEOUT_MS || 10000);

// Token getter hook prepared for Phase 2 in-memory JWT access tokens.
let accessTokenGetter: (() => string | null) | null = null;
let activeLanguageGetter: (() => string) | null = null;

export function configureApiClient(options: {
  getAccessToken?: () => string | null;
  getLanguage?: () => string;
}): void {
  if (options.getAccessToken) accessTokenGetter = options.getAccessToken;
  if (options.getLanguage) activeLanguageGetter = options.getLanguage;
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

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorEnvelope>) => {
    const responseData = error.response?.data;
    if (responseData && typeof responseData === 'object' && 'error' in responseData) {
      return Promise.reject(
        new NormalizedApiError({
          message: responseData.error.message,
          code: responseData.error.code,
          status: error.response?.status,
          requestId: responseData.meta?.request_id ?? error.response?.headers?.['x-request-id'],
          details: responseData.error.details,
        }),
      );
    }

    if (error.code === 'ECONNABORTED') {
      return Promise.reject(
        new NormalizedApiError({
          message: 'Request timed out while contacting the backend API.',
          code: 'TIMEOUT',
        }),
      );
    }

    if (!error.response) {
      return Promise.reject(
        new NormalizedApiError({
          message: `Cannot reach backend API at ${API_BASE_URL}. Confirm the Django server is running and CORS is enabled.`,
          code: 'NETWORK_ERROR',
        }),
      );
    }

    return Promise.reject(
      new NormalizedApiError({
        message: error.message || 'Unexpected API error.',
        code: 'HTTP_ERROR',
        status: error.response.status,
        requestId: error.response.headers?.['x-request-id'],
      }),
    );
  },
);
