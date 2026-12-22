import React, { useState } from 'react';

const SIZES = {
  sm: 'w-10 h-10 text-xs',
  md: 'w-12 h-12 text-sm',
  lg: 'w-20 h-20 text-xl',
  xl: 'w-28 h-28 text-2xl',
};

export function initialsFor(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

/**
 * A round profile picture. Shows the uploaded image with object-fit: cover, or falls back to
 * clean user initials when no photo is set or the image fails to load.
 */
export default function Avatar({ url, name, size = 'sm', className = '' }) {
  const [broken, setBroken] = useState(null);
  const box = `${SIZES[size] || SIZES.sm} flex items-center justify-center shrink-0 rounded-full overflow-hidden ring-1 ring-slate-200 shadow-sm ${className}`;
  const label = name ? `Profile photo of ${name}` : 'Profile photo';

  if (url && broken !== url) {
    return (
      <span className={`${box} bg-white`}>
        <img src={url} alt={label} className="block h-full w-full object-cover" referrerPolicy="no-referrer" onError={() => setBroken(url)} />
      </span>
    );
  }
  return (
    <span
      className={`${box} bg-slate-100 text-slate-700 font-semibold select-none`}
      role="img"
      aria-label={name ? `${name} has no profile photo` : 'No profile photo'}
      data-testid="default-avatar"
    >
      <span aria-hidden="true">{initialsFor(name)}</span>
    </span>
  );
}
