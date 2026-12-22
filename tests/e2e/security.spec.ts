import { expect, test } from './fixtures';

/**
 * Security headers on real responses, and that the Content-Security-Policy
 * blocks nothing the pages need (any violation is reported on the console).
 */

const PAGES = [
  '/',
  '/en/pricing',
  '/templates/oq-ahd',
  '/login',
  '/letter/sample',
  '/dev/letter/password',
  '/dev/studio/letter',
  '/dev/dashboard/all',
  '/dev/dashboard/privacy',
  '/dev/admin/overview',
  '/dev/admin/letters',
];

for (const path of PAGES) {
  test(`${path}: the policy blocks nothing the page needs`, async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (message) => {
      if (/Content Security Policy|Content-Security-Policy/iu.test(message.text()))
        violations.push(message.text());
    });
    page.on('pageerror', (error) => violations.push(error.message));
    const response = await page.goto(path);
    expect(response?.headers()['content-security-policy']).toContain("object-src 'none'");
    await page.waitForLoadState('networkidle');
    expect(violations).toEqual([]);
  });
}

test('pages with people’s words carry a fresh nonce; static pages do not', async ({ request }) => {
  const nonceOf = (csp: string | undefined) => /'nonce-([^']+)'/u.exec(csp ?? '')?.[1] ?? null;
  const a = await request.get('/letter/sample');
  const b = await request.get('/letter/sample');
  const first = nonceOf(a.headers()['content-security-policy']);
  expect(first).not.toBeNull();
  expect(nonceOf(b.headers()['content-security-policy'])).not.toBe(first);
  expect(a.headers()['content-security-policy']).toContain("'strict-dynamic'");
  expect(await a.text()).toContain(`nonce="${first}"`);

  const home = await request.get('/');
  expect(nonceOf(home.headers()['content-security-policy'])).toBeNull();
});

test('baseline headers on every page', async ({ request }) => {
  const response = await request.get('/');
  const headers = response.headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['strict-transport-security']).toContain('max-age=');
  expect(headers['x-powered-by']).toBeUndefined();
});

test('only the Mini App entry may be framed, and only by Telegram Web', async ({ request }) => {
  for (const path of ['/tg', '/en/tg']) {
    const headers = (await request.get(path)).headers();
    expect(headers['x-frame-options']).toBeUndefined();
    expect(headers['content-security-policy']).toContain(
      "frame-ancestors 'self' https://web.telegram.org",
    );
  }
  for (const path of ['/', '/login', '/tg/other', '/letter/sample']) {
    const headers = (await request.get(path)).headers();
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  }
});

test('the Mini App entry, opened outside Telegram, points to the desk', async ({ page }) => {
  await page.goto('/tg');
  await expect(page.getByText(/Telegram ichida/u)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kabinetga o‘tish' })).toBeVisible();
});

test('robots.txt keeps crawlers out of everything private', async ({ request }) => {
  const body = await (await request.get('/robots.txt')).text();
  for (const path of [
    '/letter/',
    '/en/letter/',
    '/create',
    '/dashboard',
    '/settings',
    '/api/',
    '/dev/',
  ]) {
    expect(body).toContain(`Disallow: ${path}`);
  }
  expect(body).toMatch(/Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/u);
});

test('the sitemap lists public pages in both languages, and nothing private', async ({
  request,
}) => {
  const body = await (await request.get('/sitemap.xml')).text();
  expect(body).toMatch(/<loc>[^<]+\/templates<\/loc>/u);
  expect(body).toMatch(/hreflang="en" href="[^"]+\/en\/pricing"/u);
  for (const path of ['/letter', '/create', '/dashboard', '/settings', '/dev']) {
    expect(body).not.toContain(`${path}`);
  }
});
