export interface ApiPaginationMeta {
  count: number;
  page: number;
  page_size: number;
  total_pages: number;
  next: string | null;
  previous: string | null;
}

export interface ApiMeta {
  request_id: string | null;
  timestamp: string;
  pagination?: ApiPaginationMeta;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown> | unknown;
  };
  meta: ApiMeta;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: ApiPaginationMeta;
}

export interface HealthData {
  status: 'ok' | 'degraded';
  service: string;
  api_version: string;
  environment: string;
  database: {
    status: 'ok' | 'unavailable';
    engine: string;
  };
  supported_languages: string[];
}

export class NormalizedApiError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly requestId?: string | null;
  readonly details?: unknown;

  constructor(params: {
    message: string;
    code: string;
    status?: number;
    requestId?: string | null;
    details?: unknown;
  }) {
    super(params.message);
    this.name = 'NormalizedApiError';
    this.code = params.code;
    this.status = params.status;
    this.requestId = params.requestId;
    this.details = params.details;
  }

  get isCancelled(): boolean {
    return this.code === 'CANCELLED';
  }

  get isNetworkError(): boolean {
    return this.code === 'NETWORK_ERROR';
  }

  get isTimeoutError(): boolean {
    return this.code === 'TIMEOUT';
  }

  get isAuthError(): boolean {
    return this.status === 401 || this.code === 'AUTHENTICATION_REQUIRED';
  }

  get isRetryable(): boolean {
    if (this.isCancelled) return false;
    if (this.isNetworkError || this.isTimeoutError) return true;
    return this.status === 429 || (this.status !== undefined && this.status >= 500);
  }

  getFieldErrors(): Record<string, string> {
    if (!this.details || typeof this.details !== 'object' || Array.isArray(this.details)) {
      return {};
    }

    const result: Record<string, string> = {};
    for (const [field, value] of Object.entries(this.details as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim()) {
        result[field] = value;
      } else if (Array.isArray(value)) {
        const firstMessage = value.find(
          (entry): entry is string => typeof entry === 'string' && entry.trim().length > 0,
        );
        if (firstMessage) {
          result[field] = firstMessage;
        }
      }
    }
    return result;
  }
}

export function isNormalizedApiError(error: unknown): error is NormalizedApiError {
  return error instanceof NormalizedApiError;
}
