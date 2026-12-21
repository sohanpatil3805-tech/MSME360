import { useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, toneForStatus } from '../../components/ui/StatusBadge';
import {
  useNotificationMutations,
  useNotificationPreferencesQuery,
  useNotificationsQuery,
} from '../../hooks/useQueries';
import { formatEnumLabel, formatTimestamp } from '../../utils/format';

export function NotificationsPage() {
  const { t, i18n } = useTranslation();
  const [filterRead, setFilterRead] = useState<'all' | 'unread'>('all');

  const notifQuery = useNotificationsQuery(
    filterRead === 'unread' ? { is_read: false } : {},
  );
  const prefQuery = useNotificationPreferencesQuery();
  const { markRead, updatePreferences } = useNotificationMutations();

  const items = notifQuery.data?.items ?? [];
  const pref = prefQuery.data;

  const togglePref = (
    key:
      | 'in_app_enabled'
      | 'email_enabled'
      | 'push_enabled'
      | 'financial_alerts_enabled'
      | 'overdue_invoice_alerts_enabled'
      | 'credit_readiness_alerts_enabled'
      | 'cashflow_risk_alerts_enabled',
  ) => {
    if (!pref) return;
    updatePreferences.mutate({ [key]: !pref[key] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('notifications.title')}
        subtitle={t('notifications.subtitle')}
        actions={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={filterRead === 'all' ? 'primary' : 'secondary'}
              onClick={() => setFilterRead('all')}
            >
              {t('common.all')}
            </Button>
            <Button
              size="sm"
              variant={filterRead === 'unread' ? 'primary' : 'secondary'}
              onClick={() => setFilterRead('unread')}
            >
              Unread
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {notifQuery.isLoading ? (
            <Card className="p-5">
              <LoadingSkeleton lines={5} />
            </Card>
          ) : notifQuery.error ? (
            <ErrorState error={notifQuery.error} onRetry={() => void notifQuery.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-5 w-5" />}
              title={t('notifications.empty')}
              body="Future alert categories (overdue invoices, cash-flow warnings, stress signals, and credit-readiness changes) will appear here."
            />
          ) : (
            items.map((item) => (
              <Card
                key={item.id}
                className={item.is_read ? '' : 'border-brand/40 bg-brand-soft/15'}
              >
                <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={toneForStatus(item.severity)}>
                        {item.severity}
                      </StatusBadge>
                      <StatusBadge tone="neutral">
                        {formatEnumLabel(item.notification_type)}
                      </StatusBadge>
                      {!item.is_read && <StatusBadge tone="brand">Unread</StatusBadge>}
                    </div>
                    <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                    <p className="text-xs leading-relaxed text-ink-muted">{item.message}</p>
                    <p className="text-[11px] text-ink-subtle">
                      {formatTimestamp(item.created_at, i18n.language)}
                    </p>
                  </div>

                  {!item.is_read && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={markRead.isPending}
                      onClick={() => markRead.mutate(item.id)}
                      className="shrink-0"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t('notifications.markRead')}
                    </Button>
                  )}
                </CardBody>
              </Card>
            ))
          )}
        </div>

        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-ink">
                {t('notifications.preferencesTitle')}
              </h2>
              <p className="text-xs text-ink-subtle">Channels & future alert subscriptions</p>
            </div>
          </CardHeader>
          <CardBody className="space-y-3 text-xs">
            {prefQuery.isLoading && <LoadingSkeleton lines={4} />}
            {prefQuery.error && <ErrorState error={prefQuery.error} />}
            {pref && (
              <>
                {(
                  [
                    ['in_app_enabled', 'In-app notifications'],
                    ['email_enabled', 'Email alerts (future delivery)'],
                    ['push_enabled', 'Push notifications (future mobile)'],
                    ['financial_alerts_enabled', 'Financial stress warnings'],
                    ['overdue_invoice_alerts_enabled', 'Overdue invoice reminders'],
                    ['cashflow_risk_alerts_enabled', 'Cash-flow risk alerts'],
                    ['credit_readiness_alerts_enabled', 'Credit readiness updates'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-canvas/50 px-3 py-2.5"
                  >
                    <span className="font-medium text-ink">{label}</span>
                    <input
                      type="checkbox"
                      checked={pref[key]}
                      disabled={updatePreferences.isPending}
                      onChange={() => togglePref(key)}
                      className="h-4 w-4 accent-brand"
                    />
                  </label>
                ))}
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
