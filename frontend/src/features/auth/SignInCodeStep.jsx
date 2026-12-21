import React, { useEffect, useRef, useState } from 'react';
import { AlertBox } from './AuthLayout';
import { readClerkErrors } from './clerkErrors';
import { FormField, PrimaryButton } from './ui/FormField';
import { ArrowRight, Mail } from './ui/icons';
import { CODE_STRATEGY } from './useClerkPasswordSignIn';

const RESEND_COOLDOWN_S = 30;

/**
 * Asks for the code Clerk sent (or the authenticator / backup code) after the password was accepted
 * but Clerk wants one more step, e.g. on a new browser or device.
 *
 * `onVerify(code)` resolves to the hook's result: `{ complete: true }` ends the step (the caller
 * continues), `{ complete: false, notice }` shows a message. Clerk errors thrown by it are shown here.
 */
export default function SignInCodeStep({ pending, onVerify, onResend, onBack, onComplete }) {
  const spec = CODE_STRATEGY[pending.strategy];
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_S);
  const inputRef = useRef(null);

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const submit = async (e) => {
    e.preventDefault();
    const value = code.trim();
    setFormError('');
    setNotice('');
    if (!spec.pattern.test(value)) {
      setError(pending.strategy === 'backup_code' ? 'Enter a backup code.' : 'The code is 6 digits.');
      inputRef.current?.focus();
      return;
    }
    setError('');
    setLoading(true);
    try {
      const result = await onVerify(value);
      if (result.complete) {
        onComplete?.();
        return;
      }
      setNotice(result.notice || '');
    } catch (err) {
      const { fields, form } = readClerkErrors(err);
      setError(fields.code || '');
      setFormError(fields.code ? '' : form || 'The code could not be verified.');
      inputRef.current?.focus();
    }
    setLoading(false);
  };

  const resend = async () => {
    setResending(true);
    setFormError('');
    setNotice('');
    try {
      await onResend();
      setNotice('A new code was sent.');
      setCooldown(RESEND_COOLDOWN_S);
      setCode('');
      setError('');
    } catch (err) {
      setFormError(readClerkErrors(err).form || 'Could not send a new code. Try again shortly.');
    }
    setResending(false);
  };

  return (
    <div>
      <header className="mb-7">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">{spec.title}</h2>
        <p className="mt-1.5 text-sm text-slate-500">{spec.text}</p>
      </header>

      {formError && <AlertBox>{formError}</AlertBox>}
      {notice && <AlertBox tone="info">{notice}</AlertBox>}

      <form onSubmit={submit} noValidate className="space-y-5">
        <FormField
          ref={inputRef}
          label="Verification code"
          name="code"
          inputMode={pending.strategy === 'backup_code' ? 'text' : 'numeric'}
          autoComplete="one-time-code"
          maxLength={pending.strategy === 'backup_code' ? 32 : 6}
          placeholder={pending.strategy === 'backup_code' ? 'Backup code' : '123456'}
          icon={Mail}
          value={code}
          onChange={(e) => {
            setCode(pending.strategy === 'backup_code' ? e.target.value : e.target.value.replace(/\D/g, ''));
            setError('');
          }}
          error={error}
        />
        <PrimaryButton loading={loading}>
          Verify and sign in
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </PrimaryButton>
      </form>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        {spec.canResend ? (
          <button
            type="button"
            onClick={resend}
            disabled={resending || cooldown > 0}
            className="rounded font-medium text-blue-700 underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {resending ? 'Sending…' : cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={onBack}
          className="rounded font-medium text-slate-600 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          Back to sign in
        </button>
      </div>
    </div>
  );
}
