import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { IDENTITY_MODE, useIdentity } from '../../auth/identityContext';
import { SESSION_STATUS, useCurrentUser } from '../../auth/CurrentUserProvider';
import { homePathForRole } from '../../auth/guards';
import LoadingState from '../../components/feedback/LoadingState';
import { ROUTES } from '../../routes/paths';
import AdminSignInForm from './AdminSignInForm';
import AuthLayout from './AuthLayout';
import AuthShell from './AuthShell';
import NotConfigured from './NotConfigured';
import { clearSignInLock } from './useSignInLock';

export const NO_ADMIN_ACCESS = 'This account does not have administrator access.';
const CHECK_FAILED = 'We could not verify your account. Try again in a moment.';

/**
 * /admin/login. The page is public and easy to find by URL: the hidden logo gesture is a
 * convenience. What keeps non-administrators out is the role the backend returns for the signed-in
 * user (`GET /auth/me`, from `users.role`) and `require_admin` on every admin API route.
 *
 * Flow after Clerk accepts the credentials: wait for the current user, then
 *   administrator -> admin home; anyone else -> sign out at once and show a generic error.
 */
export default function AdminLoginPage() {
  const identity = useIdentity();
  const { status, isAdmin, role, error, signOut } = useCurrentUser();
  const [submitted, setSubmitted] = useState(false); // this page just signed the user in
  const [denied, setDenied] = useState(''); // message kept after the sign-out has finished
  const signingOut = useRef(false);

  // The role check for a sign-in made on this page: settled and not an administrator.
  const checked = submitted && !isAdmin && (status === SESSION_STATUS.READY || status === SESSION_STATUS.ERROR);
  const rejected = status === SESSION_STATUS.READY || error?.status === 403 || error?.status === 401;
  const liveDenial = checked ? (rejected ? NO_ADMIN_ACCESS : CHECK_FAILED) : '';
  const denial = denied || liveDenial;

  useEffect(() => {
    if (!liveDenial || signingOut.current) return;
    signingOut.current = true;
    // Stay on this page: the default sign-out would send the user to the landing page.
    Promise.resolve(signOut({ redirectUrl: ROUTES.adminLogin })).finally(() => {
      signingOut.current = false;
      setDenied(liveDenial);
      setSubmitted(false);
    });
  }, [liveDenial, signOut]);

  // Only a real administrator resets the count, so signing in to a student account between guesses does not.
  useEffect(() => {
    if (isAdmin) clearSignInLock();
  }, [isAdmin]);

  if (identity.mode !== IDENTITY_MODE.CLERK) {
    return (
      <AuthShell>
        <NotConfigured />
      </AuthShell>
    );
  }

  // Administrators, whether they just signed in or arrived with a session, go straight to the portal.
  if (status === SESSION_STATUS.READY && isAdmin) return <Navigate to={ROUTES.adminHome} replace />;

  const layout = (children) => (
    <AuthLayout title="Administrator sign in" showModeTabs={false} footerNote="Authorized staff only.">
      {children}
    </AuthLayout>
  );

  // Someone who is already signed in as a student opened the page: no form, no sign-out.
  if (!denial && !submitted && status === SESSION_STATUS.READY && !isAdmin) {
    return layout(
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Administrator sign in</h2>
        <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          {NO_ADMIN_ACCESS}
        </div>
        <Link to={homePathForRole(role)} className="mt-5 inline-block text-sm font-semibold text-blue-700 hover:text-blue-800">
          Go to your dashboard
        </Link>
      </div>,
    );
  }

  // Signed in, but the backend refused the account. 401 and 403 mean "not an administrator" (deactivated,
  // or no invitation and no student ID). Anything else is a server problem and shows its own message.
  if (!denial && !submitted && status === SESSION_STATUS.ERROR && identity.isSignedIn) {
    const notAdmin = error?.status === 401 || error?.status === 403;
    return layout(
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Administrator sign in</h2>
        <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          {notAdmin ? NO_ADMIN_ACCESS : error?.message || CHECK_FAILED}
        </div>
        <button
          type="button"
          onClick={() => signOut({ redirectUrl: ROUTES.adminLogin })}
          className="mt-5 text-sm font-semibold text-blue-700 hover:text-blue-800"
        >
          Sign out
        </button>
      </div>,
    );
  }

  if (!denial && submitted && identity.isSignedIn) {
    return layout(<LoadingState label="Checking your access..." />);
  }

  if (status === SESSION_STATUS.LOADING && identity.isSignedIn && !submitted && !denial) {
    return layout(<LoadingState label="Checking your session..." />);
  }

  return layout(
    <AdminSignInForm
      denied={denial}
      onSubmitting={() => setDenied('')}
      onSubmitted={() => setSubmitted(true)}
    />,
  );
}
