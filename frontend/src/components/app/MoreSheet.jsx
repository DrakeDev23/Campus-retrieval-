import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink } from 'react-router-dom';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { useProfilePhoto } from '../../auth/identityContext';
import { ROLE, ROLE_LABEL } from '../../constants/enums';
import { displayName } from '../../features/home/displayName';
import { useModal } from '../../hooks/useModal';
import { NAVIGATION } from '../../routes/navigation';
import Avatar from '../ui/Avatar';
import { ACCENT } from './accent';
import { Camera, LogOut, X } from './icons';
import ProfilePhotoDialog from './ProfilePhotoDialog';
import SignOutConfirmDialog from './SignOutConfirmDialog';

const ring = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
const row = `flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors ${ring}`;

/** Everything of the sidebar that does not fit in the bottom navigation: the other pages, the account and sign-out. */
export default function MoreSheet({ onClose }) {
  const { user, role, signOut } = useCurrentUser();
  const photo = useProfilePhoto();
  const name = displayName(user);
  const accent = ACCENT[role] || ACCENT[ROLE.STUDENT];
  const sheetRef = useRef(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  useModal(sheetRef, { open: true, onEscape: onClose });

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-[60] flex items-end lg:hidden">
          <div aria-hidden="true" className="absolute inset-0 animate-fade-in bg-slate-900/50 motion-reduce:animate-none" onClick={onClose} />
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="More"
            className="relative max-h-[85%] w-full animate-sheet-in overflow-y-auto rounded-t-2xl bg-white px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl motion-reduce:animate-none"
          >
            <div className="mx-auto max-w-xl">
              <div className="flex items-center gap-3">
                <Avatar url={photo.url} name={name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">{name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {user.email} · {ROLE_LABEL[role]}
                  </p>
                </div>
                <button type="button" onClick={onClose} aria-label="Close" className={`flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 ${ring}`}>
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ul className="mt-3 space-y-1 border-t border-slate-200 pt-3">
                {(NAVIGATION[role] || [])
                  .filter((link) => !link.short)
                  .map((link) => (
                    <li key={link.to}>
                      <NavLink
                        to={link.to}
                        end={link.end}
                        onClick={onClose}
                        className={({ isActive }) => `${row} ${isActive ? `${accent.tint} ${accent.active}` : 'text-slate-700 active:bg-slate-100'}`}
                      >
                        <link.icon className="h-5 w-5 shrink-0" />
                        {link.label}
                      </NavLink>
                    </li>
                  ))}
                {photo.canChange && (
                  <li>
                    <button type="button" onClick={() => setPhotoOpen(true)} className={`${row} text-slate-700 active:bg-slate-100`}>
                      <Camera className="h-5 w-5 shrink-0" />
                      {photo.url ? 'Change profile photo' : 'Add a profile photo'}
                    </button>
                  </li>
                )}
                <li>
                  <button type="button" onClick={() => setSignOutOpen(true)} className={`${row} text-rose-700 active:bg-rose-50`}>
                    <LogOut className="h-5 w-5 shrink-0" />
                    Sign out
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>,
        document.body,
      )}
      <ProfilePhotoDialog open={photoOpen} onClose={() => setPhotoOpen(false)} name={name} />
      <SignOutConfirmDialog open={signOutOpen} onConfirm={signOut} onCancel={() => setSignOutOpen(false)} />
    </>
  );
}
