import { AlertTriangle, RefreshCw } from 'lucide-react';
import { NormalizedApiError } from '../../api/types';
import { Button } from './Button';

interface ErrorStateProps {
  error: Error | NormalizedApiError | null | undefined;
  title?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorState({
  error,
  title,
  onRetry,
  retryLabel = 'Retry',
}: ErrorStateProps) {
  if (!error) return null;
  const apiError = error instanceof NormalizedApiError ? error : null;

  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-xl border border-danger/25 bg-danger-soft/60 px-4 py-3.5 text-sm text-danger sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold">
            {title || (apiError ? `${apiError.code}${apiError.status ? ` (HTTP ${apiError.status})` : ''}` : 'Request Error')}
          </p>
          <p className="text-xs leading-relaxed text-danger/90">{error.message}</p>
          {apiError?.requestId && (
            <p className="font-mono text-[11px] text-danger/80">Request ID: {apiError.requestId}</p>
          )}
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="shrink-0">
          <RefreshCw className="h-3.5 w-3.5" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
