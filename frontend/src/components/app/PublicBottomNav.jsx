import React from 'react';
import { Link } from 'react-router-dom';
import { ROLE } from '../../constants/enums';
import { ACCENT } from './accent';
import { Entry, itemClass } from './BottomNav';

/** Phone navigation of the public site, with the look of the signed-in one. Replaces the header links below `md`. */
export default function PublicBottomNav({ links }) {
  const accent = ACCENT[ROLE.STUDENT];
  return (
    <nav
      aria-label="Mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-4">
        {links.map(({ label, icon, to, active, onClick }) => (
          <li key={label}>
            <Link to={to} onClick={onClick} aria-current={active ? 'page' : undefined} className={itemClass(active, accent)}>
              <Entry icon={icon} label={label} active={active} accent={accent} />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
