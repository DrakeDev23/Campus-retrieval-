
const clerkKey = (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || '').trim();

export const HAS_CLERK = /^pk_(test|live)_[A-Za-z0-9+/=_-]+$/.test(clerkKey);

export const env = Object.freeze({
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, ''),
  clerkPublishableKey: clerkKey,
  hasClerk: HAS_CLERK,
  isDev: Boolean(import.meta.env.DEV),
});
