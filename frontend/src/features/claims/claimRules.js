export const CLAIM_MESSAGE_MIN = 10;
export const CLAIM_MESSAGE_MAX = 2000;
export const MESSAGE_MAX = 2000;

export const ACTIVE_CLAIM_STATUSES = Object.freeze(['pending_review', 'approved']);

/** Claims whose message thread no longer accepts new messages. */
export const CLOSED_THREAD_STATUSES = Object.freeze(['withdrawn', 'closed']);
