import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { scan } from './check-bundle.mjs';

const bundle = (files) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bundle-'));
  mkdirSync(path.join(dir, 'assets'));
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
  return dir;
};

describe('bundle check', () => {
  it('passes a clean bundle', () => {
    expect(scan(bundle({ 'assets/index.js': 'const key="pk_live_abc";', 'index.html': '<div id="root"></div>' }))).toEqual([]);
  });

  it('flags mock accounts, test tokens and server secrets', () => {
    const findings = scan(
      bundle({ 'assets/a.js': 'x="student.a@campus.edu";y="Bearer test:u"', 'assets/b.js': 'k="sk_live_123"; a="AKIAABCDEFGHIJKLMNOP"' }),
    );
    expect(findings.join('\n')).toMatch(/student\.a@campus\.edu/);
    expect(findings.join('\n')).toMatch(/Bearer test:/);
    expect(findings.join('\n')).toMatch(/sk_live_/);
    expect(findings.join('\n')).toMatch(/AKIA/);
  });

  it('flags a Supabase secret key in either format', () => {
    const payload = (claims) => Buffer.from(JSON.stringify(claims)).toString('base64url');
    const legacy = `eyJhbGciOiJIUzI1NiJ9.${payload({ iss: 'supabase', ref: 'abcdefghijklmnop', role: 'service_role', iat: 1, exp: 2 })}.signature123`;
    const findings = scan(bundle({ 'assets/a.js': 'k="sb_secret_abcdef"', 'assets/b.js': `k="${legacy}"`, 'assets/c.js': 'const n="SUPABASE_SERVICE_ROLE_KEY"' }));
    expect(findings.join('\n')).toMatch(/sb_secret_/);
    expect(findings.join('\n')).toMatch(/b\.js: contains a Supabase service_role JWT/);
    expect(findings.join('\n')).toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it('does not flag a Supabase anon key', () => {
    const anon = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ iss: 'supabase', ref: 'abcdefghijklmnop', role: 'anon' })).toString('base64url')}.signature123`;
    expect(scan(bundle({ 'assets/a.js': `k="${anon}"` }))).toEqual([]);
  });
});
