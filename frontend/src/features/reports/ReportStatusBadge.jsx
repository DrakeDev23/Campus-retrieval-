import React from 'react';
import { REPORT_STATUS_LABEL, REPORT_TYPE, REPORT_TYPE_LABEL } from '../../constants/enums';
import StatusBadge from '../../components/ui/StatusBadge';

export default function ReportStatusBadge({ status }) {
  return <StatusBadge status={status} label={REPORT_STATUS_LABEL[status]} />;
}

export function ReportTypeBadge({ type }) {
  const status = type === REPORT_TYPE.FOUND ? 'found' : 'missing';
  return <StatusBadge status={status} label={REPORT_TYPE_LABEL[type]} />;
}
