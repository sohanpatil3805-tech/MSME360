import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';

export interface FormLoadingStateProps {
  message?: string;
  className?: string;
}

export function FormLoadingState({
  message,
  className,
}: FormLoadingStateProps) {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-center gap-2 rounded-lg border border-border bg-subtle/60 px-3.5 py-2.5 text-xs font-medium text-ink-muted',
        className,
      )}
    >
      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand" aria-hidden="true" />
      <span>{message ?? t('forms.submitting')}</span>
    </div>
  );
}
