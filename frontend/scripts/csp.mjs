/**
 * The Content-Security-Policy enforced by every production build (a <meta> tag vite.config.js puts in index.html, so it
 * applies on any host: nginx, Vercel, ...). Clerk's host differs per instance (clerk.<your-domain> for a live key), so
 * it is read from the publishable key, which is that host in base64.
 */
export function clerkHost(publishableKey = '') {
  const encoded = /^pk_(?:test|live)_([A-Za-z0-9+/=_-]+)$/.exec(publishableKey.trim())?.[1];
  if (!encoded) return null;
  const host = Buffer.from(encoded, 'base64').toString('utf8').replace(/\$$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host) ? host : null;
}

export function contentSecurityPolicy({ publishableKey, apiBaseUrl = '' } = {}) {
  const host = clerkHost(publishableKey);
  const clerk = host ? [`https://${host}`] : [];
  const api = apiBaseUrl.startsWith('https://') ? [new URL(apiBaseUrl).origin] : [];
  const captcha = 'https://challenges.cloudflare.com'; // Clerk's bot check on sign-up
  const protect = 'https://*.protect.clerk.com'; // Clerk's fraud detection; it connects on ports other than 443
  const directives = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'wasm-unsafe-eval'", ...clerk, protect, captcha], // wasm: the QR camera decoder
    'connect-src': ["'self'", ...clerk, `${protect}:*`, ...api, 'https://clerk-telemetry.com'],
    'img-src': ["'self'", 'data:', 'blob:', 'https://*.supabase.co', 'https://img.clerk.com', ...api],
    'style-src': ["'self'", "'unsafe-inline'"],
    'font-src': ["'self'", 'data:'],
    'frame-src': [captcha, protect, ...clerk],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}
