import { useQuery } from '@tanstack/react-query';
import { listNotifications } from '../api/services/notificationsService';
import { queryKeys } from '../api/queryKeys';

const POLL_MS = 15_000;

/** Unread claim messages for the signed-in user. One shared query feeds the bell, the sidebar and the claim lists. */
export function useNotifications() {
  const query = useQuery({
    queryKey: queryKeys.notifications,
    queryFn: ({ signal }) => listNotifications({ signal }),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
  return {
    query,
    unreadCount: query.data?.unread_count ?? 0,
    items: query.data?.items ?? [],
    /** Unread messages per claim id. */
    unreadByClaim: Object.fromEntries((query.data?.items ?? []).map((n) => [n.claim_id, n.unread_count])),
  };
}
