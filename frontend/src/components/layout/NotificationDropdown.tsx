import { useEffect, useRef, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useNotificationMutations, useNotificationsQuery } from '../../hooks/useQueries';
import { formatTimestamp } from '../../utils/format';
import { StatusBadge, toneForStatus } from '../ui/StatusBadge';

export function NotificationDropdown() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const notificationsQuery = useNotificationsQuery({ page: 1 });
  const { markRead } = useNotificationMutations();
  const items = notificationsQuery.data?.items ?? [];
  const unreadCount = items.filter((n) => !n.is_read).length;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('notifications.title')}
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-ink-muted transition-colors hover:bg-subtle hover:text-ink"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            data-testid="unread-badge"
            className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[90vw] rounded-xl border border-border bg-surface shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="text-xs font-semibold text-ink">{t('notifications.title')}</span>
            <span className="text-[11px] text-ink-subtle">
              {unreadCount > 0 ? `${unreadCount} ${t('notifications.unread')}` : t('notifications.allRead')}
            </span>
          </div>

          <div className="max-h-72 divide-y divide-border/70 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-ink-subtle">
                {t('notifications.empty')}
              </p>
            ) : (
              items.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className={`px-4 py-3 ${item.is_read ? 'bg-surface' : 'bg-brand-soft/30'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <StatusBadge tone={toneForStatus(item.severity)}>{item.severity}</StatusBadge>
                    {!item.is_read && (
                      <button
                        type="button"
                        onClick={() => markRead.mutate(item.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-brand hover:underline"
                      >
                        <Check className="h-3 w-3" />
                        {t('notifications.markRead')}
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">{item.message}</p>
                  <p className="mt-1 text-[10px] text-ink-subtle">
                    {formatTimestamp(item.created_at, i18n.language)}
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-border px-4 py-2.5 text-center">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-brand hover:underline"
            >
              {t('notifications.viewAll')}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
