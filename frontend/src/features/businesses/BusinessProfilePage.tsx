import { useState, type FormEvent } from 'react';
import { Building2, Plus, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useOutletContext } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField, INPUT_CLASSES } from '../../components/ui/FormField';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge, toneForStatus } from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useBusiness } from '../../hooks/useBusiness';
import { useBusinessMembersQuery, useBusinessMutations } from '../../hooks/useQueries';
import type { BusinessWritePayload, MembershipRole } from '../../types/api';
import { BusinessForm } from './BusinessForm';

interface ShellContext {
  openCreateBusiness: () => void;
}

export function BusinessProfilePage() {
  const { t } = useTranslation();
  const { openCreateBusiness } = useOutletContext<ShellContext>();
  const { user } = useAuth();
  const { businesses, selectedBusiness, selectedBusinessId, selectBusiness } = useBusiness();
  const { updateBusiness, addMember } = useBusinessMutations(selectedBusinessId);
  const membersQuery = useBusinessMembersQuery(selectedBusinessId);

  const [savedBanner, setSavedBanner] = useState(false);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<MembershipRole>('STAFF');

  if (!selectedBusiness) {
    return (
      <EmptyState
        icon={<Building2 className="h-5 w-5" />}
        title={t('business.noBusinesses')}
        body={t('business.createFirstSubtitle')}
        action={
          user?.role !== 'LENDER' ? (
            <Button variant="primary" onClick={openCreateBusiness}>
              <Plus className="h-4 w-4" />
              {t('business.createButton')}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const handleUpdate = async (payload: BusinessWritePayload) => {
    setSavedBanner(false);
    await updateBusiness.mutateAsync(payload);
    setSavedBanner(true);
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!memberEmail.trim()) return;
    await addMember.mutateAsync({ email: memberEmail.trim(), role: memberRole });
    setMemberEmail('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('business.profileTitle')}
        subtitle={t('business.profileSubtitle')}
        actions={
          user?.role !== 'LENDER' ? (
            <Button variant="secondary" size="sm" onClick={openCreateBusiness}>
              <Plus className="h-3.5 w-3.5" />
              {t('business.addBusiness')}
            </Button>
          ) : undefined
        }
      />

      {/* Business Switcher Cards */}
      {businesses.length > 1 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {businesses.map((biz) => {
            const active = biz.id === selectedBusiness.id;
            return (
              <button
                key={biz.id}
                type="button"
                onClick={() => selectBusiness(biz.id)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? 'border-brand bg-brand-soft/40'
                    : 'border-border bg-surface hover:bg-canvas'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-ink">{biz.business_name}</span>
                  <StatusBadge tone={active ? 'brand' : 'neutral'}>{biz.business_code}</StatusBadge>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  {biz.city || '—'} · {biz.preferred_currency}
                </p>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-ink">{selectedBusiness.business_name}</h2>
              <p className="font-mono text-xs text-ink-subtle">
                {t('business.fields.businessCode')}: {selectedBusiness.business_code}
              </p>
            </div>
            <StatusBadge tone="ok">ACTIVE</StatusBadge>
          </CardHeader>
          <CardBody className="space-y-4">
            {savedBanner && (
              <div
                role="status"
                className="rounded-lg border border-positive/25 bg-positive-soft px-3.5 py-2 text-xs font-medium text-positive"
              >
                Business profile updated.
              </div>
            )}
            <BusinessForm
              key={selectedBusiness.id}
              initial={selectedBusiness}
              submitLabel={t('business.saveChanges')}
              isSubmitting={updateBusiness.isPending}
              error={(updateBusiness.error as Error | null) ?? null}
              onSubmit={handleUpdate}
            />
          </CardBody>
        </Card>

        {/* Team Memberships */}
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-semibold text-ink">Authorized Members</h2>
              <p className="text-xs text-ink-subtle">
                Business-level roles (Owner, Manager, Staff)
              </p>
            </div>
          </CardHeader>
          <CardBody className="space-y-4">
            {membersQuery.error && <ErrorState error={membersQuery.error} />}
            <div className="space-y-2">
              {(membersQuery.data ?? []).map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-canvas/60 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-ink">
                      {`${m.user_first_name} ${m.user_last_name}`.trim() || m.user_email}
                    </p>
                    <p className="truncate text-[11px] text-ink-subtle">{m.user_email}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <StatusBadge tone="brand">{m.role}</StatusBadge>
                    <StatusBadge tone={toneForStatus(m.status)}>{m.status}</StatusBadge>
                  </div>
                </div>
              ))}
            </div>

            {user?.role !== 'LENDER' && (
              <form onSubmit={handleAddMember} className="space-y-3 border-t border-border pt-4">
                {addMember.error && <ErrorState error={addMember.error as Error} />}
                <FormField id="member-email" label="Add member by email">
                  <input
                    id="member-email"
                    type="email"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    className={INPUT_CLASSES}
                    placeholder="staff@business.in"
                  />
                </FormField>
                <div className="flex gap-2">
                  <select
                    aria-label="Member role"
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as MembershipRole)}
                    className={INPUT_CLASSES}
                  >
                    <option value="STAFF">Authorized Staff</option>
                    <option value="MANAGER">Business Manager</option>
                    <option value="OWNER">Business Owner</option>
                  </select>
                  <Button type="submit" variant="secondary" disabled={addMember.isPending}>
                    <UserPlus className="h-4 w-4" />
                    Add
                  </Button>
                </div>
              </form>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
