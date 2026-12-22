import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { useProfilePhoto } from '../../auth/identityContext';
import Avatar from '../ui/Avatar';
import ProfilePhotoDialog from './ProfilePhotoDialog';
import { useNotifications } from '../../hooks/useNotifications';
import { ROLE, ROLE_LABEL } from '../../constants/enums';
import { displayName } from '../../features/home/displayName';
import { NAVIGATION } from '../../routes/navigation';
import { ROUTES } from '../../routes/paths';
import { Camera, LogOut, Menu, Search, X } from './icons';

const ACCENT = {
  [ROLE.STUDENT]: { solid: 'bg-blue-600', hover: 'hover:bg-blue-700', text: 'text-blue-600', portal: 'Student Portal' },
  [ROLE.ADMINISTRATOR]: { solid: 'bg-amber-600', hover: 'hover:bg-amber-700', text: 'text-amber-600', portal: 'Admin Portal' },
};

const focusRing = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';

export default function Sidebar({ layout = 'expanded', onToggleCollapse, onClose, closeButtonRef }) {
  const { user, role, signOut } = useCurrentUser();
  const links = NAVIGATION[role] || [];
  const accent = ACCENT[role] || ACCENT[ROLE.STUDENT];
  const name = displayName(user);
  const photo = useProfilePhoto();
  const [photoOpen, setPhotoOpen] = useState(false);
  const collapsed = layout === 'collapsed';
  const { unreadCount } = useNotifications();

  const navClass = ({ isActive }) =>
    [
      'relative flex items-center rounded-xl text-xs font-semibold transition',
      focusRing,
      collapsed ? 'w-11 h-11 justify-center' : 'w-full gap-3 px-3 py-2.5',
      isActive ? `${accent.solid} text-white shadow-sm` : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80',
    ].join(' ');

  const brandTile = (
    <span className={`flex items-center justify-center rounded-xl text-white shadow-sm ${accent.solid} ${collapsed ? 'h-10 w-10' : 'h-9 w-9'}`}>
      <Search className="w-5 h-5" />
    </span>
  );

  return (
    <div className={`flex flex-col h-full bg-white border-r border-slate-200 select-none ${collapsed ? 'w-20 items-center' : 'w-72 max-w-full'}`}>
      <div className={`border-b border-slate-200/80 ${collapsed ? 'w-full px-2 py-4 flex flex-col items-center gap-3' : 'p-5 flex items-center justify-between'}`}>
        <Link
          to={ROUTES.appHome}
          className={`flex items-center gap-2.5 rounded-xl ${focusRing}`}
          aria-label={collapsed ? `CampusRetrieval ${accent.portal}, home` : undefined}
          title={collapsed ? `CampusRetrieval ${accent.portal}` : undefined}
        >
          {brandTile}
          {!collapsed && (
            <span className="flex flex-col leading-tight">
              <span className="text-base font-bold text-slate-900 tracking-tight">
                Campus<span className={accent.text}>Retrieval</span>
              </span>
              <span className="text-[10px] font-semibold text-slate-400 tracking-wider uppercase">{accent.portal}</span>
            </span>
          )}
        </Link>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className={`p-2 text-slate-500 hover:text-slate-800 rounded-xl hover:bg-slate-100 transition ${focusRing}`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        {onClose && (
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className={`p-2 text-slate-500 hover:text-slate-800 rounded-xl hover:bg-slate-100 transition ${focusRing}`}
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav aria-label="Main" className={`flex-1 overflow-y-auto py-4 ${collapsed ? 'w-full px-2 flex flex-col items-center gap-1.5' : 'px-3 space-y-1'}`}>
        {!collapsed && (
          <p className="px-3 pb-2 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            {role === ROLE.ADMINISTRATOR ? 'Administrator Controls' : 'Navigation'}
          </p>
        )}
        {links.map((link) => {
          const Icon = link.icon;
          const unread = link.unreadBadge ? unreadCount : 0;
          const badgeText = unread > 99 ? '99+' : String(unread);
          const unreadLabel = unread ? `${link.label}, ${unread} unread` : link.label;
          return (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={navClass}
              aria-label={collapsed || unread ? unreadLabel : undefined}
              title={collapsed ? unreadLabel : undefined}
            >
              {({ isActive }) => (
                <>
                  {Icon && <Icon className={`shrink-0 ${collapsed ? 'w-5 h-5' : 'w-4 h-4'} ${isActive ? 'text-white' : 'text-slate-400'}`} />}
                  {!collapsed && <span className="flex-1">{link.label}</span>}
                  {unread > 0 && (
                    <span
                      aria-hidden="true"
                      data-testid="unread-badge"
                      className={`min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center ${
                        collapsed ? 'absolute -top-1 -right-1' : ''
                      }`}
                    >
                      {badgeText}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {collapsed ? (
        <div className="w-full pt-3 pb-4 border-t border-slate-200/80 flex flex-col items-center gap-2.5 px-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            className={`rounded-full ${focusRing}`}
            aria-label={`Expand sidebar. Signed in as ${user.email}, ${ROLE_LABEL[role]}`}
            title={`${name} · ${ROLE_LABEL[role]}`}
          >
            <Avatar url={photo.url} name={name} />
          </button>
          <button
            type="button"
            onClick={signOut}
            className={`p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition ${focusRing}`}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="p-3.5 border-t border-slate-200 bg-slate-50/80 text-xs">
          <div className="p-3 rounded-xl bg-white border border-slate-200/90">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {photo.canChange ? (
                  <button
                    type="button"
                    onClick={() => setPhotoOpen(true)}
                    className={`group relative rounded-full ${focusRing}`}
                    aria-label={photo.url ? 'Change profile photo' : 'Add a profile photo'}
                    title={photo.url ? 'Change profile photo' : 'Add a profile photo'}
                  >
                    <Avatar url={photo.url} name={name} />
                    <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-slate-600 ring-1 ring-slate-300 shadow-sm group-hover:text-slate-900">
                      <Camera className="w-2.5 h-2.5" />
                    </span>
                  </button>
                ) : (
                  <Avatar url={photo.url} name={name} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 truncate leading-tight">{name}</p>
                  <p className="text-[11px] text-slate-500 truncate" title={user.email}>{user.email}</p>
                  <span
                    className={`mt-1.5 inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                      role === ROLE.ADMINISTRATOR ? 'text-amber-800 bg-amber-50/90 border-amber-200' : 'text-blue-800 bg-blue-50/90 border-blue-200'
                    }`}
                  >
                    {ROLE_LABEL[role]}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={signOut}
                className={`p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition shrink-0 ${focusRing}`}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
      <ProfilePhotoDialog open={photoOpen} onClose={() => setPhotoOpen(false)} name={name} />
    </div>
  );
}
