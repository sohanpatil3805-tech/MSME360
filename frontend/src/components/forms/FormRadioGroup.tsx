import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';
import { FormDescription } from './FormDescription';
import { FormError } from './FormError';
import { getFieldDescribedBy } from './FormField';

export interface FormRadioOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface FormRadioGroupProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  name: string;
  label: string;
  options: FormRadioOption[];
  error?: string;
  description?: string;
  orientation?: 'vertical' | 'horizontal';
  containerClassName?: string;
}

export const FormRadioGroup = forwardRef<HTMLInputElement, FormRadioGroupProps>(
  function FormRadioGroup(
    {
      id,
      name,
      label,
      options,
      error,
      description,
      required,
      disabled,
      orientation = 'vertical',
      containerClassName,
      className,
      ...props
    },
    ref,
  ) {
    const generatedId = useId();
    const groupId = id ?? generatedId;
    const describedBy = getFieldDescribedBy(groupId, { error, description });

    return (
      <fieldset
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn('space-y-2', containerClassName)}
      >
        <legend className="text-xs font-medium text-ink">
          {label}
          {required && (
            <span aria-hidden="true" className="ml-0.5 text-danger">
              *
            </span>
          )}
        </legend>

        {description && !error && (
          <FormDescription id={`${groupId}-description`}>
            {description}
          </FormDescription>
        )}

        <div
          className={cn(
            'flex gap-3',
            orientation === 'vertical' ? 'flex-col' : 'flex-row flex-wrap',
          )}
        >
          {options.map((opt, idx) => {
            const optionId = `${groupId}-${opt.value}`;
            const isDisabled = disabled || opt.disabled;
            return (
              <label
                key={opt.value}
                htmlFor={optionId}
                className={cn(
                  'flex items-start gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs transition-colors hover:bg-subtle/60',
                  isDisabled && 'cursor-not-allowed opacity-60',
                  className,
                )}
              >
                <input
                  ref={idx === 0 ? ref : undefined}
                  id={optionId}
                  type="radio"
                  name={name}
                  value={opt.value}
                  disabled={isDisabled}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  {...props}
                />
                <span className="space-y-0.5">
                  <span className="block font-medium text-ink">{opt.label}</span>
                  {opt.description && (
                    <span className="block text-[11px] text-ink-subtle">
                      {opt.description}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>

        {error && <FormError id={`${groupId}-error`} message={error} />}
      </fieldset>
    );
  },
);
