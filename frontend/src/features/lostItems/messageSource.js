import { listLostItemMessages, sendLostItemMessage } from '../../api/services/lostItemsService';
import { queryKeys } from '../../api/queryKeys';

/** Plugs the lost-item message endpoints into the shared message thread component. */
export const LOST_ITEM_MESSAGES = Object.freeze({
  queryKey: queryKeys.lostItems.messages,
  list: listLostItemMessages,
  send: sendLostItemMessage,
  marksNotificationsRead: false,
  seenPrefix: 'campus-retrieval:lost-item-seen:',
  closedText: 'This report is closed, so new messages cannot be sent.',
});
