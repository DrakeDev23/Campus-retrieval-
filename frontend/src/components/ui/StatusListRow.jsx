import React from 'react';
import { Link } from 'react-router-dom';
import StatusBadge, { isActiveStatus, isResolvedStatus } from './StatusBadge';

export default function StatusListRow({
  status,
  title,
  titleTo,
  date,
  help,
  badges,
  actions,
}) {
  const active = isActiveStatus(status);
  const resolved = isResolvedStatus(status);

  const className = [
    'status-list-row',
    active ? 'status-list-row--active' : '',
    resolved ? 'status-list-row--resolved' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const titleNode = titleTo ? (
    <Link to={titleTo} className="status-list-row__title">
      {title}
    </Link>
  ) : (
    <p className="status-list-row__title">{title}</p>
  );

  return (
    <li className={className}>
      <div className="min-w-0 flex-1">
        {titleNode}
        {date && <p className="status-list-row__meta">{date}</p>}
        {help && <p className="status-list-row__meta">{help}</p>}
        {badges && <div className="mt-2 flex flex-wrap items-center gap-2">{badges}</div>}
      </div>
      <div className="flex flex-col items-end gap-2 shrink-0">
        <StatusBadge status={status} />
        {actions}
      </div>
    </li>
  );
}
