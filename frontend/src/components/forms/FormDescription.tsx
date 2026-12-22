import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type FormDescriptionProps = HTMLAttributes<HTMLParagraphElement>;

export function FormDescription({
  children,
  className,
  ...props
}: FormDescriptionProps) {
  if (!children) return null;

  return (
    <p
      className={cn('text-[11px] leading-relaxed text-ink-subtle', className)}
      {...props}
    >
      {children}
    </p>
  );
}
