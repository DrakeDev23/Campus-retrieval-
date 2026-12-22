import { defineConfig, devices } from '@playwright/test';






const API_PORT = Number(process.env.E2E_API_PORT || 8765);
const WEB_PORT = Number(process.env.E2E_WEB_PORT || 4173);
export const API_URL = `http://127.0.0.1:${API_PORT}`;

if (!process.env.E2E_DATABASE_URL) {
  throw new Error('Set E2E_DATABASE_URL to a disposable PostgreSQL database to run the end-to-end tests.');
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'retain-on-failure',
    // A fake camera lets the QR scanner start in headless Chromium (see e2e/qr-handover.spec.js).
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `${process.env.E2E_PYTHON || 'venv/bin/python'} -m uvicorn tests.e2e_app:app --host 127.0.0.1 --port ${API_PORT}`,
      cwd: '../backend',
      url: `${API_URL}/api/v1/health/ready`,
      reuseExistingServer: false,
      env: { E2E_DATABASE_URL: process.env.E2E_DATABASE_URL, ENVIRONMENT: 'test' },
      timeout: 90_000,
    },
    {
      command: `npx vite build --mode e2e && npx vite preview --mode e2e --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      reuseExistingServer: false,
      env: { API_PROXY_TARGET: API_URL, VITE_USE_MOCKS: '', VITE_CLERK_PUBLISHABLE_KEY: '' },
      timeout: 120_000,
    },
  ],
});
