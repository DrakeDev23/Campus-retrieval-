import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSecretTap } from '../../hooks/useSecretTap';
import { ROUTES } from '../../routes/paths';
import Brand from './Brand';

// touch-manipulation: rapid taps on a phone must count as taps, not start a double-tap zoom.
const FOCUS = 'touch-manipulation rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';

/**
 * The logo as a normal link. Every click goes to `to`. The fifth click within three seconds
 * goes to the administrator sign-in page instead. There is deliberately no visible hint of that:
 * the page is protected by the backend (role check), not by being hard to find.
 */
export default function BrandLink({ to = ROUTES.home, size, className = '' }) {
  const navigate = useNavigate();
  const register = useSecretTap({ taps: 5, windowMs: 3000, key: 'brand-logo', onTrigger: () => navigate(ROUTES.adminLogin) });

  return (
    <Link to={to} onClick={(event) => register(event) && event.preventDefault()} className={`${FOCUS} ${className}`.trim()}>
      <Brand size={size} />
    </Link>
  );
}
