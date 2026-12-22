import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useId, useState, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';
import {
  CONTROL_BASE_CLASSES,
  CONTROL_ERROR_CLASSES,
  FormField,
  getFieldDescribedBy,
} from './FormField';

export interface FormPasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string;
  error?: string;
  description?: string;
  containerClassName?: string;
  showLabelText?: boolean;
}

export const FormPasswordInput = forwardRef<
  HTMLInputElement,
  FormPasswordInputProps
>(function FormPasswordInput(
  {
    id,
    label,
    error,
    description,
    required,
    disabled,
    showLabelText = true,
    className,
    containerClassName,
    ...props
  },
  ref,
) {
  const { t } = useTranslation();
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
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
      <div className="relative">
        <input
          ref={ref}
          id={fieldId}
          type={visible ? 'text' : 'password'}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            CONTROL_BASE_CLASSES,
            showLabelText ? 'pr-18' : 'pr-10',
            error && CONTROL_ERROR_CLASSES,
            className,
          )}
          {...props}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')}
          aria-pressed={visible}
          className="absolute inset-y-0 right-2 inline-flex items-center gap-1 rounded px-2 text-xs font-medium text-ink-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-50"
        >
          {visible ? (
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {showLabelText && (
            <span>{visible ? t('auth.hidePassword') : t('auth.showPassword')}</span>
          )}
        </button>
      </div>
    </FormField>
  );
});
