import { useQuery } from '@tanstack/react-query';
import { listMyClaims } from '../../api/services/usersService';
import { queryKeys } from '../../api/queryKeys';
import { PAGINATION } from '../../constants/enums';
import { ACTIVE_CLAIM_STATUSES } from './claimRules';

const PARAMS = Object.freeze({ pageSize: PAGINATION.MAX_PAGE_SIZE });

/** The signed-in student's pending or approved claim on this item, or null. Rejected and withdrawn claims do not count. */
export function useActiveClaim(itemId, enabled) {
  const query = useQuery({
    queryKey: queryKeys.users.myClaims(PARAMS),
    queryFn: ({ signal }) => listMyClaims(PARAMS, { signal }),
    enabled,
  });
  const claim = query.data?.items.find((c) => c.item_id === itemId && ACTIVE_CLAIM_STATUSES.includes(c.claim_status)) || null;
  return { claim, isPending: enabled && query.isPending };
}
