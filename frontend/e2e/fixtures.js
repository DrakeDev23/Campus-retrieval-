import { test as base, expect, request as playwrightRequest } from '@playwright/test';
import { API_URL } from '../playwright.config.js';


export const ADMIN = 'user_e2e_admin';
export const ALICE = 'user_e2e_alice';
export const BOB = 'user_e2e_bob';
const IDENTITY_KEY = 'campus-retrieval:e2e-identity';


export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);


export async function apiAs(clerkUserId) {
  const ctx = await playwrightRequest.newContext({
    baseURL: `${API_URL}/api/v1/`,
    extraHTTPHeaders: clerkUserId ? { Authorization: `Bearer test:${clerkUserId}` } : {},
  });
  const json = async (res) => {
    const body = await res.text();
    return { status: res.status(), body: body ? JSON.parse(body) : null, raw: body };
  };
  return {
    get: async (path) => json(await ctx.get(path)),
    post: async (path, data) => json(await ctx.post(path, { data })),
    postForm: async (path, fields) => json(await ctx.post(path, { multipart: fields })),
    patch: async (path, data) => json(await ctx.patch(path, { data })),
    delete: async (path) => json(await ctx.delete(path)),
    upload: async (path, file) => json(await ctx.post(path, { multipart: { file } })),
    dispose: () => ctx.dispose(),
  };
}

export async function createItem(fields = {}) {
  const admin = await apiAs(ADMIN);
  const res = await admin.post('items', {
    title: 'Black Smartphone',
    category: 'phone',
    description: 'Black phone with a cracked case.',
    location_found_or_lost: 'University Library',
    ...fields,
  });
  expect(res.status, res.raw).toBe(201);
  await admin.dispose();
  return res.body;
}

export async function submitClaimApi(clerkUserId, itemId, message = 'It has my initials scratched under the case.') {
  const api = await apiAs(clerkUserId);
  const res = await api.post('claims', { item_id: itemId, claim_message: message });
  expect(res.status, res.raw).toBe(201);
  await api.dispose();
  return res.body;
}

export async function createLostItemApi(clerkUserId, fields = {}) {
  const api = await apiAs(clerkUserId);
  const res = await api.postForm('lost-items', {
    title: 'Navy Backpack',
    category: 'bags',
    description: 'Navy backpack with a red zipper pull.',
    last_known_location: 'University Library, 2nd floor',
    date_lost: '2026-01-10',
    identifying_details: 'Keychain shaped like a fox inside the front pocket.',
    ...fields,
  });
  expect(res.status, res.raw).toBe(201);
  await api.dispose();
  return res.body;
}

export const test = base.extend({
  
  _reset: [
    async ({}, use) => {
      const ctx = await playwrightRequest.newContext();
      const res = await ctx.post(`${API_URL}/__e2e__/reset`);
      expect(res.ok(), `test database reset failed: HTTP ${res.status()} ${(await res.text()).slice(0, 300)}`).toBeTruthy();
      await ctx.dispose();
      await use();
    },
    { auto: true },
  ],
  
  signedIn: async ({ browser }, use) => {
    const contexts = [];
    await use(async (clerkUserId) => {
      const context = await browser.newContext();
      await context.addInitScript(
        ([key, id]) => {
          if (!window.sessionStorage.getItem('e2e-init')) {
            window.sessionStorage.setItem('e2e-init', '1');
            window.sessionStorage.setItem(key, id);
          }
        },
        [IDENTITY_KEY, clerkUserId],
      );
      contexts.push(context);
      return context.newPage();
    });
    await Promise.all(contexts.map((c) => c.close()));
  },
});

export { expect };
