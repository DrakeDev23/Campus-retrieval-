import React, { useState } from 'react';
import { isClerkAPIResponseError } from '@clerk/clerk-react/errors';
import { AlertBox } from './AuthLayout';
import ForgotPasswordFlow from './ForgotPasswordFlow';
import SignInCodeStep from './SignInCodeStep';
import { friendlyClerkMessage, readClerkErrors } from './clerkErrors';
import { FormField, PasswordField, PrimaryButton } from './ui/FormField';
import { ArrowRight, Lock, Mail } from './ui/icons';
import { useClerkPasswordSignIn } from './useClerkPasswordSignIn';
import { formatRemaining, useSignInLock } from './useSignInLock';
import { validateEmail, validatePassword } from './validation';

// One message for every Clerk rejection (unknown email, wrong password, passwordless account,
// ...), so this page cannot be used to find out which addresses have accounts.
const REJECTED = 'The email or password is incorrect.';

// Answers that say nothing about the email or password, whoever is asking. They get their own message and do not
// count towards the lock. Everything else stays REJECTED.
const NOT_ABOUT_CREDENTIALS = ['too_many_requests', 'session_exists', 'form_param_unknown'];
const UNAVAILABLE = 'Sign-in is not available right now. Try again in a moment.';

function otherProblem(err) {
  if (err.status >= 500) return UNAVAILABLE;
  const known = err.errors?.find((e) => NOT_ABOUT_CREDENTIALS.includes(e.code));
  return known ? friendlyClerkMessage(known.code, UNAVAILABLE) : '';
}

const validators = {
  email: (v) => validateEmail(v.email),
  password: (v) => validatePassword(v.password),
};

/**
 * Email and password only. `onSubmitted` runs after Clerk accepted the credentials, so the page
 * can start its own role check. `denied` is an error from that check (shown like any other).
 */
export default function AdminSignInForm({ onSubmitting, onSubmitted, denied = '' }) {
  const { isLoaded, submit, pending, verifyCode, resend, cancel } = useClerkPasswordSignIn();
  const { locked, remainingMs, recordFailure } = useSignInLock();
  const [forgot, setForgot] = useState(false);
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (errors?.[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
    setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const nextErrors = Object.fromEntries(Object.entries(validators).map(([k, fn]) => [k, fn(values)]));
    setErrors(nextErrors);
    setFormError('');
    setNotice('');
    if (Object.values(nextErrors).some(Boolean)) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    if (!isLoaded || locked) return;

    setLoading(true);
    onSubmitting?.();
    try {
      const result = await submit({ identifier: values.email.trim(), password: values.password });
      if (result.complete) {
        onSubmitted?.();
        return;
      }
      setNotice(result.notice);
    } catch (err) {
      const problem = isClerkAPIResponseError(err) ? otherProblem(err) : readClerkErrors(err).form;
      if (problem) {
        setFormError(problem);
      } else {
        // Only rejected credentials count: a lost connection is not a wrong password.
        recordFailure(Boolean(err.errors?.some((e) => e.code === 'user_locked')));
        setValues((prev) => ({ ...prev, password: '' }));
        setFormError(REJECTED);
      }
    }
    setLoading(false);
  };

  const shownError = formError || denied;

  if (forgot) return <ForgotPasswordFlow initialEmail={values.email.trim()} onBack={() => setForgot(false)} onDone={() => onSubmitted?.()} />;
  if (pending) {
    return <SignInCodeStep pending={pending} onVerify={verifyCode} onResend={resend} onBack={cancel} onComplete={() => onSubmitted?.()} />;
  }

  return (
    <div>
      <header className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Administrator sign in</h2>
        <p className="mt-1.5 text-sm text-slate-500">For campus lost-and-found staff.</p>
      </header>

      {locked ? (
        <AlertBox>
          Too many failed sign-ins. This form is locked for 5 minutes.
          {/* Hidden from screen readers, which would otherwise announce every second. */}
          <span aria-hidden="true" className="mt-1 block font-semibold tabular-nums">
            Try again in {formatRemaining(remainingMs)}
          </span>
        </AlertBox>
      ) : (
        shownError && <AlertBox>{shownError}</AlertBox>
      )}
      {notice && <AlertBox tone="info">{notice}</AlertBox>}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <FormField
          label="Email address"
          name="email"
          type="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="you@example.edu"
          icon={Mail}
          value={values.email}
          onChange={handleChange}
          error={errors?.email}
          disabled={locked}
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          icon={Lock}
          value={values.password}
          onChange={handleChange}
          error={errors?.password}
          disabled={locked}
        />
        <div className="-mt-2 text-right">
          <button
            type="button"
            onClick={() => setForgot(true)}
            className="rounded text-sm font-medium text-blue-700 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Forgot password?
          </button>
        </div>
        <PrimaryButton loading={loading || !isLoaded} disabled={locked || loading || !isLoaded}>
          Sign in
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </PrimaryButton>
      </form>
    </div>
  );
}
