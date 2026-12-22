import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';

export interface FormErrorSummaryItem {
  field?: string;
  message: string;
}

export interface FormErrorSummaryProps {
  title?: string;
  errors: FormErrorSummaryItem[];
  className?: string;
}

export function FormErrorSummary({
  title,
  errors,
  className,
}: FormErrorSummaryProps) {
  const { t } = useTranslation();

  if (errors.length === 0) return null;

  return (
    <div
      role="alert"
      className={cn(
        'rounded-lg border border-danger/25 bg-danger-soft/70 px-4 py-3 text-xs text-danger',
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="space-y-1.5">
          <p className="font-semibold">
            {title ?? t('forms.errorSummaryTitle')}
          </p>
          <ul className="list-disc space-y-0.5 pl-4">
            {errors.map((err, index) => (
              <li key={`${err.field ?? 'form'}-${index}`}>
                {err.field ? <span className="font-medium">{err.field}: </span> : null}
                {err.message}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
