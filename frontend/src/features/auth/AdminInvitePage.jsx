import React, { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useSignUp } from '@clerk/clerk-react';
import { IDENTITY_MODE, useIdentity } from '../../auth/identityContext';
import { ROUTES } from '../../routes/paths';
import { AlertBox } from './AuthLayout';
import AuthLayout from './AuthLayout';
import AuthShell from './AuthShell';
import NotConfigured from './NotConfigured';
import { readClerkErrors } from './clerkErrors';
import { FormField, PasswordField, PrimaryButton } from './ui/FormField';
import { ArrowRight, Lock, User } from './ui/icons';
import { PASSWORD_HINT, validateConfirmPassword, validateNewPassword, validateRequired } from './validation';

const TICKET_PARAM = '__clerk_ticket';

function InviteForm({ ticket }) {
  const { isLoaded, signUp, setActive } = useSignUp();
  const [values, setValues] = useState({ firstName: '', lastName: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const change = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: '' }));
    setFormError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    const next = {
      firstName: validateRequired(values.firstName, 'Enter your first name.'),
      lastName: validateRequired(values.lastName, 'Enter your last name.'),
      password: validateNewPassword(values.password),
      confirmPassword: validateConfirmPassword(values.password, values.confirmPassword),
    };
    setErrors(next);
    if (Object.values(next).some(Boolean) || !isLoaded) return;

    setLoading(true);
    try {
      // The invitation ticket proves control of the invited address, so Clerk marks it verified. No
      // student ID or username is sent: administrators do not have one.
      const attempt = await signUp.create({
        strategy: 'ticket',
        ticket,
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        password: values.password,
      });
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        setDone(true);
        return;
      }
      setFormError(
        `Your invitation was accepted, but the identity service still needs: ${(attempt.missingFields || []).join(', ') || 'more information'}. Ask the administrator who invited you.`,
      );
    } catch (err) {
      const { fields, form } = readClerkErrors(err);
      setErrors((prev) => ({ ...prev, ...fields }));
      setFormError(form || 'This invitation could not be used. It may have expired or been revoked.');
    }
    setLoading(false);
  };

  // The session is active: the administrator page checks the role and opens the portal.
  if (done) return <Navigate to={ROUTES.adminLogin} replace />;

  return (
    <div>
      <header className="mb-7">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Accept your invitation</h2>
        <p className="mt-1.5 text-sm text-slate-500">Choose a password to finish creating your administrator account.</p>
      </header>
      {formError && <AlertBox>{formError}</AlertBox>}
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <FormField label="First name" name="firstName" autoComplete="given-name" icon={User} value={values.firstName} error={errors.firstName} onChange={change} />
          <FormField label="Last name" name="lastName" autoComplete="family-name" value={values.lastName} error={errors.lastName} onChange={change} />
        </div>
        <PasswordField label="Password" name="password" autoComplete="new-password" hint={PASSWORD_HINT} icon={Lock} value={values.password} error={errors.password} onChange={change} />
        <PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" icon={Lock} value={values.confirmPassword} error={errors.confirmPassword} onChange={change} />
        <div id="clerk-captcha" />
        <PrimaryButton loading={loading || !isLoaded}>
          Create account
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </PrimaryButton>
      </form>
    </div>
  );
}

/** /admin/accept-invite: where the invitation e-mail leads. Not linked from anywhere in the app. */
export default function AdminInvitePage() {
  const identity = useIdentity();
  const [searchParams] = useSearchParams();
  const ticket = searchParams.get(TICKET_PARAM);

  if (identity.mode !== IDENTITY_MODE.CLERK) {
    return (
      <AuthShell>
        <NotConfigured />
      </AuthShell>
    );
  }
  if (identity.isLoaded && identity.isSignedIn) return <Navigate to={ROUTES.adminLogin} replace />;

  return (
    <AuthLayout title="Accept invitation" showModeTabs={false} footerNote="Authorized staff only.">
      {ticket ? (
        <InviteForm ticket={ticket} />
      ) : (
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Invitation link incomplete</h2>
          <p className="mt-2 text-sm text-slate-600">Open the link from your invitation e-mail again. If you already have an account, sign in instead.</p>
          <Link to={ROUTES.adminLogin} className="mt-5 inline-block text-sm font-semibold text-blue-700 hover:text-blue-800">
            Administrator sign in
          </Link>
        </div>
      )}
    </AuthLayout>
  );
}
