import { useCallback, useEffect, useState } from 'react';
import { fetchBackendHealth, type HealthProbeResult } from '../api/health';
import { NormalizedApiError } from '../api/types';

export type HealthState =
  | { status: 'checking'; result: HealthProbeResult | null; error: null }
  | { status: 'ok'; result: HealthProbeResult; error: null }
  | { status: 'degraded'; result: HealthProbeResult; error: null }
  | { status: 'error'; result: null; error: NormalizedApiError };

export function useHealthCheck() {
  const [state, setState] = useState<HealthState>({
    status: 'checking',
    result: null,
    error: null,
  });

  const check = useCallback(async () => {
    setState((prev) => ({
      status: 'checking',
      result: prev.result,
      error: null,
    }));

    try {
      const probe = await fetchBackendHealth();
      setState({
        status: probe.envelope.data.status === 'ok' ? 'ok' : 'degraded',
        result: probe,
        error: null,
      });
    } catch (err) {
      const normalized =
        err instanceof NormalizedApiError
          ? err
          : new NormalizedApiError({
              message: err instanceof Error ? err.message : 'Unable to check backend health.',
              code: 'UNKNOWN_ERROR',
            });
      setState({ status: 'error', result: null, error: normalized });
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  return { state, recheck: check };
}
