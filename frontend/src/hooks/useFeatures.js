import { useQuery } from '@tanstack/react-query';
import { getFeatures } from '../api/services/featuresService';
import { queryKeys } from '../api/queryKeys';

/** Server-side switches. `pickupPin` stays false until the server confirms the legacy PIN workflow is enabled. */
export function useFeatures() {
  const query = useQuery({
    queryKey: queryKeys.features,
    queryFn: ({ signal }) => getFeatures({ signal }),
    staleTime: 5 * 60_000,
  });
  return { pickupPin: query.data?.pickup_pin === true, isPending: query.isPending };
}
