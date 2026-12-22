import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useAccountSecurity } from '../../auth/identityContext';
import FormError from '../../components/ui/FormError';
import { primaryButton } from '../../components/ui/styles';
import { readClerkErrors } from '../auth/clerkErrors';
import { PasswordField } from '../auth/ui/FormField';
import { Lock } from '../auth/ui/icons';
import { PASSWORD_HINT, validateConfirmPassword, validateNewPassword, validatePassword } from '../auth/validation';

const EMPTY = { currentPassword: '', newPassword: '', confirmPassword: '' };

function validate(values) {
  const errors = {
    currentPassword: validatePassword(values.currentPassword) ? 'Enter your current password.' : '',
    newPassword: validateNewPassword(values.newPassword),
    confirmPassword: validateConfirmPassword(values.newPassword, values.confirmPassword),
  };
  if (!errors.newPassword && values.newPassword === values.currentPassword) errors.newPassword = 'Choose a password different from your current one.';
  return errors;
}

/** Change the signed-in person's password (Clerk). Same rules as registration: 15+ characters, no breached passwords. */
export default function ChangePasswordSection() {
  const security = useAccountSecurity();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [done, setDone] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      security.changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword, signOutOfOtherSessions: signOutOthers }),
    onSuccess: () => {
      setValues(EMPTY);
      setErrors({});
      setDone(true);
    },
    onError: (err) => {
      const { fields } = readClerkErrors(err);
      setErrors(fields);
    },
  });

  const update = (event) => {
    const { name, value } = event.target;
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: '', ...(name === 'newPassword' ? { confirmPassword: '' } : {}) }));
    setDone(false);
  };

  const submit = (event) => {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    mutation.mutate();
  };

  const formMessage = mutation.isError ? readClerkErrors(mutation.error).form : '';

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6" aria-labelledby="password-heading">
      <div className="pb-4 border-b border-slate-100">
        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Security</span>
        <h2 id="password-heading" className="mt-1 text-lg font-bold text-slate-900">
          Change password
        </h2>
      </div>

      {!security.canChangePassword ? (
        <p className="mt-4 text-sm text-slate-600">Password changes are not available for this account here.</p>
      ) : (
        <form onSubmit={submit} noValidate className="mt-4 max-w-md space-y-4" aria-busy={mutation.isPending}>
          <PasswordField
            label="Current password"
            name="currentPassword"
            controlLabel="current password"
            autoComplete="current-password"
            icon={Lock}
            value={values.currentPassword}
            error={errors.currentPassword}
            onChange={update}
            disabled={mutation.isPending}
          />
          <PasswordField
            label="New password"
            name="newPassword"
            controlLabel="new password"
            autoComplete="new-password"
            icon={Lock}
            hint={PASSWORD_HINT}
            value={values.newPassword}
            error={errors.newPassword}
            onChange={update}
            disabled={mutation.isPending}
          />
          <PasswordField
            label="Confirm new password"
            name="confirmPassword"
            controlLabel="password confirmation"
            autoComplete="new-password"
            icon={Lock}
            value={values.confirmPassword}
            error={errors.confirmPassword}
            onChange={update}
            disabled={mutation.isPending}
          />
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={signOutOthers} onChange={(e) => setSignOutOthers(e.target.checked)} disabled={mutation.isPending} />
            <span>Sign out of all other devices</span>
          </label>
          {formMessage && <FormError message={formMessage} />}
          {done && (
            <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
              Password changed.{signOutOthers ? ' Other devices have been signed out.' : ''}
            </p>
          )}
          <button type="submit" className={primaryButton} disabled={mutation.isPending}>
            {mutation.isPending ? 'Changing...' : 'Change password'}
          </button>
        </form>
      )}
    </section>
  );
}
