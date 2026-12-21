import { ADMIN, ALICE, apiAs, createItem, expect, submitClaimApi, test } from './fixtures.js';

async function approvedClaim(title) {
  const item = await createItem({ title, category: 'keys' });
  const claim = await submitClaimApi(ALICE, item.id, 'Three keys on a red ring with a bottle opener.');
  const admin = await apiAs(ADMIN);
  expect((await admin.patch(`claims/${claim.id}/review`, { decision: 'approved' })).status).toBe(200);
  await admin.dispose();
  return { item, claim };
}

const wrongPin = (pin) => (pin === '000000' ? '111111' : '000000');

test('student generates the PIN once, staff verify it and the handover completes', async ({ signedIn }) => {
  const { item, claim } = await approvedClaim('Red Key Ring');

  const student = await signedIn(ALICE);
  await student.goto(`/claims/${claim.id}`);
  await expect(student.getByRole('heading', { name: 'Pickup PIN' })).toBeVisible();
  await expect(student.getByTestId('pickup-pin')).toHaveCount(0);
  await student.getByRole('button', { name: 'Show my pickup PIN' }).click();
  const shown = await student.getByTestId('pickup-pin').innerText();
  const pin = shown.replace(/\s/g, '');
  expect(pin).toMatch(/^\d{6}$/);
  await expect(student.getByText(/shown only once/)).toBeVisible();

  // The PIN is not retrievable afterwards: a reload shows no PIN and no API returns it.
  await student.reload();
  await expect(student.getByTestId('pickup-pin')).toHaveCount(0);
  await expect(student.getByText(/cannot be shown again/)).toBeVisible();
  const aliceApi = await apiAs(ALICE);
  expect((await aliceApi.get(`claims/${claim.id}/pickup-pin`)).raw).not.toContain(pin);

  const staff = await signedIn(ADMIN);
  await staff.goto('/admin?tab=handover');
  const card = staff.getByRole('listitem').filter({ hasText: 'Red Key Ring' });
  const field = card.getByLabel(/pickup PIN/);
  const verify = card.getByRole('button', { name: /Verify PIN/ });

  await field.fill(wrongPin(pin));
  await verify.click();
  await expect(card.getByText(/Incorrect PIN\. 4 attempts left/)).toBeVisible();

  await field.fill(pin);
  await verify.click();
  await expect(staff.getByText(/Handover of .* confirmed/)).toBeVisible();

  expect((await aliceApi.get(`claims/${claim.id}`)).body.claim_status).toBe('closed');
  expect((await aliceApi.get(`items/${item.id}`)).status).toBe(404); // resolved items leave the student catalog
  await student.goto(`/claims/${claim.id}`);
  await expect(student.getByText(/Item handed over on/)).toBeVisible();

  const reuse = await (await apiAs(ADMIN)).post(`claims/${claim.id}/pickup-pin/verify`, { pin });
  expect(reuse.status).toBe(409);
});

test('five wrong PINs lock verification for 30 seconds, then the correct PIN works', async ({ signedIn }) => {
  test.setTimeout(90_000);
  const { claim } = await approvedClaim('Locked Key Ring');
  const aliceApi = await apiAs(ALICE);
  const pin = (await aliceApi.post(`claims/${claim.id}/pickup-pin`)).body.pin;

  const staff = await signedIn(ADMIN);
  await staff.goto('/admin?tab=handover');
  const card = staff.getByRole('listitem').filter({ hasText: 'Locked Key Ring' });
  const field = card.getByLabel(/pickup PIN/);
  const verify = card.getByRole('button', { name: /Verify PIN/ });

  for (let attempt = 0; attempt < 5; attempt += 1) {
    await field.fill(wrongPin(pin));
    await verify.click();
    if (attempt < 4) await expect(card.getByText(/Incorrect PIN/)).toBeVisible();
    await expect(field).toHaveValue('');
  }
  await expect(card.getByText(/Locked for \d+ more second/)).toBeVisible();
  await expect(field).toBeDisabled();
  await expect(verify).toBeDisabled();

  // Even the correct PIN is refused by the backend during the lockout.
  const refused = await (await apiAs(ADMIN)).post(`claims/${claim.id}/pickup-pin/verify`, { pin });
  expect(refused.status).toBe(429);

  await expect(field).toBeEnabled({ timeout: 40_000 });
  await field.fill(pin);
  await verify.click();
  await expect(staff.getByText(/Handover of .* confirmed/)).toBeVisible();
});

test('a student cannot use the staff endpoint and staff cannot generate a PIN', async () => {
  const { claim } = await approvedClaim('Role Check Keys');
  const alice = await apiAs(ALICE);
  const pin = (await alice.post(`claims/${claim.id}/pickup-pin`)).body.pin;
  expect((await alice.post(`claims/${claim.id}/pickup-pin/verify`, { pin })).status).toBe(403);
  expect((await (await apiAs(ADMIN)).post(`claims/${claim.id}/pickup-pin`)).status).toBe(403);
});
