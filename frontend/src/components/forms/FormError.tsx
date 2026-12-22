import { AlertCircle } from 'lucide-react';
import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export interface FormErrorProps extends HTMLAttributes<HTMLParagraphElement> {
  message?: string;
}

export function FormError({
  message,
  children,
  className,
  ...props
}: FormErrorProps) {
  const content = message ?? children;
  if (!content) return null;

  return (
    <p
      role="alert"
      className={cn(
        'flex items-center gap-1.5 text-[11px] font-medium text-danger',
        className,
      )}
      {...props}
    >
      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{content}</span>
    </p>
  );
}
