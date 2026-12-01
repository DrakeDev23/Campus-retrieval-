
const raw = import.meta.env;

const clerkKey = (raw.VITE_CLERK_PUBLISHABLE_KEY || '').trim();

export const USE_MOCKS = import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS === 'true';
export const HAS_CLERK = clerkKey.length > 0 && !clerkKey.includes('placeholder');

export const env = Object.freeze({
  useMocks: USE_MOCKS,
  apiBaseUrl: (raw.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, ''),
  clerkPublishableKey: clerkKey,
  hasClerk: HAS_CLERK,
  isDev: Boolean(raw.DEV),
});
