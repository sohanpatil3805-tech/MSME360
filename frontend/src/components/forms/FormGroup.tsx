import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export interface FormGroupProps {
  children: ReactNode;
  cols?: 1 | 2 | 3;
  className?: string;
}

export function FormGroup({
  children,
  cols = 1,
  className,
}: FormGroupProps) {
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-4',
        cols === 2 && 'sm:grid-cols-2',
        cols === 3 && 'sm:grid-cols-3',
        className,
      )}
    >
      {children}
    </div>
  );
}
