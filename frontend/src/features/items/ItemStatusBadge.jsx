import React from 'react';
import { ITEM_STATUS_LABEL } from '../../constants/enums';
import StatusBadge from '../../components/ui/StatusBadge';

export default function ItemStatusBadge({ status }) {
  return <StatusBadge status={status} label={ITEM_STATUS_LABEL[status]} />;
}
