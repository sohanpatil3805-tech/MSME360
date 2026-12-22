import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';
import {
  CONTROL_BASE_CLASSES,
  CONTROL_ERROR_CLASSES,
  FormField,
  getFieldDescribedBy,
} from './FormField';

export interface FormNumberInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string;
  error?: string;
  description?: string;
  containerClassName?: string;
}

export const FormNumberInput = forwardRef<
  HTMLInputElement,
  FormNumberInputProps
>(function FormNumberInput(
  {
    id,
    label,
    error,
    description,
    required,
    step = 'any',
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
    <FormField
      id={fieldId}
      label={label}
      required={required}
      error={error}
      description={description}
      className={containerClassName}
    >
      <input
        ref={ref}
        id={fieldId}
        type="number"
        inputMode="decimal"
        step={step}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          CONTROL_BASE_CLASSES,
          'font-mono tabular-nums',
          error && CONTROL_ERROR_CLASSES,
          className,
        )}
        {...props}
      />
    </FormField>
  );
});
