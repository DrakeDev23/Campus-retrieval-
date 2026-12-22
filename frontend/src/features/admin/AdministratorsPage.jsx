import React, { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addAdministrator, changeAdministrator, listAdministrators, revokeAdministratorInvitation } from '../../api/services/adminService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Field from '../../components/ui/Field';
import FormError from '../../components/ui/FormError';
import { fieldErrorsFrom } from '../../components/ui/formErrors';
import Notice from '../../components/ui/Notice';
import StatusBadge from '../../components/ui/StatusBadge';
import { cardPadded, dangerButton, fieldClass, primaryButton, secondaryButton } from '../../components/ui/styles';
import { personName } from '../home/displayName';
import { formatTimestamp } from '../items/format';

const ACTION_TEXT = {
  deactivate: {
    title: 'Deactivate administrator?',
    confirm: 'Deactivate',
    tone: 'danger',
    body: (who) => `${who} will be signed out of the administrator tools and cannot sign in until reactivated.`,
    done: (who) => `${who} was deactivated.`,
  },
  reactivate: {
    title: 'Reactivate administrator?',
    confirm: 'Reactivate',
    tone: 'primary',
    body: (who) => `${who} will be able to sign in as an administrator again.`,
    done: (who) => `${who} was reactivated.`,
  },
  demote: {
    title: 'Remove administrator access?',
    confirm: 'Demote to student',
    tone: 'danger',
    body: (who) => `${who} becomes a student and loses access to every administrator tool. They keep their account.`,
    done: (who) => `${who} is now a student.`,
  },
};

const EMPTY_FORM = { firstName: '', lastName: '', email: '' };

function AddAdministratorForm({ onDone }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [values, setValues] = useState(EMPTY_FORM);
  const [clientErrors, setClientErrors] = useState({});

  const mutation = useMutation({
    mutationFn: (variables) => addAdministrator(variables),
    onSuccess: (result) => {
      setValues(EMPTY_FORM);
      onDone(result);
      invalidateKeys(queryClient, queryKeys.admin.administrators, queryKeys.users.all);
    },
  });

  const change = (event) => {
    const { name, value } = event.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    setClientErrors((prev) => ({ ...prev, [name]: '' }));
    mutation.reset();
  };

  const submit = (event) => {
    event.preventDefault();
    const errors = {
      firstName: values.firstName.trim() ? '' : 'Enter a first name.',
      lastName: values.lastName.trim() ? '' : 'Enter a last name.',
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()) ? '' : 'Enter a valid email address.',
    };
    setClientErrors(errors);
    if (Object.values(errors).some(Boolean)) return;
    mutation.mutate({ firstName: values.firstName.trim(), lastName: values.lastName.trim(), email: values.email.trim() });
  };

  const serverFields = fieldErrorsFrom(mutation.error);
  const error = (name, serverName) => clientErrors[name] || serverFields[serverName];

  return (
    <form onSubmit={submit} noValidate aria-labelledby={`${id}-title`} className={`${cardPadded} space-y-4`}>
      <div>
        <h2 id={`${id}-title`} className="text-lg font-bold text-slate-900">
          Add administrator
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          New people get an invitation e-mail. An existing account with this address is promoted at once. Administrators do not need a student ID.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-first`} label="First name" error={error('firstName', 'first_name')}>
          <input id={`${id}-first`} name="firstName" value={values.firstName} onChange={change} maxLength={100} autoComplete="off" className={fieldClass} aria-invalid={Boolean(error('firstName', 'first_name'))} />
        </Field>
        <Field id={`${id}-last`} label="Last name" error={error('lastName', 'last_name')}>
          <input id={`${id}-last`} name="lastName" value={values.lastName} onChange={change} maxLength={100} autoComplete="off" className={fieldClass} aria-invalid={Boolean(error('lastName', 'last_name'))} />
        </Field>
      </div>
      <Field id={`${id}-email`} label="Email address" error={error('email', 'email')}>
        <input id={`${id}-email`} name="email" type="email" value={values.email} onChange={change} autoComplete="off" spellCheck={false} className={fieldClass} aria-invalid={Boolean(error('email', 'email'))} />
      </Field>
      {mutation.error && Object.keys(serverFields).length === 0 && <FormError error={mutation.error} />}
      <button type="submit" className={primaryButton} disabled={mutation.isPending}>
        {mutation.isPending ? 'Adding...' : 'Add administrator'}
      </button>
    </form>
  );
}

function resultMessage(result) {
  if (result.outcome === 'promoted') {
    return `${result.administrator.email} already had an account and is now an administrator.`;
  }
  const email = result.invitation.email;
  return result.email_sent
    ? `An invitation was sent to ${email}. They become an administrator when they accept it.`
    : `${email} already has an account with the identity service, so no e-mail was sent. They become an administrator when they sign in at the administrator page.`;
}

export default function AdministratorsPage() {
  const { user: me } = useCurrentUser();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState(null);
  const [target, setTarget] = useState(null); // { kind: 'admin', admin, action } | { kind: 'invitation', invitation }

  const query = useQuery({ queryKey: queryKeys.admin.administrators, queryFn: ({ signal }) => listAdministrators({ signal }) });

  const mutation = useMutation({
    mutationFn: (t) => (t.kind === 'invitation' ? revokeAdministratorInvitation(t.invitation.id) : changeAdministrator(t.admin.id, t.action)),
    onSuccess: (_result, t) => {
      setTarget(null);
      setNotice(
        t.kind === 'invitation'
          ? `The invitation for ${t.invitation.email} was revoked.`
          : ACTION_TEXT[t.action].done(personName(t.admin)),
      );
      invalidateKeys(queryClient, queryKeys.admin.administrators, queryKeys.users.all, queryKeys.currentUser);
    },
  });

  const closeDialog = () => {
    setTarget(null);
    mutation.reset();
  };

  const dialog = target?.kind === 'invitation'
    ? {
        title: 'Revoke invitation?',
        confirm: 'Revoke',
        tone: 'danger',
        body: `${target.invitation.email} will no longer become an administrator when they sign in.`,
      }
    : target
      ? {
          title: ACTION_TEXT[target.action].title,
          confirm: ACTION_TEXT[target.action].confirm,
          tone: ACTION_TEXT[target.action].tone,
          body: ACTION_TEXT[target.action].body(personName(target.admin)),
        }
      : null;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Administrators</h1>
        <p className="mt-1 text-sm text-slate-600">
          The system always keeps at least one active administrator. To hand over, add your successor first, then deactivate or demote the
          former administrator.
        </p>
      </header>

      {notice && (
        <Notice tone="success" onDismiss={() => setNotice(null)}>
          {notice}
        </Notice>
      )}

      <AddAdministratorForm onDone={(result) => setNotice(resultMessage(result))} />

      {query.isPending ? (
        <LoadingState label="Loading administrators..." variant="rows" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <>
          <section aria-label="Administrator accounts">
            <div className="overflow-x-auto bg-white rounded-2xl border border-slate-200">
              <table className="stacked-table min-w-full text-sm">
                <caption className="sr-only">Administrators</caption>
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3">Administrator</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Added</th>
                    <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {query.data.administrators.map((admin) => {
                    const label = personName(admin);
                    return (
                      <tr key={admin.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {label}
                            {admin.id === me?.id && <span className="ml-2 text-xs font-normal text-slate-500">(you)</span>}
                          </p>
                          <p className="text-xs text-slate-500 break-all">{admin.email}</p>
                        </td>
                        <td data-label="Status" className="px-4 py-3">
                          <StatusBadge tone={admin.is_active ? 'green' : 'red'}>{admin.is_active ? 'Active' : 'Deactivated'}</StatusBadge>
                        </td>
                        <td data-label="Added" className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatTimestamp(admin.created_at)}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap justify-end gap-2">
                            {admin.is_active ? (
                              <button type="button" className={dangerButton} aria-label={`Deactivate ${label}`} onClick={() => setTarget({ kind: 'admin', admin, action: 'deactivate' })}>
                                Deactivate
                              </button>
                            ) : (
                              <button type="button" className={secondaryButton} aria-label={`Reactivate ${label}`} onClick={() => setTarget({ kind: 'admin', admin, action: 'reactivate' })}>
                                Reactivate
                              </button>
                            )}
                            <button type="button" className={dangerButton} aria-label={`Demote ${label}`} onClick={() => setTarget({ kind: 'admin', admin, action: 'demote' })}>
                              Demote
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {query.data.invitations.length > 0 && (
            <section aria-label="Pending invitations" className="space-y-2">
              <h2 className="text-lg font-bold text-slate-900">Pending invitations</h2>
              <ul className="divide-y divide-slate-100 bg-white rounded-2xl border border-slate-200">
                {query.data.invitations.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="font-medium text-slate-900">{personName(invitation)}</p>
                      <p className="text-xs text-slate-500 break-all">
                        {invitation.email} · expires {formatTimestamp(invitation.expires_at)}
                      </p>
                    </div>
                    <button type="button" className={dangerButton} aria-label={`Revoke invitation for ${invitation.email}`} onClick={() => setTarget({ kind: 'invitation', invitation })}>
                      Revoke
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(dialog)}
        title={dialog?.title}
        confirmLabel={dialog?.confirm}
        tone={dialog?.tone}
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate(target)}
        onCancel={closeDialog}
      >
        <p>{dialog?.body}</p>
        <FormError error={mutation.error} />
      </ConfirmDialog>
    </div>
  );
}
