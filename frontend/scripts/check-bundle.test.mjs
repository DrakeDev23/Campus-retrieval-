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
});
