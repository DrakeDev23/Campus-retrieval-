import React, { useEffect, useRef, useState } from 'react';
import { useSignUp } from '@clerk/clerk-react';
import { ROUTES } from '../../routes/paths';
import { AlertBox, SwitchLink } from './AuthLayout';
import { readClerkErrors } from './clerkErrors';
import { FormField, PasswordField, PrimaryButton } from './ui/FormField';
import { ArrowRight, IdCard, Lock, Mail, User } from './ui/icons';
import {
  PASSWORD_HINT,
  STUDENT_ID_HINT,
  validateCode,
  validateConfirmPassword,
  validateEmail,
  validateNewPassword,
  validateRequired,
  validateStudentId,
} from './validation';

const INITIAL = { firstName: '', lastName: '', studentId: '', email: '', password: '', confirmPassword: '' };

const validators = {
  firstName: (v) => validateRequired(v.firstName, 'Enter your first name.'),
  lastName: (v) => validateRequired(v.lastName, 'Enter your last name.'),
  studentId: (v) => validateStudentId(v.studentId),
  email: (v) => validateEmail(v.email),
  password: (v) => validateNewPassword(v.password),
  confirmPassword: (v) => validateConfirmPassword(v.password, v.confirmPassword),
};

const RESEND_COOLDOWN_S = 30;

function runValidators(values) {
  return Object.fromEntries(Object.entries(validators).map(([k, fn]) => [k, fn(values)]));
}

export default function ClerkSignUpForm() {
  const { isLoaded, signUp, setActive } = useSignUp();
  const [step, setStep] = useState('details'); 
  const [values, setValues] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: '', ...(name === 'password' ? { confirmPassword: '' } : {}) }));
    setFormError('');
  };

  const handleBlur = (e) => {
    const { name } = e.target;
    if (values[name]) setErrors((prev) => ({ ...prev, [name]: validators[name](values) }));
  };

  const applyClerkError = (err) => {
    const { fields, form } = readClerkErrors(err);
    setErrors((prev) => ({ ...prev, ...fields }));
    setFormError(form);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const nextErrors = runValidators(values);
    setErrors(nextErrors);
    setFormError('');
    if (Object.values(nextErrors).some(Boolean)) {
      form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    if (!isLoaded) return;

    setLoading(true);
    try {
      await signUp.create({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        username: `s${values.studentId.trim()}`,
        emailAddress: values.email.trim(),
        password: values.password,
      });
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setStep('verify');
    } catch (err) {
      applyClerkError(err);
      requestAnimationFrame(() => form.querySelector('[aria-invalid="true"]')?.focus());
    }
    setLoading(false);
  };

  if (step === 'verify') {
    return (
      <VerifyEmailStep
        email={values.email.trim()}
        signUp={signUp}
        setActive={setActive}
        onBack={() => {
          setStep('details');
          setFormError('');
        }}
      />
    );
  }

  const shared = { onChange: handleChange, onBlur: handleBlur };
  const toggle = { visible: showPasswords, onToggle: () => setShowPasswords((v) => !v) };

  return (
    <div>
      <header className="mb-7">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Create your account</h2>
        <p className="mt-1.5 text-sm text-slate-500">Register with your university details to get started.</p>
      </header>

      {formError && <AlertBox>{formError}</AlertBox>}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <FormField label="First name" name="firstName" autoComplete="given-name" placeholder="Jane" icon={User} value={values.firstName} error={errors?.firstName} {...shared} />
          <FormField label="Last name" name="lastName" autoComplete="family-name" placeholder="Doe" value={values.lastName} error={errors?.lastName} {...shared} />
        </div>

        <FormField
          label="Student ID number"
          name="studentId"
          inputMode="numeric"
          autoComplete="username"
          placeholder="e.g. 20240123"
          icon={IdCard}
          hint={STUDENT_ID_HINT}
          value={values.studentId}
          error={errors?.studentId}
          {...shared}
        />

        <FormField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          icon={Mail}
          hint="We'll send a verification code to this address."
          value={values.email}
          error={errors?.email}
          {...shared}
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <PasswordField label="Password" name="password" autoComplete="new-password" placeholder="Create a password" hint={PASSWORD_HINT} icon={Lock} controlLabel="passwords" value={values.password} error={errors?.password} {...toggle} {...shared} />
          <PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" placeholder="Re-enter password" icon={Lock} controlLabel="passwords" value={values.confirmPassword} error={errors?.confirmPassword} {...toggle} {...shared} />
        </div>

        <div id="clerk-captcha" />

        <PrimaryButton loading={loading || !isLoaded}>
          Create Account
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </PrimaryButton>
      </form>

      <SwitchLink to={ROUTES.signIn} prompt="Already have an account?" label="Back to Sign In" />
    </div>
  );
}

function VerifyEmailStep({ email, signUp, setActive, onBack }) {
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    const message = validateCode(code);
    setError(message);
    setFormError('');
    setNotice('');
    if (message) {
      inputRef.current?.focus();
      return;
    }
    setLoading(true);
    try {
      const attempt = await signUp.attemptEmailAddressVerification({ code: code.trim() });
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        return; 
      }
      setFormError(
        `Your email is verified, but Clerk still needs: ${(attempt.missingFields || []).join(', ') || 'more information'}. Contact the campus lost-and-found office.`,
      );
    } catch (err) {
      const { fields, form } = readClerkErrors(err);
      setError(fields.code || '');
      setFormError(fields.code ? form : form || 'The code could not be verified.');
      inputRef.current?.focus();
    }
    setLoading(false);
  };

  const resend = async () => {
    setResending(true);
    setFormError('');
    setNotice('');
    try {
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setNotice(`A new code was sent to ${email}.`);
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
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Verify your email</h2>
        <p className="mt-1.5 text-sm text-slate-500">
          We sent a 6-digit code to <span className="font-semibold text-slate-800">{email}</span>. Enter it below to finish creating your account.
        </p>
      </header>

      {formError && <AlertBox>{formError}</AlertBox>}
      {notice && <AlertBox tone="success">{notice}</AlertBox>}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <FormField
          ref={inputRef}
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
            setError('');
          }}
          error={error}
        />

        <PrimaryButton loading={loading}>
          Verify and continue
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </PrimaryButton>
      </form>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
        <button
          type="button"
          onClick={resend}
          disabled={resending || cooldown > 0}
          className="rounded font-medium text-blue-700 underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {resending ? 'Sending…' : cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </button>
        <button
          type="button"
          onClick={onBack}
          className="rounded font-medium text-slate-600 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          Use a different email
        </button>
      </div>
    </div>
  );
}
