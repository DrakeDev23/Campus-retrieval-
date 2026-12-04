import React, { useState } from 'react';
import { useSignIn } from '@clerk/clerk-react';
import { ROUTES } from '../../routes/paths';
import { AlertBox, SwitchLink } from './AuthLayout';
import { readClerkErrors } from './clerkErrors';
import { FormField, PasswordField, PrimaryButton } from './ui/FormField';
import { ArrowRight, IdCard, Lock } from './ui/icons';
import { STUDENT_ID_HINT, validateIdentifier, validatePassword } from './validation';

const validators = {
  identifier: (v) => validateIdentifier(v.identifier),
  password: (v) => validatePassword(v.password),
};

const EXTRA_STEP_MESSAGE = {
  needs_second_factor:
    'This account has two-step verification turned on. This page does not support that step yet. Contact the campus lost-and-found office for help signing in.',
  needs_new_password: 'Your password must be reset before you can sign in. Contact the campus lost-and-found office.',
};
const EXTRA_STEP_DEFAULT =
  'Your account needs an extra verification step that this page does not support yet. Contact the campus lost-and-found office for help signing in.';

export default function ClerkSignInForm() {
  const { isLoaded, signIn, setActive } = useSignIn();
  const [values, setValues] = useState({ identifier: '', password: '' });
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

  const handleBlur = (e) => {
    const { name } = e.target;
    if (values[name]) setErrors((prev) => ({ ...prev, [name]: validators[name](values) }));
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
    if (!isLoaded) return;

    setLoading(true);
    try {
      const identifier = values.identifier.trim();
      const clerkIdentifier = identifier.includes('@') ? identifier : `s${identifier}`;
      const attempt = await signIn.create({ identifier: clerkIdentifier, password: values.password });
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        return; 
      }
      setNotice(EXTRA_STEP_MESSAGE[attempt.status] || EXTRA_STEP_DEFAULT);
    } catch (err) {
      const { fields, form: message } = readClerkErrors(err);
      setErrors((prev) => ({ ...prev, ...fields }));
      setFormError(message);
    }
    setLoading(false);
  };

  return (
    <div>
      <header className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Welcome back</h2>
        <p className="mt-1.5 text-sm text-slate-500">Sign in with your university account to continue.</p>
      </header>

      {formError && <AlertBox>{formError}</AlertBox>}
      {notice && <AlertBox tone="info">{notice}</AlertBox>}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <FormField
          label="Student ID or email"
          name="identifier"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Enter your student ID or email"
          hint={`${STUDENT_ID_HINT} You can also use the email you registered with.`}
          icon={IdCard}
          value={values.identifier}
          onChange={handleChange}
          onBlur={handleBlur}
          error={errors?.identifier}
        />

        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          icon={Lock}
          value={values.password}
          onChange={handleChange}
          onBlur={handleBlur}
          error={errors?.password}
        />

        <PrimaryButton loading={loading || !isLoaded}>
          Sign In
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </PrimaryButton>
      </form>

      <SwitchLink to={ROUTES.signUp} prompt="New to Campus Retrieval?" label="Create an account" />
    </div>
  );
}
