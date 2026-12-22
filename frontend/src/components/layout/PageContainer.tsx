import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface PageContainerProps {
  children: ReactNode;
  className?: string;
}

/**
 * Standard content container inside AppShell.
 * Constrains width and prevents horizontal overflow across viewports.
 */
export function PageContainer({ children, className }: PageContainerProps) {
  return (
    <div className={cn('mx-auto w-full min-w-0 max-w-[1440px]', className)}>
      {children}
    </div>
  );
}
