import React, { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteMyAccount, updateMe } from '../../api/services/usersService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { useProfilePhoto } from '../../auth/identityContext';
import ProfilePhotoDialog from '../../components/app/ProfilePhotoDialog';
import { Camera } from '../../components/app/icons';
import Avatar from '../../components/ui/Avatar';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Field from '../../components/ui/Field';
import FormError from '../../components/ui/FormError';
import { fieldErrorsFrom } from '../../components/ui/formErrors';
import { dangerButton, fieldClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import { ROLE_LABEL } from '../../constants/enums';
import { Mail, User } from '../home/icons';
import ChangePasswordSection from './ChangePasswordSection';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const NAME_MAX = 255;

export default function SettingsPage() {
  const { user, signOut, isStudent } = useCurrentUser();
  const [editing, setEditing] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const photo = useProfilePhoto();
  const memberSince = user.created_at ? dateFormat.format(new Date(user.created_at)) : null;
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ');
  const avatarName = name || user.email;

  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-600">Manage your profile details, account information, and preferences.</p>
      </header>

      <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6" aria-labelledby="profile-heading">
        <div className="pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Public &amp; Campus Identity</span>
            <h2 id="profile-heading" className="mt-1 text-lg font-bold text-slate-900">
              Profile
            </h2>
          </div>
          {!editing && (
            <button type="button" onClick={() => setEditing(true)} className="touch-target shrink-0 whitespace-nowrap px-2 text-xs font-semibold text-blue-600 hover:text-blue-700">
              Edit name
            </button>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-4">
          {photo.canChange ? (
            <button
              type="button"
              onClick={() => setPhotoOpen(true)}
              className="group relative inline-flex shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              aria-label={photo.url ? 'Change profile photo' : 'Add a profile photo'}
              title={photo.url ? 'Change profile photo' : 'Add a profile photo'}
            >
              <Avatar url={photo.url} name={avatarName} size="lg" />
              <span
                aria-hidden="true"
                className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full bg-white text-slate-600 ring-1 ring-slate-300 shadow-sm group-hover:text-slate-900"
              >
                <Camera className="w-3.5 h-3.5" />
              </span>
            </button>
          ) : (
            <Avatar url={photo.url} name={avatarName} size="lg" />
          )}

          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-sm font-semibold text-slate-900 truncate">{name || 'Not set'}</p>
            <p className="text-xs text-slate-500">JPEG, PNG, or WebP up to 5 MB.</p>
            {photo.canChange && (
              <button type="button" onClick={() => setPhotoOpen(true)} className={secondaryButton}>
                {photo.url ? 'Change photo' : 'Add a photo'}
              </button>
            )}
          </div>
        </div>

        <ProfilePhotoDialog open={photoOpen} onClose={() => setPhotoOpen(false)} name={avatarName} />

        {editing ? (
          <NameForm user={user} onDone={() => setEditing(false)} />
        ) : (
          <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 pt-5">
            <div className="flex items-start gap-3">
              <User className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
              <div className="min-w-0">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Full name</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900 break-words">{name || 'Not set'}</dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
              <div className="min-w-0">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Email</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900 break-all">{user.email}</dd>
              </div>
            </div>

            <div className="pl-7">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Role</dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900">{ROLE_LABEL[user.role] || user.role}</dd>
            </div>

            {isStudent && user.student_id && (
              <div className="pl-7">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Student ID</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900">{user.student_id}</dd>
              </div>
            )}

            {memberSince && (
              <div className="pl-7">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Member since</dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900">{memberSince}</dd>
              </div>
            )}
          </dl>
        )}
      </section>

      <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6" aria-labelledby="account-heading">
        <div className="pb-4 border-b border-slate-100">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Authentication</span>
          <h2 id="account-heading" className="mt-1 text-lg font-bold text-slate-900">
            Account
          </h2>
        </div>

        <dl className="mt-4 space-y-4">
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Sign-in email</dt>
            <dd className="mt-0.5 text-sm font-medium text-slate-900 break-all">{user.email}</dd>
            <p className="mt-1 text-xs text-slate-500">
              Email addresses are tied to your campus sign-in and cannot be changed here.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Sign-in method</dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900">Email &amp; password</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Account status</dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900">{user.is_active === false ? 'Inactive' : 'Active'}</dd>
            </div>
          </div>
        </dl>
      </section>

      <ChangePasswordSection />

      {isStudent && <DangerZone signOut={signOut} />}
    </div>
  );
}

function DangerZone({ signOut }) {
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: deleteMyAccount,
    onSuccess: () => signOut(),
  });

  return (
    <section className="bg-white rounded-2xl border border-rose-200 p-5 sm:p-6" aria-labelledby="danger-zone-heading">
      <div className="pb-4 border-b border-rose-100">
        <span className="text-xs font-bold text-rose-500 uppercase tracking-wider">Irreversible</span>
        <h2 id="danger-zone-heading" className="mt-1 text-lg font-bold text-slate-900">
          Danger zone
        </h2>
      </div>

      <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Delete account</h3>
          <p className="mt-1 text-xs text-slate-600 max-w-xl">
            Removes your name, email and student ID from this system and withdraws your pending claims and reports. This cannot be undone.
          </p>
        </div>
        <button type="button" className={`${dangerButton} shrink-0`} onClick={() => setOpen(true)}>
          Delete my account
        </button>
      </div>

      <ConfirmDialog
        open={open}
        title="Delete your account?"
        confirmLabel="Delete account"
        tone="danger"
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={() => {
          setOpen(false);
          mutation.reset();
        }}
      >
        <p>Your personal details are erased and you will be signed out. Items you reported stay in the catalog without your name.</p>
        <FormError error={mutation.error} />
      </ConfirmDialog>
    </section>
  );
}

function NameForm({ user, onDone }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [firstName, setFirstName] = useState(user.first_name || '');
  const [lastName, setLastName] = useState(user.last_name || '');
  const [errors, setErrors] = useState({});

  const mutation = useMutation({
    mutationFn: (changes) => updateMe(changes),
    onSuccess: async () => {
      await invalidateKeys(queryClient, queryKeys.currentUser, queryKeys.users.me);
      onDone();
    },
    onError: (error) => setErrors(fieldErrorsFrom(error)),
  });

  const submit = (event) => {
    event.preventDefault();
    const first = firstName.trim();
    const last = lastName.trim();
    const found = {};
    if (!first && user.first_name) found.first_name = 'Enter a first name.';
    if (!last && user.last_name) found.last_name = 'Enter a last name.';
    setErrors(found);
    if (Object.keys(found).length) return;
    const changes = {};
    if (first && first !== (user.first_name || '')) changes.firstName = first;
    if (last && last !== (user.last_name || '')) changes.lastName = last;
    if (Object.keys(changes).length === 0) onDone();
    else mutation.mutate(changes);
  };

  return (
    <form onSubmit={submit} noValidate className="mt-5 border-t border-slate-100 pt-5 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field id={`${id}-first`} label="First name" error={errors?.first_name}>
          <input
            id={`${id}-first`}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            maxLength={NAME_MAX}
            autoComplete="given-name"
            aria-invalid={Boolean(errors?.first_name)}
            aria-describedby={`${id}-first-hint`}
            disabled={mutation.isPending}
            className={fieldClass}
          />
        </Field>
        <Field id={`${id}-last`} label="Last name" error={errors?.last_name}>
          <input
            id={`${id}-last`}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            maxLength={NAME_MAX}
            autoComplete="family-name"
            aria-invalid={Boolean(errors?.last_name)}
            aria-describedby={`${id}-last-hint`}
            disabled={mutation.isPending}
            className={fieldClass}
          />
        </Field>
      </div>
      {mutation.error && mutation.error.status !== 422 && <FormError error={mutation.error} />}
      <div className="flex gap-2">
        <button type="submit" className={primaryButton} disabled={mutation.isPending}>
          {mutation.isPending ? 'Saving...' : 'Save'}
        </button>
        <button type="button" className={secondaryButton} onClick={onDone} disabled={mutation.isPending}>
          Cancel
        </button>
      </div>
    </form>
  );
}
