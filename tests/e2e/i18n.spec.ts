import { expect, test } from './fixtures';

// Simulate an English-language browser: Maktora must still start in Uzbek.
test.use({ locale: 'en-US' });

test('defaults to Uzbek regardless of the browser language', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('oddiy xabarga sig‘maydi.');
  await expect(page).toHaveURL(/\/$/);
});

test('switches to English and back, and remembers the choice', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('link', { name: 'English' }).first().click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('more than a message.');
  await expect(page.getByRole('link', { name: 'Write a letter' }).first()).toBeVisible();

  // The choice is remembered: visiting the root now lands on English.
  await page.goto('/');
  await expect(page).toHaveURL(/\/en$/);

  await page.getByRole('link', { name: 'O‘zbekcha' }).first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
  await expect(page.getByRole('link', { name: 'Xat yozish' }).first()).toBeVisible();

  // …and Uzbek is remembered too.
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
});

test('keeps the current page when switching language', async ({ page }) => {
  await page.goto('/en/dev/components');
  await page.getByRole('link', { name: 'O‘zbekcha' }).first().click();
  await expect(page).toHaveURL(/\/dev\/components$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'uz');
});

test('marks the current language for assistive tech', async ({ page }) => {
  await page.goto('/en');
  const switcher = page.getByRole('navigation', { name: 'Choose language' }).first();
  await expect(switcher.getByRole('link', { name: 'English' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(switcher.getByRole('link', { name: 'O‘zbekcha' })).toHaveAttribute('lang', 'uz');
});

for (const path of ['/', '/en', '/dev/components', '/en/dev/components', '/missing']) {
  test(`ships the Maktora brand only (${path})`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(/Maktora/);
    const html = await page.content();
    expect(html).not.toMatch(/secret\s*link/i);
  });
}
