import { Sprout } from 'lucide-react';
import { useBusiness } from '../../hooks/useBusiness';
import { useGrowthAdviceQuery } from '../../hooks/useQueries';
import { StressPage } from '../business-stress/shared';
import { GrowthAdvisor } from './AdviceList';

export function GrowthAdvisorPage() {
  const { selectedBusinessId } = useBusiness();
  const query = useGrowthAdviceQuery(selectedBusinessId);

  return (
    <StressPage
      title="Growth Advisor"
      subtitle="Where the business can grow, and what to fix before that."
      icon={<Sprout className="h-5 w-5" />}
      query={query}
    >
      {() => <GrowthAdvisor query={query} />}
    </StressPage>
  );
}
