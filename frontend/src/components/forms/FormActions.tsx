import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';

export interface FormActionsProps {
  submitLabel?: string;
  submittingLabel?: string;
  isSubmitting?: boolean;
  isDisabled?: boolean;
  onReset?: () => void;
  resetLabel?: string;
  onCancel?: () => void;
  cancelLabel?: string;
  extraActions?: ReactNode;
  align?: 'left' | 'right' | 'between' | 'full';
  className?: string;
}

export function FormActions({
  submitLabel,
  submittingLabel,
  isSubmitting = false,
  isDisabled = false,
  onReset,
  resetLabel,
  onCancel,
  cancelLabel,
  extraActions,
  align = 'right',
  className,
}: FormActionsProps) {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-2 pt-2',
        align === 'right' && 'justify-end',
        align === 'left' && 'justify-start',
        align === 'between' && 'justify-between',
        className,
      )}
    >
      {extraActions}
      {onCancel && (
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          {cancelLabel ?? t('common.cancel')}
        </Button>
      )}
      {onReset && (
        <Button
          type="button"
          variant="secondary"
          onClick={onReset}
          disabled={isSubmitting}
        >
          {resetLabel ?? t('forms.reset')}
        </Button>
      )}
      <Button
        type="submit"
        variant="primary"
        disabled={isSubmitting || isDisabled}
        aria-busy={isSubmitting || undefined}
        className={cn(align === 'full' && 'w-full')}
      >
        {isSubmitting
          ? (submittingLabel ?? t('forms.submitting'))
          : (submitLabel ?? t('common.save'))}
      </Button>
    </div>
  );
}
