import React, { useEffect, useRef, useState } from 'react';
import { useSignIn } from '@clerk/clerk-react';
import { AlertBox } from './AuthLayout';
import { isClerkAPIResponseError } from '@clerk/clerk-react/errors';
import { readClerkErrors } from './clerkErrors';
import { FormField, PasswordField, PrimaryButton } from './ui/FormField';
import { ArrowRight, Lock, Mail } from './ui/icons';
import { PASSWORD_HINT, validateConfirmPassword, validateEmail, validateNewPassword } from './validation';

const STRATEGY = 'reset_password_email_code';
const RESEND_COOLDOWN_S = 30;
const UNEXPECTED = 'Something went wrong. Try again in a moment.';

/**
 * "Forgot password?" for /login and /admin/login, with Clerk's reset-password email-code strategy:
 *   1. email -> Clerk e-mails a code      2. code -> accepted      3. new password (15+ characters).
 * On success the new session is active and `onDone()` runs (the page then redirects as usual).
 *
 * The first step always continues to the code step, even if no account has that address, so this
 * flow cannot be used to find out which addresses are registered.
 */
export default function ForgotPasswordFlow({ onBack, onDone, initialEmail = '' }) {
  const { isLoaded, signIn, setActive } = useSignIn();
  const [step, setStep] = useState('email'); // 'email' | 'code' | 'password'
  const [email, setEmail] = useState(initialEmail.includes('@') ? initialEmail : '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const firstField = useRef(null);

  useEffect(() => firstField.current?.focus(), [step]);
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const sendCode = async () => {
    try {
      await signIn.create({ strategy: STRATEGY, identifier: email.trim() });
    } catch (err) {
      const notFound = isClerkAPIResponseError(err) && err.errors?.some((e) => e.code === 'form_identifier_not_found');
      if (!notFound) throw err; // an unknown address looks exactly like a known one
    }
    setCooldown(RESEND_COOLDOWN_S);
  };

  const run = async (work) => {
    setFormError('');
    setNotice('');
    setLoading(true);
    try {
      await work();
    } catch (err) {
      const { fields, form } = readClerkErrors(err);
      // Clerk may name a field this step does not show. That must not end in silence.
      const message = fields[step] || (step === 'email' && fields.identifier) || '';
      setErrors((prev) => ({ ...prev, [step]: message }));
      setFormError(form || (message ? '' : UNEXPECTED));
    }
    setLoading(false);
  };

  const submitEmail = (e) => {
    e.preventDefault();
    const message = validateEmail(email);
    setErrors({ email: message });
    if (message || !isLoaded) return;
    run(async () => {
      await sendCode();
      setStep('code');
    });
  };

  const submitCode = (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setErrors({ code: 'The code is 6 digits.' });
      return;
    }
    setErrors({});
    run(async () => {
      let attempt;
      try {
        attempt = await signIn.attemptFirstFactor({ strategy: STRATEGY, code: code.trim() });
      } catch (err) {
        // The same message whether the address exists or not, and for a wrong or an expired code.
        if (!isClerkAPIResponseError(err)) throw err;
        setErrors({ code: 'That code is not correct or has expired. Request a new one.' });
        return;
      }
      if (attempt.status === 'needs_new_password') setStep('password');
      else setFormError('This account needs another sign-in step that this page does not support. Contact the campus lost-and-found office.');
    });
  };

  const submitPassword = (e) => {
    e.preventDefault();
    const next = { password: validateNewPassword(password), confirmPassword: validateConfirmPassword(password, confirm) };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    run(async () => {
      const attempt = await signIn.resetPassword({ password });
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        onDone?.();
        return;
      }
      setFormError('Your password was changed, but this account needs another sign-in step that this page does not support. Contact the campus lost-and-found office.');
    });
  };

  const resend = () =>
    run(async () => {
      await sendCode();
      setNotice('If that address has an account, a new code was sent.');
      setCode('');
    });

  const change = (setter, name) => (e) => {
    setter(e.target.value);
    setErrors((prev) => ({ ...prev, [name]: '' }));
    setFormError('');
  };

  const backLink = (
    <button
      type="button"
      onClick={onBack}
      className="mt-6 rounded text-sm font-medium text-slate-600 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
    >
      Back to sign in
    </button>
  );

  return (
    <div>
      {step === 'email' && (
        <>
          <header className="mb-7">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Reset your password</h2>
            <p className="mt-1.5 text-sm text-slate-500">Enter your account email and we will send you a code.</p>
          </header>
          {formError && <AlertBox>{formError}</AlertBox>}
          <form onSubmit={submitEmail} noValidate className="space-y-5">
            <FormField
              ref={firstField}
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              icon={Mail}
              value={email}
              onChange={change(setEmail, 'email')}
              error={errors.email}
            />
            <PrimaryButton loading={loading || !isLoaded}>
              Send code
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </PrimaryButton>
          </form>
        </>
      )}

      {step === 'code' && (
        <>
          <header className="mb-7">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Check your email</h2>
            <p className="mt-1.5 text-sm text-slate-500">If an account exists for that address, we sent a 6-digit code. Enter it below.</p>
          </header>
          {formError && <AlertBox>{formError}</AlertBox>}
          {notice && <AlertBox tone="info">{notice}</AlertBox>}
          <form onSubmit={submitCode} noValidate className="space-y-5">
            <FormField
              ref={firstField}
              label="Verification code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="123456"
              icon={Mail}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, ''));
                setErrors({});
                setFormError('');
              }}
              error={errors.code}
            />
            <PrimaryButton loading={loading}>
              Continue
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </PrimaryButton>
          </form>
          <button
            type="button"
            onClick={resend}
            disabled={loading || cooldown > 0}
            className="mt-5 rounded text-sm font-medium text-blue-700 underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
          </button>
        </>
      )}

      {step === 'password' && (
        <>
          <header className="mb-7">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Choose a new password</h2>
            <p className="mt-1.5 text-sm text-slate-500">{PASSWORD_HINT}</p>
          </header>
          {formError && <AlertBox>{formError}</AlertBox>}
          <form onSubmit={submitPassword} noValidate className="space-y-5">
            <PasswordField
              label="New password"
              name="password"
              autoComplete="new-password"
              icon={Lock}
              hint={PASSWORD_HINT}
              value={password}
              onChange={change(setPassword, 'password')}
              error={errors.password}
            />
            <PasswordField
              label="Confirm new password"
              name="confirmPassword"
              autoComplete="new-password"
              icon={Lock}
              value={confirm}
              onChange={change(setConfirm, 'confirmPassword')}
              error={errors.confirmPassword}
            />
            <PrimaryButton loading={loading}>
              Change password and sign in
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </PrimaryButton>
          </form>
        </>
      )}

      {backLink}
    </div>
  );
}
