import { apiClient } from './client';
import type { ApiSuccessEnvelope, HealthData } from './types';

export interface HealthProbeResult {
  envelope: ApiSuccessEnvelope<HealthData>;
  latencyMs: number;
}

/**
 * Calls GET /api/v1/health/ (public readiness probe).
 * Also returns measured round-trip latency from performance.now().
 */
export async function fetchBackendHealth(): Promise<HealthProbeResult> {
  const start = performance.now();
  const response = await apiClient.get<ApiSuccessEnvelope<HealthData>>('/health/');
  const latencyMs = Math.max(0, Math.round(performance.now() - start));
  return {
    envelope: response.data,
    latencyMs,
  };
}
