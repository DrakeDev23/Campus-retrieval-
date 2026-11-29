
const freeze = (obj) => Object.freeze(obj);

export const ROLE = freeze({
  STUDENT: 'student',
  ADMINISTRATOR: 'administrator',
});

export const REPORT_TYPE = freeze({
  FOUND: 'found',
  MISSING: 'missing',
});

export const REPORT_STATUS = freeze({
  PENDING_REVIEW: 'pending_review',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
});

export const ITEM_STATUS = freeze({
  ACTIVE: 'active',
  CLAIMED: 'claimed',
  RESOLVED: 'resolved',
  ARCHIVED: 'archived',
});

export const CLAIM_STATUS = freeze({
  PENDING_REVIEW: 'pending_review',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CLOSED: 'closed',
  WITHDRAWN: 'withdrawn',
});

export const REVIEW_DECISION = freeze({
  APPROVED: 'approved',
  REJECTED: 'rejected',
});

export const PAGINATION = freeze({
  DEFAULT_PAGE: 1,
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 50,
});

export const ROLE_LABEL = freeze({
  [ROLE.STUDENT]: 'Student',
  [ROLE.ADMINISTRATOR]: 'Administrator',
});

export const REPORT_TYPE_LABEL = freeze({
  [REPORT_TYPE.FOUND]: 'Found item',
  [REPORT_TYPE.MISSING]: 'Missing item',
});

export const REPORT_STATUS_LABEL = freeze({
  [REPORT_STATUS.PENDING_REVIEW]: 'Pending review',
  [REPORT_STATUS.APPROVED]: 'Approved',
  [REPORT_STATUS.REJECTED]: 'Rejected',
  [REPORT_STATUS.CANCELLED]: 'Cancelled',
});

export const ITEM_STATUS_LABEL = freeze({
  [ITEM_STATUS.ACTIVE]: 'Active',
  [ITEM_STATUS.CLAIMED]: 'Claimed',
  [ITEM_STATUS.RESOLVED]: 'Resolved',
  [ITEM_STATUS.ARCHIVED]: 'Archived',
});

export const CLAIM_STATUS_LABEL = freeze({
  [CLAIM_STATUS.PENDING_REVIEW]: 'Pending review',
  [CLAIM_STATUS.APPROVED]: 'Approved',
  [CLAIM_STATUS.REJECTED]: 'Rejected',
  [CLAIM_STATUS.CLOSED]: 'Closed',
  [CLAIM_STATUS.WITHDRAWN]: 'Withdrawn',
});

export const isRole = (value) => Object.values(ROLE).includes(value);
