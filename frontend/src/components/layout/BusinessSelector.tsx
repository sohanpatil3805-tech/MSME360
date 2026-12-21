import { Building2, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useBusiness } from '../../hooks/useBusiness';

interface BusinessSelectorProps {
  onCreateNew?: () => void;
}

export function BusinessSelector({ onCreateNew }: BusinessSelectorProps) {
  const { t } = useTranslation();
  const { businesses, selectedBusinessId, selectBusiness, isLoading } = useBusiness();

  return (
    <div className="flex items-center gap-1.5">
      <div className="flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 py-1.5">
        <Building2 className="h-3.5 w-3.5 shrink-0 text-brand" />
        <select
          aria-label={t('business.selectBusiness')}
          disabled={isLoading || businesses.length === 0}
          value={selectedBusinessId ?? ''}
          onChange={(e) => selectBusiness(e.target.value)}
          className="max-w-[170px] truncate bg-transparent text-xs font-medium text-ink focus:outline-none sm:max-w-[230px]"
        >
          {businesses.length === 0 ? (
            <option value="">{t('business.noBusinesses')}</option>
          ) : (
            businesses.map((biz) => (
              <option key={biz.id} value={biz.id}>
                {biz.business_name} ({biz.business_code})
              </option>
            ))
          )}
        </select>
      </div>
      {onCreateNew && (
        <button
          type="button"
          onClick={onCreateNew}
          title={t('business.addBusiness')}
          aria-label={t('business.addBusiness')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink-muted hover:bg-subtle hover:text-ink"
        >
          <Plus className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
