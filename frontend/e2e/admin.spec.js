import { request } from '@playwright/test';
import { API_URL } from '../playwright.config.js';
import { ADMIN, ALICE, BOB, apiAs, createItem, expect, submitClaimApi, test } from './fixtures.js';

async function approveInUi(page, itemTitle, claimantEmail, note) {
  await page.goto('/admin?tab=claims');
  await page.getByRole('listitem').filter({ hasText: itemTitle }).getByRole('link', { name: 'Review claims' }).click();
  const card = page.getByRole('listitem').filter({ hasText: claimantEmail });
  if (note) await card.getByLabel(/Review note/).fill(note);
  await card.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve claim' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('approval rejects the competing claim, keeps staff notes private, and handover closes the claim', async ({ signedIn }) => {
  const item = await createItem({ title: 'Blue Hydro Flask', category: 'bottles' });
  const alice = await submitClaimApi(ALICE, item.id, 'Navy bottle with a sticker and a dent near the base.');
  const bobClaim = await submitClaimApi(BOB, item.id, 'My name is written under the lid in marker.');

  const page = await signedIn(ADMIN);
  await page.goto('/admin?tab=claims');
  await expect(page.getByRole('listitem').filter({ hasText: 'Blue Hydro Flask' })).toContainText('2 pending');
  await approveInUi(page, 'Blue Hydro Flask', 'alice.e2e@example.test', 'STAFF NOTE: matches sticker');

  const bob = await apiAs(BOB);
  expect((await bob.get(`claims/${bobClaim.id}`)).body.claim_status).toBe('rejected');
  const aliceApi = await apiAs(ALICE);
  const aliceView = [await aliceApi.get(`claims/${alice.id}`), await aliceApi.get(`claims/${alice.id}/status-history`)];
  for (const res of aliceView) {
    expect(res.raw).not.toContain('STAFF NOTE');
    expect(res.raw).not.toContain('review_note');
    expect(res.raw).not.toContain('2024000111');
  }
  expect((await aliceApi.get(`claims/${alice.id}/qr`)).body.status).toBe('informational_only');

  await page.goto('/admin?tab=handover');
  const card = page.getByRole('listitem').filter({ hasText: 'Blue Hydro Flask' });
  await expect(card).toContainText('Pickup reference');
  await card.getByRole('button', { name: 'Manual handover (no QR)' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Item handed over' })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: /physical student ID/ }).check();
  await dialog.getByLabel(/Reason for manual handover/).fill('Student phone battery is dead');
  await dialog.getByRole('button', { name: 'Item handed over' }).click();
  await expect(page.getByText(/Handover of .* confirmed/)).toBeVisible();

  expect((await aliceApi.get(`claims/${alice.id}`)).body.claim_status).toBe('closed');
  expect((await aliceApi.post(`claims/${alice.id}/messages`, { content: 'thanks' })).status).toBe(409);
});

test('an uncollected item can be released and claimed again', async ({ signedIn }) => {
  const item = await createItem({ title: 'Calculus Textbook', category: 'books' });
  const alice = await submitClaimApi(ALICE, item.id);
  const page = await signedIn(ADMIN);
  await approveInUi(page, 'Calculus Textbook', 'alice.e2e@example.test');

  await page.goto('/admin?tab=handover');
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Calculus Textbook' })
    .getByRole('button', { name: 'Not collected: release item' })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Release item' }).click();
  await expect(page.getByText(/was released and is available in the catalog again/)).toBeVisible();

  const aliceApi = await apiAs(ALICE);
  expect((await aliceApi.get(`claims/${alice.id}`)).body.claim_status).toBe('rejected');
  expect((await aliceApi.get(`items/${item.id}`)).body.item_status).toBe('active');
  expect((await (await apiAs(BOB)).post('claims', { item_id: item.id, claim_message: 'Mine, my notes are in the margins.' })).status).toBe(
    201,
  );
});

test('administrator deactivates and reactivates a student', async ({ signedIn }) => {
  const page = await signedIn(ADMIN);
  await page.goto('/admin?tab=users');
  await page.getByRole('button', { name: /Deactivate Bob Cruz/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByText('bob.e2e@example.test was deactivated.')).toBeVisible();
  const bob = await apiAs(BOB);
  expect((await bob.get('items')).status).toBe(403);

  await page.getByRole('button', { name: /Reactivate Bob Cruz/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reactivate' }).click();
  await expect(page.getByText('bob.e2e@example.test was reactivated.')).toBeVisible();
  expect((await bob.get('items')).status).toBe(200);
});

test('administrator verifies a student ID, and frees one used by the wrong person', async ({ signedIn }) => {
  const page = await signedIn(ADMIN);
  await page.goto('/admin?tab=users');
  await page.getByLabel('Find a user').fill('2024000222');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('bob.e2e@example.test')).toBeVisible();
  await expect(page.getByText('alice.e2e@example.test')).toHaveCount(0);

  await page.getByRole('button', { name: /student ID of Bob Cruz/ }).click();
  await page.getByRole('radio', { name: /compared the physical card/ }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('ID verified', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /student ID of Bob Cruz/ }).click();
  await page.getByRole('radio', { name: /Free this number/ }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Student ID 2024000222 is free. Its owner can register now.')).toBeVisible();
  await expect(page.getByText('No matching users')).toBeVisible();
});

test('responses carry request IDs and security headers', async () => {
  const ctx = await request.newContext();
  const raw = await ctx.get(`${API_URL}/api/v1/items`, { headers: { Authorization: `Bearer test:${ALICE}` } });
  expect(raw.status()).toBe(200);
  const headers = raw.headers();
  expect(headers['cache-control']).toBe('no-store');
  expect(headers['x-request-id']).toMatch(/^[a-f0-9]{32}$/);
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  await ctx.dispose();
});
