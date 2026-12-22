import { expect, test } from './fixtures';

/**
 * Account routes without a session. The test server runs with no Supabase
 * project configured, so these prove the guards and the honest fallbacks; the
 * full sign-up → confirm → desk journey needs the dev project (see README).
 */

test.describe('protected pages', () => {
  test('send anonymous visitors to sign-in and remember where they were going', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Xush kelibsiz.');

    await page.goto('/en/letters/drafts?x=1');
    await expect(page).toHaveURL(/\/en\/login\?next=%2Fen%2Fletters%2Fdrafts%3Fx%3D1$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome back.');
  });

  test('do not trust a forged session cookie', async ({ page, context, baseURL }) => {
    await context.addCookies([
      { name: 'sb-forged-auth-token', value: 'not-a-real-session', url: baseURL! },
    ]);
    // The cookie gets past the proxy shortcut; the page itself verifies and refuses.
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });

  test('keep `next` when switching between sign-in and registration', async ({ page }) => {
    await page.goto('/login?next=%2Fcreate');
    await page
      .getByRole('navigation', { name: 'Hisob' })
      .getByRole('link', { name: 'Hisob ochish' })
      .click();
    await expect(page).toHaveURL(/\/register\?next=%2Fcreate$/);
  });

  test('ignore an off-site `next`', async ({ page }) => {
    await page.goto('/login?next=https%3A%2F%2Fevil.example');
    const href = await page
      .getByRole('navigation', { name: 'Hisob' })
      .getByRole('link', { name: 'Hisob ochish' })
      .getAttribute('href');
    expect(href).toBe('/register');
  });
});

test.describe('email links', () => {
  test('a broken or expired link lands on sign-in with an explanation', async ({ page }) => {
    await page.goto('/api/auth/confirm?token_hash=nope&type=signup&next=%2Fen%2Fdashboard');
    await expect(page).toHaveURL(/\/en\/login\?error=link$/);
    await expect(
      page.getByRole('alert').filter({ hasText: 'This link has expired' }),
    ).toBeVisible();
  });

  test('the confirm route never redirects off-site', async ({ request }) => {
    const response = await request.get('/api/auth/confirm?next=https%3A%2F%2Fevil.example', {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toMatch(/^(https?:\/\/[^/]+)?\/login\?error=link$/);
  });

  test('the reset page without a reset session offers a new link instead of a form', async ({
    page,
  }) => {
    await page.goto('/reset-password');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Havolaning muddati tugagan.');
    await expect(page.getByRole('link', { name: 'Yangi havola so‘rash' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });
});

test.describe('Send Email Hook endpoint', () => {
  test('refuses every call while no hook secret is configured', async ({ request }) => {
    const response = await request.post('/api/auth/email-hook', {
      data: { user: {}, email_data: {} },
    });
    expect(response.status()).toBe(503);
  });
});

test('social sign-in buttons stay hidden until a provider is configured', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /Google|Apple/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Telegram/ })).toHaveCount(0);
  // Without the bot, the Telegram page sends people back to sign-in.
  await page.goto('/login/telegram');
  await expect(page).toHaveURL(/\/login$/);
});
