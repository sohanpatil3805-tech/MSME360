import { useTranslation } from 'react-i18next';
import { Modal } from '../../components/ui/Modal';
import { useBusiness } from '../../hooks/useBusiness';
import { useBusinessMutations } from '../../hooks/useQueries';
import type { BusinessWritePayload } from '../../types/api';
import { BusinessForm } from './BusinessForm';

interface BusinessOnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

export function BusinessOnboardingModal({ open, onClose }: BusinessOnboardingModalProps) {
  const { t } = useTranslation();
  const { selectBusiness } = useBusiness();
  const { createBusiness } = useBusinessMutations(null);

  const handleCreate = async (payload: BusinessWritePayload) => {
    const created = await createBusiness.mutateAsync(payload);
    selectBusiness(created.id);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('business.createFirstTitle')}
      subtitle={t('business.createFirstSubtitle')}
      maxWidthClass="max-w-2xl"
    >
      <BusinessForm
        submitLabel={t('business.createButton')}
        isSubmitting={createBusiness.isPending}
        error={(createBusiness.error as Error | null) ?? null}
        onSubmit={handleCreate}
        onCancel={onClose}
      />
    </Modal>
  );
}
