import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';
import {
  CONTROL_BASE_CLASSES,
  CONTROL_ERROR_CLASSES,
  FormField,
  getFieldDescribedBy,
} from './FormField';

export interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  description?: string;
  containerClassName?: string;
}

export const FormInput = forwardRef<HTMLInputElement, FormInputProps>(
  function FormInput(
    {
      id,
      label,
      error,
      description,
      required,
      className,
      containerClassName,
      type = 'text',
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
          type={type}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            CONTROL_BASE_CLASSES,
            error && CONTROL_ERROR_CLASSES,
            className,
          )}
          {...props}
        />
      </FormField>
    );
  },
);
