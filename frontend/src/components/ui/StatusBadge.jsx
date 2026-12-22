import React from 'react';

const ICONS = {
  clock: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" d="M12 7v5l3 2" />
    </svg>
  ),
  checkCircle: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" />
    </svg>
  ),
  archive: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path strokeLinecap="round" d="M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8M10 12h4" />
    </svg>
  ),
  minusCircle: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" d="M8 12h8" />
    </svg>
  ),
  xCircle: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" d="M9 9l6 6M15 9l-6 6" />
    </svg>
  ),
  package: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinejoin="round" d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
      <path strokeLinecap="round" d="M3.5 8.5L12 13l8.5-4.5M12 13v9" />
    </svg>
  ),
  alert: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinejoin="round" d="M12 3l10 18H2L12 3z" />
      <path strokeLinecap="round" d="M12 10v4M12 17h.01" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
    </svg>
  ),
};

export const STATUS_CONFIG = Object.freeze({
  pending: { label: 'Pending review', icon: 'clock', isActive: true, isResolved: false },
  pending_review: { label: 'Pending review', icon: 'clock', isActive: true, isResolved: false },
  approved: { label: 'Approved', icon: 'checkCircle', isActive: true, isResolved: false },
  claimed: { label: 'Claimed', icon: 'clock', isActive: true, isResolved: false },
  closed: { label: 'Closed', icon: 'archive', isActive: false, isResolved: true },
  withdrawn: { label: 'Withdrawn', icon: 'minusCircle', isActive: false, isResolved: true },
  cancelled: { label: 'Cancelled', icon: 'minusCircle', isActive: false, isResolved: true },
  rejected: { label: 'Rejected', icon: 'xCircle', isActive: false, isResolved: true },
  resolved: { label: 'Resolved', icon: 'archive', isActive: false, isResolved: true },
  archived: { label: 'Archived', icon: 'minusCircle', isActive: false, isResolved: true },
  active: { label: 'Active', icon: 'checkCircle', isActive: false, isResolved: false },
  open: { label: 'Open', icon: 'search', isActive: true, isResolved: false },
  potential_match: { label: 'Potential match', icon: 'alert', isActive: true, isResolved: false },
  recovered: { label: 'Recovered', icon: 'checkCircle', isActive: false, isResolved: true },
  found: { label: 'Found item', icon: null, isActive: false, isResolved: false, isType: true },
  missing: { label: 'Lost item', icon: null, isActive: false, isResolved: false, isType: true },
  lost: { label: 'Lost item', icon: null, isActive: false, isResolved: false, isType: true },
  green: { label: null, icon: 'checkCircle', isActive: false, isResolved: false },
  red: { label: null, icon: 'xCircle', isActive: false, isResolved: false },
  amber: { label: null, icon: 'clock', isActive: true, isResolved: false },
  blue: { label: null, icon: 'search', isActive: false, isResolved: false },
  gray: { label: null, icon: 'minusCircle', isActive: false, isResolved: true },
});

const TONE_ALIAS = Object.freeze({
  green: 'approved',
  amber: 'pending',
  blue: 'closed',
  red: 'rejected',
  gray: 'withdrawn',
});

const FALLBACK = Object.freeze({
  label: null,
  icon: 'minusCircle',
  isActive: false,
  isResolved: true,
  isType: false,
});

export function resolveStatusConfig(status) {
  if (!status) return { ...FALLBACK, label: 'Unknown' };
  const hit = STATUS_CONFIG[status] || STATUS_CONFIG[TONE_ALIAS[status]];
  if (hit) return hit;
  return {
    ...FALLBACK,
    label: String(status).replace(/[_-]+/g, ' '),
  };
}

export function isActiveStatus(status) {
  return Boolean(resolveStatusConfig(status).isActive);
}

export function isResolvedStatus(status) {
  return Boolean(resolveStatusConfig(status).isResolved);
}

export default function StatusBadge({ status, tone, label, children, showDot = false }) {
  const key = status || tone || 'withdrawn';
  const config = resolveStatusConfig(key);
  const text = label || children || config.label || key;
  const isType = Boolean(config.isType);
  const isActive = Boolean(config.isActive) && !isType;
  const iconKey = config.icon;
  const icon = iconKey ? ICONS[iconKey] : null;

  const className = [
    'status-badge',
    isType ? 'status-badge--type' : '',
    isActive ? 'status-badge--active' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span role="status" aria-label={`Status: ${text}`} className={className}>
      {isActive && showDot ? (
        <span className="status-badge__dot" aria-hidden="true" />
      ) : icon ? (
        <span className="status-badge__icon">{icon}</span>
      ) : null}
      <span>{text}</span>
    </span>
  );
}
