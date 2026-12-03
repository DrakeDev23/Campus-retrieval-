#!/usr/bin/env node


import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const FORBIDDEN = [
  
  'student.a@campus.edu',
  'student.b@campus.edu',
  'security.desk@campus.edu',
  'user_mock_',
  'mock-token:',
  'campus-retrieval:mock',
  'Mock mode',
  'mock_label',
  'mock_color',
  'Reset mock data',
  'VITE_USE_MOCKS',
  
  'campus-retrieval:e2e-identity',
  'Bearer test:',
  'TestIdentityProvider',
  
  'sk_test_',
  'sk_live_',
  'CLERK_SECRET_KEY',
  'RESEND_API_KEY',
  'AWS_SECRET_ACCESS_KEY',
  'QR_SIGNING_SECRET',
  'postgresql://',
];
const SECRET_PATTERNS = [/\bAKIA[0-9A-Z]{16}\b/, /\bre_[A-Za-z0-9]{20,}\b/];
const TEXT = /\.(js|mjs|css|html|json|map|txt|svg)$/;

export function scan(dir) {
  const findings = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const file = path.join(d, name);
      if (statSync(file).isDirectory()) walk(file);
      else if (TEXT.test(name)) {
        const text = readFileSync(file, 'utf8');
        for (const needle of FORBIDDEN) if (text.includes(needle)) findings.push(`${path.relative(dir, file)}: "${needle}"`);
        for (const re of SECRET_PATTERNS) if (re.test(text)) findings.push(`${path.relative(dir, file)}: matches ${re}`);
      }
    }
  };
  walk(dir);
  return findings;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = path.resolve(process.argv[2] || 'dist');
  const findings = scan(dir);
  if (findings.length) {
    console.error(`Bundle check failed for ${dir}:\n  ${findings.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`Bundle check passed: ${dir} has no mock data, test identities or server secrets.`);
}
