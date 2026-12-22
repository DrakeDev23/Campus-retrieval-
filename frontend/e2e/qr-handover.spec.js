import { ADMIN, ALICE, BOB, apiAs, createItem, expect, submitClaimApi, test } from './fixtures.js';

async function approvedClaim(title, claimant = ALICE) {
  const item = await createItem({ title, category: 'electronics' });
  const claim = await submitClaimApi(claimant, item.id, 'Silver case with a dent on the lid and my initials inside.');
  const admin = await apiAs(ADMIN);
  expect((await admin.patch(`claims/${claim.id}/review`, { decision: 'approved' })).status).toBe(200);
  await admin.dispose();
  return { item, claim };
}

const codeOf = async (claimId, who = ALICE) => {
  const api = await apiAs(who);
  const res = await api.get(`claims/${claimId}/handover`);
  await api.dispose();
  return res.body.qr_token;
};

async function sendFromChat(page, claimId) {
  await page.goto(`/messages/${claimId}`);
  await page.getByRole('button', { name: 'Send pickup QR code' }).click();
  await expect(page.getByText('QR code sent in the claim messages.')).toBeVisible();
}

async function lookUp(page, token) {
  await page.goto('/admin?tab=handover');
  const field = page.getByLabel('QR code', { exact: true });
  await field.fill(token);
  await field.press('Enter'); // what a handheld scanner does after the code
}

test('staff send the QR in the conversation, the student shows it, staff scan, check ID and confirm once', async ({ signedIn }) => {
  const { item, claim } = await approvedClaim('Silver Laptop');

  // staff send the code from the claim conversation
  const staff = await signedIn(ADMIN);
  await sendFromChat(staff, claim.id);

  // the student sees it in the conversation and on the claim page
  const student = await signedIn(ALICE);
  await student.goto(`/messages/${claim.id}`);
  const bubble = student.getByTestId('handover-qr-message');
  await expect(bubble.getByRole('img', { name: 'Your pickup QR code' })).toBeVisible();
  await expect(bubble).toContainText('Show it at the desk with your student ID');
  await student.goto(`/claims/${claim.id}`);
  await expect(student.getByRole('heading', { name: 'Pickup QR code' })).toBeVisible();
  await expect(student.getByRole('img', { name: 'Your pickup QR code' }).first()).toBeVisible();

  // the code is not in anything staff or the inbox can read
  const token = await codeOf(claim.id);
  expect(token).toMatch(/^CLF2\./);
  const adminApi = await apiAs(ADMIN);
  const aliceApi = await apiAs(ALICE);
  expect((await adminApi.get(`claims/${claim.id}/handover`)).body.qr_token).toBeNull();
  for (const res of [
    await aliceApi.get(`claims/${claim.id}/messages`),
    await adminApi.get(`claims/${claim.id}/messages`),
    await aliceApi.get('conversations'),
    await aliceApi.get('notifications'),
    await adminApi.get('conversations'),
  ]) {
    expect(res.raw).not.toContain(token);
  }
  expect((await aliceApi.get('conversations')).body.items[0].last_message_preview).toMatch(/pickup QR code is ready/);

  // staff scan: review only, nothing is released
  await lookUp(staff, token);
  const review = staff.getByLabel('Review claim before handover');
  await expect(review).toContainText('Silver Laptop');
  await expect(review).toContainText('Alice Tan');
  await expect(review).toContainText('2024000111');
  await expect(review).toContainText('Nothing has been released yet');
  expect((await adminApi.get(`items/${item.id}`)).body.item_status).toBe('claimed');
  expect((await adminApi.get(`claims/${claim.id}`)).body.claim_status).toBe('approved');

  // the ID check is required
  const confirm = review.getByRole('button', { name: 'Confirm handover' });
  await expect(confirm).toBeDisabled();
  await review.getByRole('checkbox').check();
  await confirm.click();
  await expect(staff.getByText(/Handover of .*Silver Laptop.* confirmed/)).toBeVisible();

  expect((await aliceApi.get(`claims/${claim.id}`)).body.claim_status).toBe('closed');
  expect((await adminApi.get(`items/${item.id}`)).body.item_status).toBe('resolved');

  // the same code cannot be used again
  await lookUp(staff, token);
  await expect(staff.getByRole('alert')).toContainText('already used');
  await expect(staff.getByLabel('Review claim before handover')).toHaveCount(0);

  // the student's conversation keeps the message but no longer shows a code
  await student.goto(`/messages/${claim.id}`);
  await expect(student.getByTestId('handover-qr-message')).toContainText('item was handed over');
  await expect(student.getByRole('img', { name: 'Your pickup QR code' })).toHaveCount(0);
});

test('sending a new QR replaces the old one, and altered or foreign codes are refused', async ({ signedIn }) => {
  const { claim } = await approvedClaim('Gray Backpack');
  const staff = await signedIn(ADMIN);
  await sendFromChat(staff, claim.id);
  const first = await codeOf(claim.id);

  await staff.reload();
  await staff.getByRole('button', { name: 'Send a new QR code' }).click();
  await staff.getByRole('dialog').getByRole('button', { name: 'Send new code' }).click();
  await expect.poll(async () => codeOf(claim.id)).not.toBe(first);
  const second = await codeOf(claim.id);

  // the old code is refused with an explanation
  await lookUp(staff, first);
  await expect(staff.getByRole('alert')).toContainText('replaced or cancelled');

  // altered and made-up codes are refused
  const parts = second.split('.');
  for (const bad of [`${parts[0]}.${parts[1]}.${Number(parts[2]) + 86400}.${parts[3]}`, `${second.slice(0, -2)}xx`, 'CLF2.notarealcode.1893456000.nope', 'hello']) {
    await lookUp(staff, bad);
    await expect(staff.getByRole('alert')).toContainText('not valid');
  }

  // the student's conversation shows one live code and one replaced one
  const student = await signedIn(ALICE);
  await student.goto(`/messages/${claim.id}`);
  const bubbles = student.getByTestId('handover-qr-message');
  await expect(bubbles).toHaveCount(2);
  await expect(bubbles.first()).toContainText('replaced by a newer one');
  await expect(bubbles.last().getByRole('img', { name: 'Your pickup QR code' })).toBeVisible();

  // another student's code does not work for this claim, and Bob cannot read Alice's code at all
  const other = await approvedClaim('Blue Umbrella', BOB);
  const adminApi = await apiAs(ADMIN);
  expect((await adminApi.post(`claims/${other.claim.id}/handover/send`)).status).toBe(201);
  const bobsCode = await codeOf(other.claim.id, BOB);
  const wrongClaim = await adminApi.post(`claims/${claim.id}/handover/confirm`, { token: bobsCode, id_verified: true });
  expect(wrongClaim.status).toBe(400);
  const bobApi = await apiAs(BOB);
  expect((await bobApi.get(`claims/${claim.id}/handover`)).status).toBe(403);
});

test('manual handover is the fallback: it needs the ID check and a reason, and it kills the QR', async ({ signedIn }) => {
  const { item, claim } = await approvedClaim('Green Water Bottle');
  const adminApi = await apiAs(ADMIN);
  expect((await adminApi.post(`claims/${claim.id}/handover/send`)).status).toBe(201);
  const token = await codeOf(claim.id);

  const staff = await signedIn(ADMIN);
  await staff.goto('/admin?tab=handover');
  const card = staff.getByRole('listitem').filter({ hasText: 'Green Water Bottle' });
  await card.getByRole('button', { name: 'Manual handover (no QR)' }).click();
  const dialog = staff.getByRole('dialog');
  const done = dialog.getByRole('button', { name: 'Item handed over' });
  await expect(done).toBeDisabled();
  await dialog.getByLabel(/Reason for manual handover/).fill('Phone screen is cracked');
  await expect(done).toBeDisabled(); // reason alone is not enough
  await dialog.getByRole('checkbox', { name: /physical student ID/ }).check();
  await done.click();
  await expect(staff.getByText(/Handover of .*Green Water Bottle.* confirmed/)).toBeVisible();

  expect((await adminApi.get(`items/${item.id}`)).body.item_status).toBe('resolved');
  const history = (await adminApi.get(`claims/${claim.id}/status-history`)).body;
  expect(history.at(-1).note).toContain('Manual handover');
  expect(history.at(-1).note).toContain('Phone screen is cracked');

  // QR and manual cannot both succeed
  await lookUp(staff, token);
  await expect(staff.getByRole('alert')).toContainText(/replaced or cancelled|already used|not approved/);
  const again = await adminApi.post(`claims/${claim.id}/handover/confirm`, { token, id_verified: true });
  expect(again.status).toBe(409);
});

test('students and the wrong role cannot use the staff side', async ({ signedIn }) => {
  const { claim } = await approvedClaim('Red Scarf');
  const adminApi = await apiAs(ADMIN);
  await adminApi.post(`claims/${claim.id}/handover/send`);
  const token = await codeOf(claim.id);
  const aliceApi = await apiAs(ALICE);
  expect((await aliceApi.post('handover/scan', { token })).status).toBe(403);
  expect((await aliceApi.post(`claims/${claim.id}/handover/confirm`, { token, id_verified: true })).status).toBe(403);
  expect((await aliceApi.post(`claims/${claim.id}/handover/send`)).status).toBe(403);

  const student = await signedIn(ALICE);
  await student.goto('/admin?tab=handover');
  await expect(student.getByLabel('QR code', { exact: true })).toHaveCount(0); // staff-only screen
});

test('the camera scanner starts and loads its decoder from this site, not from a CDN', async ({ signedIn }) => {
  test.setTimeout(60_000);
  const staff = await signedIn(ADMIN);
  await staff.context().grantPermissions(['camera']);
  const requested = [];
  staff.on('request', (request) => requested.push(request.url()));

  await staff.goto('/admin?tab=handover');
  await staff.getByRole('button', { name: 'Scan with camera' }).click();
  await expect(staff.getByTestId('camera-scanner')).toBeVisible();
  await expect(staff.locator('[data-testid="camera-scanner"] video')).toBeVisible();
  await expect.poll(() => requested.some((url) => url.includes('zxing_reader') && url.includes('127.0.0.1')), { timeout: 20_000 }).toBe(true);
  expect(requested.filter((url) => /jsdelivr|unpkg|cdnjs/.test(url))).toEqual([]);

  await staff.getByRole('button', { name: 'Turn camera off' }).click();
  await expect(staff.getByTestId('camera-scanner')).toHaveCount(0);
});
