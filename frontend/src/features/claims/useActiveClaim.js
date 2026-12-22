import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listMyClaims } from '../../api/services/usersService';
import { queryKeys } from '../../api/queryKeys';
import { PAGINATION } from '../../constants/enums';
import { ACTIVE_CLAIM_STATUSES } from './claimRules';

const PARAMS = Object.freeze({ pageSize: PAGINATION.MAX_PAGE_SIZE });

/** The signed-in student's pending or approved claims, keyed by item id. */
export function useActiveClaims(enabled = true) {
  const query = useQuery({
    queryKey: queryKeys.users.myClaims(PARAMS),
    queryFn: ({ signal }) => listMyClaims(PARAMS, { signal }),
    enabled,
  });
  const claims = query.data?.items;
  const byItem = useMemo(() => {
    const map = new Map();
    (claims || []).forEach((claim) => {
      if (ACTIVE_CLAIM_STATUSES.includes(claim.claim_status)) map.set(claim.item_id, claim);
    });
    return map;
  }, [claims]);
  return { byItem, isPending: enabled && query.isPending };
}

/** The signed-in student's pending or approved claim on this item, or null. Rejected and withdrawn claims do not count. */
export function useActiveClaim(itemId, enabled) {
  const { byItem, isPending } = useActiveClaims(enabled);
  return { claim: byItem.get(itemId) || null, isPending };
}
