import { CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';

export interface FormSuccessMessageProps {
  message?: string;
  className?: string;
}

export function FormSuccessMessage({
  message,
  className,
}: FormSuccessMessageProps) {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      className={cn(
        'flex items-center gap-2.5 rounded-lg border border-positive/30 bg-positive-soft px-3.5 py-2.5 text-xs font-medium text-positive',
        className,
      )}
    >
      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message ?? t('forms.submitSuccess')}</span>
    </div>
  );
}
