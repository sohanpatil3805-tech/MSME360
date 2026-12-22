import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { getBreadcrumbs, type BreadcrumbItem } from '../../app/routes';
import { cn } from '../../lib/cn';

interface BreadcrumbsProps {
  items?: BreadcrumbItem[];
  className?: string;
}

export function Breadcrumbs({ items, className }: BreadcrumbsProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const resolvedItems = items ?? getBreadcrumbs(pathname);

  if (resolvedItems.length === 0) {
    return null;
  }

  return (
    <nav aria-label="Breadcrumb" className={cn('flex items-center text-xs text-ink-subtle', className)}>
      <ol className="flex flex-wrap items-center gap-1">
        {resolvedItems.map((item, index) => {
          const label = t(item.labelKey, { defaultValue: item.fallbackLabel });
          return (
            <li key={`${item.to}-${index}`} className="flex items-center gap-1">
              {index > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-ink-subtle/70" aria-hidden="true" />}
              {item.isCurrent ? (
                <span aria-current="page" className="font-medium text-ink-muted">
                  {label}
                </span>
              ) : (
                <Link
                  to={item.to}
                  className="rounded px-1 py-0.5 transition-colors hover:bg-subtle hover:text-ink"
                >
                  {label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
