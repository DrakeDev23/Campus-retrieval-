import { ADMIN, ALICE, PNG, apiAs, createItem, createLostItemApi, expect, submitClaimApi, test } from './fixtures.js';

const VIEWPORTS = [
  { width: 320, height: 568 }, // iPhone SE (1st generation), the narrowest in use
  { width: 360, height: 800 }, // common Android
  { width: 390, height: 844 }, // iPhone 12 to 15
  { width: 430, height: 932 }, // iPhone Pro Max
  { width: 768, height: 1024 }, // tablet, still without the sidebar
];
const LONG = 'Averyveryverylongunbrokenmodelname1234 with a long description of the thing';

async function seed() {
  const item = await createItem({ title: LONG, location_found_or_lost: 'University Library, second floor, near the printers' });
  const lost = await createLostItemApi(ALICE, { title: LONG });
  const claim = await submitClaimApi(ALICE, item.id);
  const alice = await apiAs(ALICE);
  const report = await alice.postForm('reports', {
    report_type: 'found',
    title: LONG,
    description: 'Found it on a bench.',
    location: 'Gym',
    reported_date: '2026-01-10',
    photo: { name: 'a.png', mimeType: 'image/png', buffer: PNG },
  });
  expect(report.status, report.raw).toBe(201);
  await alice.dispose();
  return { item, lost, claim, report: report.body };
}

/** Checks one page at one size. Returns problems instead of failing at once, so a run lists every broken page. */
async function problemsOn(page, path, { width, height }) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /loading|searching/i })).toHaveCount(0);
  return page.evaluate(
    ({ where }) => {
      const problems = [];
      const nav = document.querySelector('nav[aria-label="Main"].fixed');
      if (!nav || getComputedStyle(nav).display === 'none') return [`${where}: no bottom navigation`];
      if (document.documentElement.scrollWidth > window.innerWidth) problems.push(`${where}: ${document.documentElement.scrollWidth}px wide`);
      for (const el of nav.querySelectorAll('a, button')) {
        const box = el.getBoundingClientRect();
        if (box.height < 44 || box.width < 44) problems.push(`${where}: navigation target ${el.textContent} is ${box.width}x${box.height}`);
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
      const end = document.querySelector('main').lastElementChild.getBoundingClientRect().bottom;
      if (end > nav.getBoundingClientRect().top) problems.push(`${where}: the navigation covers the end of the page`);
      for (const el of document.querySelectorAll('main button, main a[class*="rounded-lg"]')) {
        const box = el.getBoundingClientRect();
        if (box.width && box.height < 43.5) problems.push(`${where}: "${el.textContent.trim()}" is only ${Math.round(box.height)}px high`);
      }
      return problems;
    },
    { where: `${path} at ${width}x${height}` },
  );
}

test('student pages fit every mobile size, above the bottom navigation', async ({ signedIn }) => {
  test.setTimeout(120_000);
  const { item, lost, claim, report } = await seed();
  const page = await signedIn(ALICE);
  const paths = ['/dashboard', '/browse-found-items', `/browse-found-items/${item.id}`, '/lost-items', `/lost-items/${lost.id}`, '/lost-items/new', '/reports/new', `/reports/${report.id}`, '/my-reports', `/claims/${claim.id}`, '/messages', `/messages/${claim.id}`, '/settings'];
  const problems = [];
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    for (const path of paths) problems.push(...(await problemsOn(page, path, viewport)));
  }
  expect(problems).toEqual([]);
});

test('administrator pages fit every mobile size, above the bottom navigation', async ({ signedIn }) => {
  test.setTimeout(120_000);
  const { item, lost, claim } = await seed();
  const page = await signedIn(ADMIN);
  const paths = ['/admin?tab=reports', '/admin?tab=claims', '/admin?tab=handover', '/admin?tab=catalog', '/admin?tab=users', '/browse-found-items', '/admin/lost-items', `/admin/lost-items/${lost.id}`, '/admin/items/new', `/admin/items/${item.id}`, `/admin/items/${item.id}/claims`, `/claims/${claim.id}`, '/admin/administrators', '/settings'];
  const problems = [];
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    for (const path of paths) problems.push(...(await problemsOn(page, path, viewport)));
  }
  expect(problems).toEqual([]);
});

test('the bottom navigation reaches every page and signs out; the sidebar stays on desktop', async ({ signedIn }) => {
  const page = await signedIn(ALICE);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav).toHaveCount(1); // the sidebar is hidden
  await nav.getByRole('link', { name: 'Found items' }).click();
  await expect(page).toHaveURL(/browse-found-items/);
  await expect(nav.getByRole('link', { name: 'Found items' })).toHaveAttribute('aria-current', 'page');

  await nav.getByRole('button', { name: 'More' }).click();
  const sheet = page.getByRole('dialog', { name: 'More' });
  await sheet.getByRole('link', { name: 'My reports' }).click();
  await expect(page).toHaveURL(/my-reports/);
  await expect(sheet).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Settings' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await nav.getByRole('button', { name: 'More' }).click();
  await sheet.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog', { name: 'Sign out?' }).getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login|\/$/);
});

test('a double click and a repeated submission create one report', async ({ signedIn }) => {
  const page = await signedIn(ALICE);
  const fill = async () => {
    await page.goto('/reports/new');
    await page.getByLabel(/title|what did you find/i).first().fill('Red scarf');
    await page.getByLabel(/description/i).first().fill('Red wool scarf');
    await page.getByLabel(/where|location/i).first().fill('Gym');
  };
  await fill();
  await page.getByRole('button', { name: 'Submit report' }).dblclick();
  await expect(page).toHaveURL(/\/reports\/[0-9a-f-]{36}/);
  const first = page.url();
  await fill();
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByText('You had already submitted this report')).toBeVisible();
  expect(page.url()).toBe(first);
  const alice = await apiAs(ALICE);
  expect((await alice.get('users/me/reports')).body.total).toBe(1);
  await alice.dispose();
});
