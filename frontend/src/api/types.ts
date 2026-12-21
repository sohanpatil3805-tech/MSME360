export interface ApiMeta {
  request_id: string | null;
  timestamp: string;
  pagination?: {
    count: number;
    page: number;
    page_size: number;
    total_pages: number;
    next: string | null;
    previous: string | null;
  };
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
}
