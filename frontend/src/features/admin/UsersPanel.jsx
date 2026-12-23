import React, { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listUsers, setUserActive } from '../../api/services/usersService';
import { queryKeys } from '../../api/queryKeys';
import { invalidateKeys } from '../../api/invalidate';
import { useCurrentUser } from '../../auth/CurrentUserProvider';
import { ROLE, ROLE_LABEL } from '../../constants/enums';
import EmptyState from '../../components/feedback/EmptyState';
import ErrorState from '../../components/feedback/ErrorState';
import LoadingState from '../../components/feedback/LoadingState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import FormError from '../../components/ui/FormError';
import Notice from '../../components/ui/Notice';
import StatusBadge from '../../components/ui/StatusBadge';
import { dangerButton, fieldClass, labelClass, linkClass, secondaryButton } from '../../components/ui/styles';
import { personName } from '../home/displayName';
import StudentIdBadge from './StudentIdBadge';
import StudentIdDialog from './StudentIdDialog';
import Pagination from '../items/Pagination';
import { formatTimestamp } from '../items/format';

const PAGE_SIZE = 20;

export default function UsersPanel() {
  const { user: me } = useCurrentUser();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState(null);
  const [done, setDone] = useState(null);
  const [idTarget, setIdTarget] = useState(null);
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const params = { q, page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: queryKeys.users.list(params),
    queryFn: ({ signal }) => listUsers(params, { signal }),
    placeholderData: keepPreviousData,
  });

  const mutation = useMutation({
    mutationFn: ({ user, active }) => setUserActive(user.id, active),
    onSuccess: (updated) => {
      setTarget(null);
      setDone(`${updated.email} was ${updated.is_active ? 'reactivated' : 'deactivated'}.`);
      invalidateKeys(queryClient, queryKeys.users.all, queryKeys.claims.all, queryKeys.items.all, queryKeys.reports.all);
    },
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Deactivating an account blocks sign-in and withdraws its pending claims and reports. It can be reversed. Only an administrator can
        change an account.
      </p>
      <form
        role="search"
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQ(typed.trim());
        }}
      >
        <div className="sm:w-80">
          <label htmlFor="user-search" className={labelClass}>
            Find a user
          </label>
          <input id="user-search" type="search" maxLength={200} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, email or student ID" className={fieldClass} />
        </div>
        <button type="submit" className={secondaryButton}>
          Search
        </button>
      </form>
      {done && (
        <Notice tone="success" onDismiss={() => setDone(null)}>
          {done}
        </Notice>
      )}
      {query.isPending ? (
        <LoadingState label="Loading users..." variant="rows" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : query.data.items.length === 0 ? (
        <EmptyState
          title={q ? 'No matching users' : 'No users yet'}
          message={q ? 'Try a different name, email or student ID.' : 'Accounts appear here after people sign in for the first time.'}
        />
      ) : (
        <>
          <div className="overflow-x-auto bg-white rounded-2xl border border-slate-200">
            <table className="stacked-table min-w-full text-sm">
              <caption className="sr-only">User accounts</caption>
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    User
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Student ID
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Role
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Joined
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data.items.map((u) => {
                  const label = personName(u) || u.email;
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{label}</p>
                        <p className="text-xs text-slate-500 break-all">{u.email}</p>
                      </td>
                      <td data-label="Student ID" className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-slate-900">{u.student_id || 'None'}</span>
                          <StudentIdBadge person={u} />
                          {u.id !== me.id && (
                            <button type="button" className={`${linkClass} min-h-[44px]`} aria-label={`Check or change the student ID of ${label}`} onClick={() => setIdTarget({ user: u, name: label })}>
                              Check / change
                            </button>
                          )}
                        </div>
                      </td>
                      <td data-label="Role" className="px-4 py-3 text-slate-700">{ROLE_LABEL[u.role] || u.role}</td>
                      <td data-label="Status" className="px-4 py-3">
                        <StatusBadge tone={u.is_active ? 'green' : 'red'}>{u.is_active ? 'Active' : 'Deactivated'}</StatusBadge>
                      </td>
                      <td data-label="Joined" className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatTimestamp(u.created_at)}</td>
                      <td className="px-4 py-3 text-right">
                        {u.id === me.id ? (
                          <span className="text-xs text-slate-500">You</span>
                        ) : (
                          <button
                            type="button"
                            className={u.is_active ? dangerButton : secondaryButton}
                            aria-label={`${u.is_active ? 'Deactivate' : 'Reactivate'} ${label}`}
                            onClick={() => setTarget({ user: u, active: !u.is_active })}
                          >
                            {u.is_active ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(query.data.total / PAGE_SIZE))}
            onPageChange={setPage}
            disabled={query.isPlaceholderData}
          />
        </>
      )}
      {idTarget && (
        <StudentIdDialog
          {...idTarget}
          onCancel={() => setIdTarget(null)}
          onDone={(text) => {
            setIdTarget(null);
            setDone(text);
            invalidateKeys(queryClient, queryKeys.users.all, queryKeys.claims.all, queryKeys.items.all, queryKeys.reports.all);
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(target)}
        title={target?.active ? 'Reactivate account?' : 'Deactivate account?'}
        confirmLabel={target?.active ? 'Reactivate' : 'Deactivate'}
        tone={target?.active ? 'primary' : 'danger'}
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate(target)}
        onCancel={() => {
          setTarget(null);
          mutation.reset();
        }}
      >
        <p>
          {target?.active
            ? `${target?.user.email} will be able to sign in again.`
            : `${target?.user.email} will be signed out of every action, and their pending claims and reports will be withdrawn.`}
        </p>
        {target?.user.role === ROLE.ADMINISTRATOR && !target.active && (
          <p className="font-semibold text-rose-800">This is an administrator account.</p>
        )}
        <FormError error={mutation.error} />
      </ConfirmDialog>
    </div>
  );
}
