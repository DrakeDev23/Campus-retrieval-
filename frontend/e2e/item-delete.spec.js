import { ADMIN, ALICE, apiAs, createItem, expect, submitClaimApi, test } from './fixtures.js';

test('an administrator deletes an item from the Items list after confirming', async ({ signedIn }) => {
  const item = await createItem({ title: 'Old Umbrella', category: 'umbrellas' });
  const staff = await signedIn(ADMIN);
  await staff.goto('/browse-found-items');
  const card = staff.getByRole('listitem').filter({ hasText: 'Old Umbrella' });
  await expect(card.getByRole('link', { name: 'Manage Old Umbrella' })).toHaveAttribute('href', `/admin/items/${item.id}`);

  await card.getByRole('button', { name: 'Delete Old Umbrella' }).click();
  await staff.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(card).toBeVisible();

  await card.getByRole('button', { name: 'Delete Old Umbrella' }).click();
  await staff.getByRole('dialog').getByRole('button', { name: 'Delete item' }).click();
  await expect(staff.getByRole('listitem').filter({ hasText: 'Old Umbrella' })).toHaveCount(0);

  const alice = await apiAs(ALICE);
  expect((await alice.get(`items/${item.id}`)).status).toBe(404);
});

test('an item with an open claim is not deleted and the admin is told why', async ({ signedIn }) => {
  const item = await createItem({ title: 'Claimed Calculator', category: 'electronics' });
  await submitClaimApi(ALICE, item.id);
  const staff = await signedIn(ADMIN);
  await staff.goto(`/admin/items/${item.id}`);
  await staff.getByRole('button', { name: 'Delete item Claimed Calculator' }).click();
  await staff.getByRole('dialog').getByRole('button', { name: 'Delete item' }).click();
  await expect(staff.getByRole('dialog').getByRole('alert')).toContainText('open claim');
  const admin = await apiAs(ADMIN);
  expect((await admin.get(`items/${item.id}`)).status).toBe(200);
});

test('deleting from the item page returns to the Items list with a confirmation', async ({ signedIn }) => {
  const item = await createItem({ title: 'Lonely Keychain', category: 'keys' });
  const staff = await signedIn(ADMIN);
  await staff.goto(`/admin/items/${item.id}`);
  await staff.getByRole('button', { name: 'Delete item Lonely Keychain' }).click();
  await staff.getByRole('dialog').getByRole('button', { name: 'Delete item' }).click();
  await expect(staff).toHaveURL(/\/browse-found-items$/);
  await expect(staff.getByText('“Lonely Keychain” was deleted.')).toBeVisible();
});

test('students see no Manage or Delete on item cards', async ({ signedIn }) => {
  await createItem({ title: 'Blue Hoodie', category: 'clothing' });
  const student = await signedIn(ALICE);
  await student.goto('/browse-found-items');
  const card = student.getByRole('listitem').filter({ hasText: 'Blue Hoodie' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: /Delete/ })).toHaveCount(0);
  await expect(card.getByRole('link', { name: /Manage/ })).toHaveCount(0);
});
