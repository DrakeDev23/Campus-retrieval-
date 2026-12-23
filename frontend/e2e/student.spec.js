import { ADMIN, ALICE, BOB, PNG, apiAs, createItem, createLostItemApi, expect, submitClaimApi, test } from './fixtures.js';

test('signed-out visitors can browse catalogs and item details, but claiming or reporting sends them to sign in', async ({ page }) => {
  const item = await createItem({ title: 'Black Smartphone' });
  const lost = await createLostItemApi(ALICE, { title: 'Navy Backpack' });
  const anon = await apiAs(null);
  expect((await anon.get('items')).status).toBe(200);
  expect((await anon.get('lost-items')).status).toBe(200);
  await anon.dispose();

  await page.goto('/');
  await page.getByRole('button', { name: 'Browse Item Catalog' }).click();
  await expect(page).toHaveURL(/\/catalog$/);
  await expect(page.getByRole('link', { name: 'Back to Home' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Browse Lost Items Catalog' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Browse Found Items Catalog' })).toBeVisible();

  await page.getByRole('link', { name: 'Browse Lost Items Catalog' }).click();
  await expect(page).toHaveURL(/\/lost-items$/);
  await expect(page.getByRole('heading', { name: 'Lost items' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Navy Backpack' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to catalog' }).click();
  await expect(page).toHaveURL(/\/catalog$/);

  await page.goto(`/lost-items/${lost.id}`);
  await expect(page.getByRole('heading', { name: 'Navy Backpack' })).toBeVisible();
  await expect(page.getByText('Your session has expired')).toHaveCount(0);
  await page.getByRole('link', { name: 'Report a found item' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(() => page.evaluate(() => window.history.state?.usr?.from)).toBe('/reports/new?type=found');
  await expect(page.getByRole('link', { name: 'Back to Lost Items Catalog' })).toHaveAttribute('href', '/lost-items');
  await page.getByRole('link', { name: 'Back to Lost Items Catalog' }).click();
  await expect(page).toHaveURL(/\/lost-items$/);

  await page.goto('/catalog');
  await page.getByRole('link', { name: 'Browse Found Items Catalog' }).click();
  await expect(page).toHaveURL(/\/browse-found-items$/);
  await expect(page.getByRole('link', { name: 'Back to catalog' })).toHaveAttribute('href', '/catalog');
  await page.getByRole('link').filter({ has: page.getByRole('heading', { name: 'Black Smartphone', exact: true }) }).click();
  await expect(page).toHaveURL(new RegExp(`/browse-found-items/${item.id}$`));
  await expect(page.getByRole('heading', { name: 'Black Smartphone' })).toBeVisible();
  await expect(page.getByText('Your session has expired')).toHaveCount(0);

  await page.getByRole('link', { name: 'Claim Item' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(() => page.evaluate(() => window.history.state?.usr?.from)).toBe(`/browse-found-items/${item.id}/claim`);
  await expect(page.getByRole('link', { name: 'Back to Found Items Catalog' })).toHaveAttribute('href', '/browse-found-items');
  await page.getByRole('link', { name: 'Back to Found Items Catalog' }).click();
  await expect(page).toHaveURL(/\/browse-found-items$/);
});

test('student searches, opens an item, submits and withdraws a claim', async ({ signedIn }) => {
  await createItem({ title: 'Black Smartphone' });
  await createItem({ title: 'Blue Hydro Flask', category: 'bottles' });
  const page = await signedIn(ALICE);

  await page.goto('/browse-found-items');
  await page.getByRole('searchbox').first().fill('smartphone');
  await page.keyboard.press('Enter');
  const smartphoneCard = page.getByRole('link').filter({ has: page.getByRole('heading', { name: 'Black Smartphone', exact: true }) });
  await expect(smartphoneCard).toBeVisible();
  await expect(page.getByRole('link', { name: /Blue Hydro Flask/ })).toHaveCount(0);

  await smartphoneCard.click();
  await page.getByRole('link', { name: 'Claim Item' }).click();
  await page.getByLabel(/Why is this yours/).fill('It has my initials scratched under the case.');
  await page.getByRole('button', { name: 'Submit claim' }).click();
  await expect(page).toHaveURL(/\/claims\/[0-9a-f-]{36}/);
  const claimUrl = page.url();

  await page.goto('/browse-found-items');
  await expect(page.getByRole('button', { name: 'Claim submitted: Black Smartphone' })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Claim Item: Black Smartphone' })).toHaveCount(0);

  await page.goto(claimUrl);
  await page.getByRole('button', { name: 'Withdraw claim' }).click();
  await page
    .getByRole('button', { name: /^Withdraw/ })
    .last()
    .click();
  await expect(page.getByText('Claim withdrawn.')).toBeVisible();
  await expect(page.getByRole('note')).toContainText('new messages cannot be sent');

  await page.goto('/browse-found-items');
  await expect(page.getByRole('link', { name: 'Claim Item: Black Smartphone' })).toBeVisible();
});

test('claim form validates the message before calling the server', async ({ signedIn }) => {
  const item = await createItem();
  const page = await signedIn(ALICE);
  await page.goto(`/browse-found-items/${item.id}/claim`);
  await page.getByLabel(/Why is this yours/).fill('short');
  await page.getByRole('button', { name: 'Submit claim' }).click();
  await expect(page.getByText('Write at least 10 characters.')).toBeVisible();
  const api = await apiAs(ALICE);
  expect((await api.get('users/me/claims')).body.total).toBe(0);
});

test('ID and wallet items: no photos and masked numbers for students, full view for staff', async ({ signedIn }) => {
  const item = await createItem({ title: 'Student ID 2024009999', category: 'ids_wallets', description: 'Card number 2024009999.' });
  const admin = await apiAs(ADMIN);
  expect((await admin.upload(`items/${item.id}/photos`, { name: 'id.png', mimeType: 'image/png', buffer: PNG })).status).toBe(201);

  const student = await apiAs(ALICE);
  const detail = (await student.get(`items/${item.id}`)).body;
  expect(detail.primary_photo).toBeNull();
  expect(detail.description).toBe('Card number [hidden].');
  expect((await student.get(`items/${item.id}/photos`)).body).toEqual([]);
  expect((await admin.get(`items/${item.id}`)).body.primary_photo).not.toBeNull();

  const page = await signedIn(ALICE);
  await page.goto(`/browse-found-items/${item.id}`);
  await expect(page.getByRole('note')).toContainText('Privacy Shield');
  // Only the page content: the sidebar always shows the signed-in student's own avatar, which is not an item photo.
  await expect(page.getByRole('main').getByRole('img')).toHaveCount(0);
  await expect(page.getByText('2024009999')).toHaveCount(0);
});

test('students cannot use the admin portal or admin APIs, or read other students claims', async ({ signedIn }) => {
  const item = await createItem();
  const aliceClaim = await submitClaimApi(ALICE, item.id);
  const bob = await apiAs(BOB);
  for (const path of ['users', 'reports', `items/${item.id}/claims`]) expect((await bob.get(path)).status, path).toBe(403);
  for (const path of [`claims/${aliceClaim.id}`, `claims/${aliceClaim.id}/messages`, `claims/${aliceClaim.id}/status-history`]) {
    expect((await bob.get(path)).status, path).toBe(403);
  }
  expect((await bob.post(`claims/${aliceClaim.id}/messages`, { content: 'hi' })).status).toBe(403);

  const page = await signedIn(BOB);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Access restricted' })).toBeVisible();
  await page.goto(`/claims/${aliceClaim.id}`);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText(aliceClaim.claim_message)).toHaveCount(0);
});

test('student deletes their account and is signed out', async ({ signedIn }) => {
  const page = await signedIn(ALICE);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click();
  await expect(page).toHaveURL(/\/login/);
  const api = await apiAs(ALICE);
  expect((await api.get('auth/me')).status).toBe(403);
});
