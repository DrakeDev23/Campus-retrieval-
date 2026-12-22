import { request } from '@playwright/test';
import { API_URL } from '../playwright.config.js';
import { ADMIN, ALICE, PNG, apiAs, expect, test } from './fixtures.js';

const photoFile = (name) => ({ name, mimeType: 'image/png', buffer: PNG });

async function reportWithTwoPhotos(title) {
  const ctx = await request.newContext({ baseURL: `${API_URL}/api/v1/`, extraHTTPHeaders: { Authorization: `Bearer test:${ALICE}` } });
  const res = await ctx.post('reports', {
    multipart: {
      report_type: 'found',
      title,
      description: 'Silver bottle with a dent near the base.',
      location: 'University Library',
      reported_date: '2026-01-10',
      category: 'bottles',
      photo: photoFile('first.png'),
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  const report = await res.json();
  await ctx.dispose();
  const alice = await apiAs(ALICE);
  expect((await alice.upload(`reports/${report.id}/photos`, photoFile('second.png'))).status).toBe(201);
  await alice.dispose();
  return report;
}

const photoCount = async (report, who = ALICE) => {
  const api = await apiAs(who);
  const body = (await api.get(`reports/${report.id}`)).body;
  await api.dispose();
  return body.photos.length;
};

test('an administrator reviewing a pending report can delete a photo, with confirmation', async ({ signedIn }) => {
  const report = await reportWithTwoPhotos('Silver Bottle');
  const staff = await signedIn(ADMIN);
  await staff.goto('/admin?tab=reports');
  await staff.getByRole('button', { name: /Silver Bottle/ }).click(); // open the report from the queue
  const card = staff.getByRole('tabpanel');
  await expect(card.getByRole('list', { name: 'Report photos' }).getByRole('listitem')).toHaveCount(2);

  await card.getByRole('button', { name: 'Delete photo 2 of 2' }).click();
  await staff.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click(); // asks first: cancel keeps it
  expect(await photoCount(report)).toBe(2);

  await card.getByRole('button', { name: 'Delete photo 2 of 2' }).click();
  await staff.getByRole('dialog').getByRole('button', { name: 'Delete photo' }).click();
  await expect(staff.getByRole('dialog')).toHaveCount(0);
  await expect(card.getByRole('list', { name: 'Report photos' }).getByRole('listitem')).toHaveCount(1);
  expect(await photoCount(report)).toBe(1);
});

test('the reporter can delete their own photo, and a decided report keeps its photos', async ({ signedIn }) => {
  const report = await reportWithTwoPhotos('Silver Bottle Two');
  const student = await signedIn(ALICE);
  await student.goto(`/reports/${report.id}`);
  await student.getByRole('button', { name: 'Delete photo 1 of 2' }).click(); // the primary one
  await student.getByRole('dialog').getByRole('button', { name: 'Delete photo' }).click();
  await expect(student.getByRole('list', { name: 'Report photos' }).getByRole('listitem')).toHaveCount(1);

  // A rejected report keeps its photos as the record, and they can no longer be deleted.
  const remaining = (await (await apiAs(ALICE)).get(`reports/${report.id}`)).body.photos;
  const admin = await apiAs(ADMIN);
  expect((await admin.patch(`reports/${report.id}/review`, { decision: 'rejected' })).status).toBe(200);
  await student.reload();
  await expect(student.getByRole('list', { name: 'Report photos' })).toBeVisible();
  await expect(student.getByRole('button', { name: /^Delete photo/ })).toHaveCount(0);
  const refused = await admin.delete(`reports/${report.id}/photos/${remaining[0].id}`);
  expect(refused.status).toBe(409);
});
