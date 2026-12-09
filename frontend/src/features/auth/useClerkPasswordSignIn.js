import { useCallback, useState } from 'react';
import { useSignIn } from '@clerk/clerk-react';

export const EXTRA_STEP_MESSAGE = {
  needs_second_factor:
    'This account has two-step verification turned on. This page does not support that step yet. Contact the campus lost-and-found office for help signing in.',
  needs_new_password: 'Your password must be reset before you can sign in. Choose "Forgot password?" to set a new one.',
  needs_first_factor:
    'This account cannot sign in with a password right now. Choose "Forgot password?" to set one, or contact the campus lost-and-found office.',
};
export const EXTRA_STEP_DEFAULT =
  'Your account needs an extra verification step that this page does not support yet. Contact the campus lost-and-found office for help signing in.';

// Codes we can collect on this page, best first. A new browser or device triggers `needs_client_trust`
// (Clerk's Device Trust) or `needs_second_factor`, and both ask for one of these as the second factor.
const SECOND_FACTOR_ORDER = ['email_code', 'phone_code', 'totp', 'backup_code'];

/** What the code step should say and how to validate the input, per strategy. */
export const CODE_STRATEGY = {
  email_code: { title: 'Check your email', text: 'We sent a 6-digit code to your email address to confirm it is you.', pattern: /^\d{6}$/, canResend: true },
  phone_code: { title: 'Check your phone', text: 'We sent a 6-digit code by text message.', pattern: /^\d{6}$/, canResend: true },
  totp: { title: 'Enter your authenticator code', text: 'Open your authenticator app and enter the 6-digit code.', pattern: /^\d{6}$/, canResend: false },
  backup_code: { title: 'Enter a backup code', text: 'Enter one of your saved backup codes.', pattern: /^\S{6,}$/, canResend: false },
};

/**
 * Clerk password sign-in shared by the student form and the administrator form, including the extra
 * steps Clerk may ask for.
 *
 * `submit({ identifier, password })` resolves to
 *   { complete: true }                    the session is active;
 *   { complete: false, pending: true }    a code was sent: render the code step (`pending`) and call
 *                                         `verifyCode(code)`, `resend()` or `cancel()`;
 *   { complete: false, notice }           something this page cannot do: show `notice`.
 * Clerk API errors are thrown unchanged so each form decides how much of the message to show.
 */
export function useClerkPasswordSignIn() {
  const { isLoaded, signIn, setActive } = useSignIn();
  const [pending, setPending] = useState(null); // { factor: 'first' | 'second', strategy, emailAddressId? }

  const prepare = useCallback(
    async (step) => {
      if (step.factor === 'first') {
        await signIn.prepareFirstFactor({ strategy: step.strategy, emailAddressId: step.emailAddressId });
      } else if (CODE_STRATEGY[step.strategy].canResend) {
        await signIn.prepareSecondFactor({ strategy: step.strategy });
      }
    },
    [signIn],
  );

  const handle = useCallback(
    async (attempt) => {
      if (attempt.status === 'complete') {
        await setActive({ session: attempt.createdSessionId });
        setPending(null);
        return { complete: true };
      }
      if (attempt.status === 'needs_second_factor' || attempt.status === 'needs_client_trust') {
        const offered = (attempt.supportedSecondFactors || []).map((f) => f.strategy);
        const strategy = SECOND_FACTOR_ORDER.find((s) => offered.includes(s));
        if (!strategy) return { complete: false, notice: EXTRA_STEP_MESSAGE.needs_second_factor };
        const step = { factor: 'second', strategy };
        await prepare(step);
        setPending(step);
        return { complete: false, pending: true };
      }
      if (attempt.status === 'needs_first_factor') {
        // The password was not enough or not usable. If Clerk can e-mail a sign-in code, offer that.
        const emailFactor = (attempt.supportedFirstFactors || []).find((f) => f.strategy === 'email_code');
        if (!emailFactor) return { complete: false, notice: EXTRA_STEP_MESSAGE.needs_first_factor };
        const step = { factor: 'first', strategy: 'email_code', emailAddressId: emailFactor.emailAddressId };
        await prepare(step);
        setPending(step);
        return { complete: false, pending: true };
      }
      return { complete: false, notice: EXTRA_STEP_MESSAGE[attempt.status] || EXTRA_STEP_DEFAULT };
    },
    [prepare, setActive],
  );

  const submit = useCallback(
    async ({ identifier, password }) => {
      setPending(null);
      return handle(await signIn.create({ identifier, password }));
    },
    [signIn, handle],
  );

  const verifyCode = useCallback(
    async (code) => {
      const params = { strategy: pending.strategy, code };
      const attempt = pending.factor === 'first' ? await signIn.attemptFirstFactor(params) : await signIn.attemptSecondFactor(params);
      return handle(attempt);
    },
    [pending, signIn, handle],
  );

  const resend = useCallback(() => prepare(pending), [pending, prepare]);
  const cancel = useCallback(() => setPending(null), []);

  return { isLoaded, submit, pending, verifyCode, resend, cancel };
}
