import { forwardRef, useId, type TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';
import {
  CONTROL_BASE_CLASSES,
  CONTROL_ERROR_CLASSES,
  FormField,
  getFieldDescribedBy,
} from './FormField';

export interface FormTextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  description?: string;
  containerClassName?: string;
}

export const FormTextarea = forwardRef<HTMLTextAreaElement, FormTextareaProps>(
  function FormTextarea(
    {
      id,
      label,
      error,
      description,
      required,
      rows = 3,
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
        <textarea
          ref={ref}
          id={fieldId}
          rows={rows}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            CONTROL_BASE_CLASSES,
            'min-h-[84px] resize-y',
            error && CONTROL_ERROR_CLASSES,
            className,
          )}
          {...props}
        />
      </FormField>
    );
  },
);
