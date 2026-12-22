import type { ReactNode } from 'react';
import { AlertTriangle, ArrowUpRight, Info, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { NormalizedApiError } from '../../api/types';
import { cn } from '../../lib/cn';
import { Card } from '../ui/Card';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';
import { StatusBadge, type StatusTone } from '../ui/StatusBadge';

interface MetricCardProps {
  label: string;
  value?: ReactNode;
  sublabel?: string;
  icon: ReactNode;
  tone?: StatusTone;
  deltaLabel?: string;
  deltaTone?: 'positive' | 'danger' | 'neutral';
  tooltip?: string;
  isLoading?: boolean;
  error?: Error | NormalizedApiError | null;
  onRetry?: () => void;
  isPendingIntelligence?: boolean;
  pendingText?: string;
  href?: string;
}

export function MetricCard({
  label,
  value,
  sublabel,
  icon,
  tone = 'brand',
  deltaLabel,
  deltaTone = 'neutral',
  tooltip,
  isLoading = false,
  error = null,
  onRetry,
  isPendingIntelligence = false,
  pendingText,
  href,
}: MetricCardProps) {
  const iconToneClasses: Record<StatusTone, string> = {
    neutral: 'bg-subtle text-ink-muted',
    brand: 'bg-brand-soft text-brand',
    ok: 'bg-ok-soft text-ok',
    positive: 'bg-positive-soft text-positive',
    warn: 'bg-warn-soft text-warn',
    danger: 'bg-danger-soft text-danger',
  };

  return (
    <Card className="flex flex-col justify-between p-4 transition-colors hover:border-brand/30">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-xs font-medium text-ink-muted">{label}</span>
          {tooltip && (
            <span title={tooltip} aria-label={tooltip} className="shrink-0 text-ink-subtle">
              <Info className="h-3.5 w-3.5" />
            </span>
          )}
        </div>
        <div
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
            iconToneClasses[error ? 'danger' : tone],
          )}
        >
          {icon}
        </div>
      </div>

      <div className="mt-3">
        {isLoading ? (
          <LoadingSkeleton lines={2} />
        ) : error ? (
          <div className="space-y-1.5" role="alert">
            <div className="flex items-center gap-1.5 text-xs font-medium text-danger">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Unavailable</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-danger/85">
                {error instanceof NormalizedApiError && error.status
                  ? `HTTP ${error.status}`
                  : 'Request failed'}
              </span>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          </div>
        ) : isPendingIntelligence ? (
          <div className="space-y-1.5">
            <StatusBadge tone="neutral">{pendingText || 'Awaiting Backend API'}</StatusBadge>
            {sublabel && <p className="text-[11px] leading-snug text-ink-subtle">{sublabel}</p>}
          </div>
        ) : (
          <div className="space-y-1">
            <div className="text-xl font-semibold tracking-tight text-ink tabular-nums">
              {value ?? '—'}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {deltaLabel ? (
                <span
                  className={cn(
                    'text-[11px] font-medium',
                    deltaTone === 'positive' && 'text-positive',
                    deltaTone === 'danger' && 'text-danger',
                    deltaTone === 'neutral' && 'text-ink-subtle',
                  )}
                >
                  {deltaLabel}
                </span>
              ) : (
                sublabel && <span className="text-[11px] text-ink-subtle">{sublabel}</span>
              )}
              {href && (
                <Link
                  to={href}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-brand hover:underline"
                >
                  <span>View</span>
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
