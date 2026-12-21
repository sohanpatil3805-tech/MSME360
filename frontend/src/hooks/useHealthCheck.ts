import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchBackendHealth, type HealthProbeResult } from '../api/health';
import { NormalizedApiError } from '../api/types';

export type HealthState =
  | { status: 'checking'; result: HealthProbeResult | null; error: null }
  | { status: 'ok'; result: HealthProbeResult; error: null }
  | { status: 'degraded'; result: HealthProbeResult; error: null }
  | { status: 'error'; result: null; error: NormalizedApiError };

export function useHealthCheck() {
  const query = useQuery({
    queryKey: ['system', 'health'],
    queryFn: () => fetchBackendHealth(),
    retry: false,
  });

  const state = useMemo<HealthState>(() => {
    if (query.isFetching && !query.data && !query.error) {
      return { status: 'checking', result: null, error: null };
    }
    if (query.error) {
      const normalized =
        query.error instanceof NormalizedApiError
          ? query.error
          : new NormalizedApiError({
              message:
                query.error instanceof Error
                  ? query.error.message
                  : 'Unable to check backend health.',
              code: 'UNKNOWN_ERROR',
            });
      return { status: 'error', result: null, error: normalized };
    }
    if (query.data) {
      return {
        status: query.data.envelope.data.status === 'ok' ? 'ok' : 'degraded',
        result: query.data,
        error: null,
      };
    }
    return { status: 'checking', result: null, error: null };
  }, [query.data, query.error, query.isFetching]);

  const recheck = useCallback(async () => {
    await query.refetch();
  }, [query]);

  return { state, recheck };
}
