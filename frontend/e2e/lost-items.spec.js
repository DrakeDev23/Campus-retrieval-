import { ADMIN, ALICE, BOB, apiAs, createItem, createLostItemApi, expect, test } from './fixtures.js';

const REPORT_TITLE = 'Navy Backpack';
const IDENTIFYING_DETAILS = 'Keychain shaped like a fox inside the front pocket.';
const OWNER_MESSAGE = 'I left it near the library entrance.';
const ADMIN_MESSAGE = 'Please come to the desk with your student ID.';
const VERIFICATION_NOTE = 'Student ID checked at the desk';

test('student creates a lost item; others see only public details and cannot modify it', async ({ signedIn }) => {
  const student = await signedIn(ALICE);
  await student.goto('/lost-items');
  await student.getByRole('link', { name: 'Report Lost Item' }).first().click();
  await expect(student).toHaveURL(/\/lost-items\/new$/);

  await student.getByLabel(/Item name/).fill(REPORT_TITLE);
  await student.getByLabel(/Category/).selectOption('bags');
  await student.getByLabel(/Description/).fill('Navy backpack with a red zipper pull.');
  await student.getByLabel(/Last known location/).fill('University Library, 2nd floor');
  await student.getByLabel(/Date lost/).fill('2026-01-10');
  await student.getByLabel(/Additional identifying details/).fill(IDENTIFYING_DETAILS);
  await student.getByRole('button', { name: 'Submit report' }).click();

  await expect(student).toHaveURL(/\/lost-items\/[0-9a-f-]{36}$/);
  const reportId = new URL(student.url()).pathname.split('/').pop();
  await expect(student.getByRole('heading', { name: REPORT_TITLE })).toBeVisible();
  await expect(student.getByRole('status', { name: 'Status: Open' })).toBeVisible();
  await expect(student.getByText(IDENTIFYING_DETAILS)).toBeVisible();
  await expect(student.getByRole('heading', { name: 'Messages with campus staff' })).toBeVisible();

  await student.getByPlaceholder('Write a message...').fill(OWNER_MESSAGE);
  await student.getByRole('button', { name: 'Send' }).click();
  await expect(student.getByText(OWNER_MESSAGE).first()).toBeVisible();

  const other = await signedIn(BOB);
  await other.goto('/lost-items');
  const card = other.getByRole('listitem').filter({ has: other.getByRole('heading', { name: REPORT_TITLE, exact: true }) });
  await expect(card).toBeVisible();
  await expect(card.getByRole('link', { name: `View Details for ${REPORT_TITLE}` })).toBeVisible();
  await expect(card.getByRole('link', { name: /Claim Item/ })).toHaveCount(0);

  await card.getByRole('link', { name: `View Details for ${REPORT_TITLE}` }).click();
  await expect(other).toHaveURL(new RegExp(`/lost-items/${reportId}$`));
  await expect(other.getByRole('heading', { name: REPORT_TITLE })).toBeVisible();
  await expect(other.getByText(IDENTIFYING_DETAILS)).toHaveCount(0);
  await expect(other.getByText(OWNER_MESSAGE)).toHaveCount(0);
  await expect(other.getByRole('link', { name: /Claim Item/ })).toHaveCount(0);
  await expect(other.getByText('Think you found this?')).toBeVisible();

  const bobApi = await apiAs(BOB);
  const publicView = await bobApi.get(`lost-items/${reportId}`);
  expect(publicView.status).toBe(200);
  expect(publicView.raw).not.toContain(IDENTIFYING_DETAILS);
  expect(publicView.body.identifying_details).toBeUndefined();

  const adminApi = await apiAs(ADMIN);
  const anonApi = await apiAs(null);
  expect((await bobApi.patch(`lost-items/${reportId}`, { title: 'Hijacked' })).status).toBe(403);
  expect((await bobApi.patch(`lost-items/${reportId}/close`, {})).status).toBe(403);
  expect((await bobApi.post(`lost-items/${reportId}/messages`, { content: 'spy' })).status).toBe(403);
  expect((await bobApi.patch(`lost-items/${reportId}/status`, { status: 'closed' })).status).toBe(403);
  expect((await adminApi.patch(`lost-items/${reportId}`, { title: 'Staff edit' })).status).toBe(403);
  expect((await anonApi.patch(`lost-items/${reportId}`, { title: 'Anonymous edit' })).status).toBe(401);
  expect((await bobApi.get(`lost-items/${reportId}`)).body.title).toBe(REPORT_TITLE);
  await bobApi.dispose();
  await adminApi.dispose();
  await anonApi.dispose();

  await student.goto('/my-reports');
  await student.getByRole('button', { name: /^Lost reports/ }).click();
  await expect(student.getByRole('heading', { name: 'Lost item reports' })).toBeVisible();
  await expect(student.getByRole('link', { name: REPORT_TITLE, exact: true })).toBeVisible();
});

test('admin matches a found item, messages the owner, and marks a report recovered with a private note', async ({ signedIn }) => {
  await createItem({
    title: 'Found navy backpack',
    category: 'bags',
    description: 'Navy backpack with a red zipper pull found in the library.',
    location_found_or_lost: 'University Library',
  });
  const report = await createLostItemApi(ALICE);

  const admin = await signedIn(ADMIN);
  await admin.goto('/admin/lost-items');
  await admin.getByRole('link', { name: `Open report ${REPORT_TITLE}` }).click();
  await expect(admin).toHaveURL(new RegExp(`/admin/lost-items/${report.id}$`));
  await expect(admin.getByRole('heading', { name: REPORT_TITLE })).toBeVisible();
  await expect(admin.getByText('alice.e2e@example.test')).toBeVisible();
  await expect(admin.getByText(IDENTIFYING_DETAILS)).toBeVisible();

  await admin.getByPlaceholder('Write a message...').fill(ADMIN_MESSAGE);
  await admin.getByRole('button', { name: 'Send' }).click();
  await expect(admin.getByText(ADMIN_MESSAGE).first()).toBeVisible();

  const matchRadio = admin.getByRole('radio', { name: /Found navy backpack/ });
  await expect(matchRadio).toBeVisible();
  await matchRadio.check();
  await admin.getByRole('button', { name: 'Mark as potential match' }).click();
  await expect(admin.getByText('Marked as a potential match. The student was notified.')).toBeVisible();
  await expect(admin.getByRole('heading', { name: 'Possible match' })).toBeVisible();
  await expect(admin.getByRole('status', { name: 'Status: Potential match' })).toBeVisible();

  await admin.getByLabel(/Note \(required to mark as recovered\)/).fill(VERIFICATION_NOTE);
  await admin.getByRole('button', { name: 'Mark as recovered' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Mark recovered' }).click();
  await expect(admin.getByText('Marked as recovered.')).toBeVisible();
  await expect(admin.getByRole('status', { name: 'Status: Recovered' })).toBeVisible();
  await expect(admin.getByText('This report is recovered. It is final and read-only.')).toBeVisible();

  const student = await signedIn(ALICE);
  await student.goto(`/lost-items/${report.id}`);
  await expect(student.getByRole('heading', { name: REPORT_TITLE })).toBeVisible();
  await expect(student.getByRole('status', { name: 'Status: Recovered' })).toBeVisible();
  await expect(student.getByText(ADMIN_MESSAGE).first()).toBeVisible();
  await expect(student.getByText(VERIFICATION_NOTE)).toHaveCount(0);

  const aliceApi = await apiAs(ALICE);
  const ownerView = await aliceApi.get(`lost-items/${report.id}`);
  expect(ownerView.body.status).toBe('recovered');
  expect(ownerView.raw).not.toContain(VERIFICATION_NOTE);
  await aliceApi.dispose();
});
