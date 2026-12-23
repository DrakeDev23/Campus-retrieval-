import { describe, expect, it } from 'vitest';
import { clerkHost, contentSecurityPolicy } from './csp.mjs';

const key = (kind, host) => `pk_${kind}_${Buffer.from(`${host}$`).toString('base64')}`;

describe('contentSecurityPolicy', () => {
  it('allows exactly the Clerk instance of the publishable key, including a live custom domain', () => {
    const policy = contentSecurityPolicy({ publishableKey: key('live', 'clerk.campus.edu') });
    expect(policy).toMatch(/script-src [^;]*https:\/\/clerk\.campus\.edu/);
    expect(policy).toMatch(/connect-src [^;]*https:\/\/clerk\.campus\.edu/);
    expect(policy).not.toContain('accounts.dev');
    expect(policy).toMatch(/connect-src [^;]*https:\/\/\*\.protect\.clerk\.com:\*/); // required by Clerk's CSP guide
  });

  it('never allows inline scripts or eval', () => {
    const scripts = /script-src ([^;]*)/.exec(contentSecurityPolicy({ publishableKey: key('test', 'a.clerk.accounts.dev') }))[1];
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it('allows a separate API origin only when one is configured', () => {
    expect(contentSecurityPolicy({ apiBaseUrl: 'https://api.campus.edu/api/v1' })).toMatch(/connect-src [^;]*https:\/\/api\.campus\.edu(?!\/)/);
    expect(contentSecurityPolicy({ apiBaseUrl: '/api/v1' })).not.toContain('api.campus.edu');
  });

  it('ignores a key that does not decode to a host name', () => {
    expect(clerkHost(key('test', "x.com; script-src *"))).toBeNull();
    expect(clerkHost('')).toBeNull();
  });
});
