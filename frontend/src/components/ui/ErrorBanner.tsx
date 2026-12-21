import { AlertTriangle } from 'lucide-react';
import { NormalizedApiError } from '../../api/types';

interface ErrorBannerProps {
  error: NormalizedApiError;
}

export function ErrorBanner({ error }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-danger/25 bg-danger-soft/70 px-4 py-3 text-sm text-danger"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">
          {error.code}
          {error.status ? ` (HTTP ${error.status})` : ''}
        </p>
        <p className="text-xs leading-relaxed text-danger/90">{error.message}</p>
        {error.requestId && (
          <p className="font-mono text-[11px] text-danger/80">Request ID: {error.requestId}</p>
        )}
      </div>
    </div>
  );
}
