import React, { useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ROLE } from '../constants/enums';
import { ROUTES } from '../routes/paths';
import { SESSION_STATUS, useCurrentUser } from './CurrentUserProvider';
import PageLoader from '../components/feedback/PageLoader';
import ErrorState from '../components/feedback/ErrorState';
import ForbiddenPage from '../features/errors/ForbiddenPage';
import { safeReturnPath } from '../features/auth/returnPath';

export function homePathForRole(role) {
  return role === ROLE.ADMINISTRATOR ? ROUTES.adminHome : ROUTES.studentHome;
}

function SessionProblem({ error, retry, signOut }) {
  const status = error?.status;
  const signOutButton = (
    <button
      type="button"
      onClick={signOut}
      className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
    >
      Sign out
    </button>
  );
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-lg">
        <ErrorState
          error={error}
          onRetry={retry}
          title={status === 403 ? 'Account unavailable' : undefined}
          message={
            status === 403
              ? 'Your account is deactivated or not permitted to use this system. Contact the campus lost-and-found office.'
              : undefined
          }
          action={status === 401 || status === 403 ? signOutButton : null}
        />
      </div>
    </div>
  );
}

function ExpiredSessionRedirect({ from, signOut }) {
  const [done, setDone] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const redirectUrl = from ? `${ROUTES.signIn}?from=${encodeURIComponent(from)}` : ROUTES.signIn;
    Promise.resolve(signOut({ redirectUrl }))
      .catch(() => {})
      .finally(() => setDone(true));
  }, [from, signOut]);

  if (done) return <Navigate to={ROUTES.signIn} replace state={{ from }} />;
  return <PageLoader label="Redirecting to sign in..." />;
}

export function RequireAuth() {
  const { status, error, retry, signOut, user } = useCurrentUser();
  const location = useLocation();
  const from = location.pathname + location.search;

  if (status === SESSION_STATUS.LOADING) return <PageLoader label="Checking your session..." />;
  if (status === SESSION_STATUS.SIGNED_OUT) {
    return <Navigate to={ROUTES.signIn} replace state={{ from }} />;
  }
  if (status === SESSION_STATUS.ERROR && error?.status === 401) {
    return <ExpiredSessionRedirect from={from} signOut={signOut} />;
  }
  if (status === SESSION_STATUS.ERROR) return <SessionProblem error={error} retry={retry} signOut={signOut} />;
  if (!user.is_active) {
    return <SessionProblem error={{ status: 403 }} signOut={signOut} />;
  }
  return <Outlet />;
}

export function RequireRole({ roles }) {
  const { role } = useCurrentUser();
  if (!roles.includes(role)) return <ForbiddenPage />;
  return <Outlet />;
}

export function RoleHomeRedirect() {
  const { role } = useCurrentUser();
  const location = useLocation();
  const from = safeReturnPath(location.state?.from);
  return <Navigate to={from || homePathForRole(role)} replace />;
}
