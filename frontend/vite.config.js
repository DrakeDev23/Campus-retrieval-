import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { contentSecurityPolicy } from './scripts/csp.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));


const SECRET_NAME = /(SECRET|PRIVATE|PASSWORD|TOKEN|API_KEY|ACCESS_KEY|SERVICE_ROLE|DATABASE)/i;
const SECRET_VALUE = /^(sk_(test|live)_|sb_secret_|re_[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{12,}|postgres(ql)?:\/\/)/;


function checkBuildEnv(mode, env) {
  const problems = [];
  if ('VITE_USE_MOCKS' in env && env.VITE_USE_MOCKS !== '' && env.VITE_USE_MOCKS !== 'false') {
    problems.push('VITE_USE_MOCKS is set. The mock API was removed; delete this variable.');
  }
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('VITE_')) continue;
    if (name !== 'VITE_CLERK_PUBLISHABLE_KEY' && SECRET_NAME.test(name))
      problems.push(`${name} looks like a secret and would be shipped to browsers.`);
    if (SECRET_VALUE.test(String(value).trim())) problems.push(`${name} holds a server-side secret and would be shipped to browsers.`);
  }
  if (mode === 'production' || mode === 'staging') {
    const key = (env.VITE_CLERK_PUBLISHABLE_KEY || '').trim();
    const prefix = mode === 'production' ? 'pk_live_' : 'pk_';
    if (!key.startsWith(prefix) || key.includes('placeholder')) {
      problems.push(
        mode === 'production'
          ? 'VITE_CLERK_PUBLISHABLE_KEY must be a production Clerk key (pk_live_...). Use `npm run build:staging` for a pk_test_ key.'
          : 'VITE_CLERK_PUBLISHABLE_KEY must be set to a Clerk publishable key (pk_test_... or pk_live_...).',
      );
    }
    const api = (env.VITE_API_BASE_URL || '/api/v1').trim();
    if (!(api.startsWith('/') || api.startsWith('https://')))
      problems.push('VITE_API_BASE_URL must be a same-origin path or an https:// URL.');
  }
  if (problems.length) throw new Error(`Refusing to build (${mode} mode):\n  - ${problems.join('\n  - ')}`);
}

/** Enforce the policy in built pages. Not on the dev server, whose hot reload needs inline scripts. */
function cspMeta(env) {
  const content = contentSecurityPolicy({ publishableKey: env.VITE_CLERK_PUBLISHABLE_KEY, apiBaseUrl: env.VITE_API_BASE_URL });
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }],
  };
}

export default defineConfig(({ command, mode }) => {
  const env = {
    ...loadEnv(mode, root, 'VITE_'),
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('VITE_'))),
  };
  if (command === 'build') checkBuildEnv(mode, env);

  
  const e2eAlias =
    mode === 'e2e' ? [{ find: /^\.\/auth\/IdentityProvider$/, replacement: path.join(root, 'e2e/support/TestIdentityProvider.jsx') }] : [];

  return {
    plugins: [react(), cspMeta(env)],
    resolve: { alias: e2eAlias },
    build: {
      outDir: mode === 'e2e' ? 'dist-e2e' : 'dist',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            // The QR camera scanner is loaded on demand (ScanHandover). Keep its libraries out of the shared `vendor`
            // chunk, which every page loads, so only administrators who open the camera download them.
            if (/node_modules\/(@yudiel|barcode-detector|zxing-wasm|webrtc-adapter)\//.test(id)) return 'vendor-scanner';
            if (id.includes('@clerk')) return 'vendor-clerk';
            if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'vendor-react';
            if (id.includes('@tanstack')) return 'vendor-query';
            return 'vendor';
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
      include: ['src/**/*.test.{js,jsx}', 'scripts/**/*.test.{js,mjs}'],
      restoreMocks: true,
    },
    server: {
      port: 3000,
      proxy: {
        '/api': {
          target: process.env.API_PROXY_TARGET || process.env.VITE_PROXY_TARGET || 'http://localhost:8000',
          changeOrigin: true,
        },
      },
    },
  };
});
