import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';
import { FormDescription } from './FormDescription';
import { FormError } from './FormError';
import { getFieldDescribedBy } from './FormField';

export interface FormCheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  error?: string;
  description?: string;
  containerClassName?: string;
}

export const FormCheckbox = forwardRef<HTMLInputElement, FormCheckboxProps>(
  function FormCheckbox(
    {
      id,
      label,
      error,
      description,
      required,
      disabled,
      className,
      containerClassName,
      ...props
    },
    ref,
  ) {
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    const describedBy = getFieldDescribedBy(fieldId, { error, description });

    return (
      <div className={cn('space-y-1.5', containerClassName)}>
        <div className="flex items-start gap-2.5">
          <input
            ref={ref}
            id={fieldId}
            type="checkbox"
            required={required}
            disabled={disabled}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={cn(
              'mt-0.5 h-4 w-4 shrink-0 rounded border border-border text-brand accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50',
              error && 'border-danger',
              className,
            )}
            {...props}
          />
          <div className="space-y-0.5">
            <label
              htmlFor={fieldId}
              className={cn(
                'block text-xs font-medium text-ink',
                disabled && 'cursor-not-allowed text-ink-subtle',
              )}
            >
              {label}
              {required && (
                <span aria-hidden="true" className="ml-0.5 text-danger">
                  *
                </span>
              )}
            </label>
            {description && !error && (
              <FormDescription id={`${fieldId}-description`}>
                {description}
              </FormDescription>
            )}
          </div>
        </div>
        {error && <FormError id={`${fieldId}-error`} message={error} />}
      </div>
    );
  },
);
