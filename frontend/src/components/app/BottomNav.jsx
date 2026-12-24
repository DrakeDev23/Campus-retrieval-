import React from 'react';
import { NavLink, matchPath, useLocation } from 'react-router-dom';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROLE } from '../../constants/enums';
import { NAVIGATION } from '../../routes/navigation';
import { ACCENT } from './accent';
import { Menu } from './icons';

export const itemClass = (active, accent) =>
  [
    'relative flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors duration-200 motion-reduce:transition-none',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500',
    active ? accent.active : 'text-slate-600 active:text-slate-900',
  ].join(' ');

export function Entry({ icon: Icon, label, active, accent }) {
  return (
    <>
      <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200 motion-reduce:transition-none ${active ? accent.tint : ''}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span>{label}</span>
    </>
  );
}

/** Phone and tablet navigation: the three main pages plus "More" for the rest. Replaces the sidebar below `lg`. */
export default function BottomNav({ moreOpen, onMore }) {
  const { role } = useCurrentUser();
  const { pathname } = useLocation();
  const links = NAVIGATION[role] || [];
  const accent = ACCENT[role] || ACCENT[ROLE.STUDENT];
  const main = links.filter((link) => link.short);
  const onSecondaryPage = links.some((link) => !link.short && matchPath({ path: link.to, end: false }, pathname));

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-4">
        {main.map((link) => (
          <li key={link.to}>
            <NavLink to={link.to} end={link.end} aria-label={link.label} className={({ isActive }) => itemClass(isActive, accent)}>
              {({ isActive }) => <Entry icon={link.icon} label={link.short} active={isActive} accent={accent} />}
            </NavLink>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={onMore}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={itemClass(onSecondaryPage || moreOpen, accent)}
          >
            <Entry icon={Menu} label="More" active={onSecondaryPage || moreOpen} accent={accent} />
          </button>
        </li>
      </ul>
    </nav>
  );
}
