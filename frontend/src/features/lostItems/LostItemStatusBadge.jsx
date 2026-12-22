import React from 'react';
import { LOST_ITEM_STATUS_LABEL } from '../../constants/enums';
import StatusBadge from '../../components/ui/StatusBadge';

export default function LostItemStatusBadge({ status }) {
  return <StatusBadge status={status} label={LOST_ITEM_STATUS_LABEL[status]} showDot />;
}

/** Marks a record as a lost-item report, so it is never mistaken for a found item. */
export function LostItemTypeBadge() {
  return <StatusBadge status="lost" label="Lost item" />;
}
