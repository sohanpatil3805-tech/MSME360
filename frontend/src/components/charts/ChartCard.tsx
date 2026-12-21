import type { ReactNode } from 'react';
import { BarChart3 } from 'lucide-react';
import { Card, CardBody, CardHeader } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { LoadingSkeleton } from '../ui/LoadingSkeleton';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  actions?: ReactNode;
  isLoading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
  heightClass?: string;
  children: ReactNode;
}

export function ChartCard({
  title,
  subtitle,
  badge,
  actions,
  isLoading = false,
  error,
  onRetry,
  isEmpty = false,
  emptyTitle = 'No chart data available',
  emptyBody = 'Records or backend analytics for this view are not available yet.',
  heightClass = 'h-72',
  children,
}: ChartCardProps) {
  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-ink">{title}</h3>
            {badge}
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-ink-subtle">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </CardHeader>

      <CardBody className="flex-1">
        {isLoading ? (
          <div className={`flex items-center ${heightClass}`}>
            <LoadingSkeleton className="w-full" lines={5} />
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={onRetry} />
        ) : isEmpty ? (
          <EmptyState icon={<BarChart3 className="h-5 w-5" />} title={emptyTitle} body={emptyBody} />
        ) : (
          <div className={`w-full ${heightClass}`} role="img" aria-label={title}>
            {children}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
