import React from 'react';
import { CLAIM_STATUS, CLAIM_STATUS_LABEL } from '../../constants/enums';
import StatusBadge from '../../components/ui/StatusBadge';

export default function ClaimStatusBadge({ status }) {
  return <StatusBadge status={status} label={CLAIM_STATUS_LABEL[status]} />;
}

export const CLAIM_STATUS_HELP = Object.freeze({
  [CLAIM_STATUS.PENDING_REVIEW]: 'Staff are reviewing your claim. They may message you here for more details.',
  [CLAIM_STATUS.APPROVED]: 'Approved. Bring your student ID to the lost-and-found desk to pick the item up.',
  [CLAIM_STATUS.REJECTED]: 'This claim was not approved.',
  [CLAIM_STATUS.CLOSED]: 'The item was handed over. This claim is closed.',
  [CLAIM_STATUS.WITHDRAWN]: 'You withdrew this claim.',
});
