import React, { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteMyAccount, updateMe } from '../../api/services/usersService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROLE_LABEL } from '../../constants/enums';
import Field from '../../components/ui/Field';
import FormError from '../../components/ui/FormError';
import { fieldErrorsFrom } from '../../components/ui/formErrors';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { dangerButton, fieldClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import { Mail, User } from './icons';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const NAME_MAX = 255;

export default function ProfileCard() {
  const { user, signOut, isStudent } = useCurrentUser();
  const [editing, setEditing] = useState(false);
  const memberSince = user.created_at ? dateFormat.format(new Date(user.created_at)) : null;
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ');

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6" aria-labelledby="profile-heading">
      <div className="pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
        <div>
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Account</span>
          <h2 id="profile-heading" className="mt-1 text-lg font-bold text-slate-900">
            Your profile
          </h2>
        </div>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="text-xs font-semibold text-blue-600 hover:text-blue-700">
            Edit name
          </button>
        )}
      </div>
      {editing ? (
        <NameForm user={user} onDone={() => setEditing(false)} />
      ) : (
        <dl className="mt-4 space-y-4">
          <div className="flex items-start gap-3">
            <User className="w-4 h-4 mt-0.5 text-slate-400 shrink-0" />
            <div className="min-w-0">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Name</dt>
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
          {memberSince && (
            <div className="pl-7">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Member since</dt>
              <dd className="mt-0.5 text-sm font-medium text-slate-900">{memberSince}</dd>
            </div>
          )}
        </dl>
      )}
      {isStudent && !editing && <DeleteAccount signOut={signOut} />}
    </section>
  );
}

function DeleteAccount({ signOut }) {
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: deleteMyAccount,
    onSuccess: () => signOut(),
  });

  return (
    <div className="mt-6 border-t border-slate-100 pt-4">
      <h3 className="text-sm font-semibold text-slate-900">Delete account</h3>
      <p className="mt-1 text-xs text-slate-600">
        Removes your name, email and student ID from this system and withdraws your pending claims and reports. This cannot be undone.
      </p>
      <button type="button" className={`${dangerButton} mt-3`} onClick={() => setOpen(true)}>
        Delete my account
      </button>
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
    </div>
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
    <form onSubmit={submit} noValidate className="mt-4 space-y-4">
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
