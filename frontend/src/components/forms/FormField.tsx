import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { FormDescription } from './FormDescription';
import { FormError } from './FormError';
import { FormLabel } from './FormLabel';

export const CONTROL_BASE_CLASSES =
  'min-h-10 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-subtle transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:bg-subtle disabled:text-ink-subtle';

export const CONTROL_ERROR_CLASSES =
  'border-danger focus:border-danger focus:ring-danger/15';

export interface FormFieldProps {
  id: string;
  label?: string;
  required?: boolean;
  error?: string;
  description?: string;
  children: ReactNode;
  className?: string;
}

export function getFieldDescribedBy(
  id: string,
  { error, description }: { error?: string; description?: string },
): string | undefined {
  const ids: string[] = [];
  if (description && !error) ids.push(`${id}-description`);
  if (error) ids.push(`${id}-error`);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

export function FormField({
  id,
  label,
  required,
  error,
  description,
  children,
  className,
}: FormFieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <FormLabel htmlFor={id} required={required}>
          {label}
        </FormLabel>
      )}
      {children}
      {description && !error && (
        <FormDescription id={`${id}-description`}>{description}</FormDescription>
      )}
      {error && <FormError id={`${id}-error`} message={error} />}
    </div>
  );
}
