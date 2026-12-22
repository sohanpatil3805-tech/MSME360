import { requestEnvelope } from './client';
import { API_ENDPOINTS } from './endpoints';
import type { ApiSuccessEnvelope, HealthData } from './types';

export interface HealthProbeResult {
  envelope: ApiSuccessEnvelope<HealthData>;
  latencyMs: number;
}

/**
 * Calls GET /api/v1/health/ (public readiness probe).
 * Also returns measured round-trip latency from performance.now().
 */
export async function fetchBackendHealth(signal?: AbortSignal): Promise<HealthProbeResult> {
  const start = performance.now();
  const envelope = await requestEnvelope<HealthData>({
    method: 'GET',
    url: API_ENDPOINTS.health,
    signal,
  });
  const latencyMs = Math.max(0, Math.round(performance.now() - start));
  return {
    envelope,
    latencyMs,
  };
}
