import { expect, test, type Page } from './fixtures';

/**
 * The owner's panel through its fixture (/dev/admin): the real components over
 * made-up data in memory. Who may enter and what the server writes are covered
 * by tests/integration/admin-*.test.ts.
 */

const LETTER = 'b0000003';

test('the real panel is not there for a visitor', async ({ page }) => {
  // Without Supabase nobody is signed in, so the address leads to signing in.
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login/u);
  await expect(page.getByText('Boshqaruv')).toHaveCount(0);
});

test('a day in the chart says its number, and the table has them all', async ({ page }, info) => {
  await page.goto('/dev/admin/overview');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const chart = page.getByRole('img').first();
  await expect(chart).toHaveAttribute('aria-label', /30/u);
  if (!info.project.name.startsWith('phone')) {
    const figure = page.getByRole('figure').first();
    const before = await figure.innerText();
    await chart.hover();
    await expect.poll(() => figure.innerText()).not.toBe(before);
  }
  await page.locator('summary').click();
  await expect(page.locator('details').getByRole('row')).toHaveCount(31);
});

test('an account is blocked only after confirming, then unblocked', async ({ page }) => {
  await page.goto('/dev/admin/user');
  await page.getByRole('button', { name: 'Hisobni bloklash' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Leyla Karimova');
  await dialog.getByRole('button', { name: 'Bekor qilish' }).click();
  await expect(page.getByRole('button', { name: 'Blokdan chiqarish' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Hisobni bloklash' }).click();
  await page.getByRole('dialog').getByRole('button').last().click();
  await page.getByRole('button', { name: 'Blokdan chiqarish' }).click();
  await expect(page.getByRole('button', { name: 'Hisobni bloklash' })).toBeVisible();
});

test('a reported link leads to its letter, which is closed and allowed again', async ({ page }) => {
  await page.goto('/dev/admin/letters');
  const find = async (link: string) => {
    await page.getByRole('textbox').fill(link);
    await page.getByRole('textbox').press('Enter');
  };
  await find('salom');
  await expect(page.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');

  await find(`https://maktora.example/letter/${'a'.repeat(43)}`);
  const rows = page.getByRole('row').filter({ hasText: LETTER });
  await expect(rows).toHaveCount(1);
  // The token stays out of the address.
  expect(page.url()).not.toContain('aaaa');

  await rows.getByRole('button').click();
  await page.getByRole('dialog').getByRole('button').last().click();
  await expect(rows).toContainText('Maktora yopgan');
  await rows.getByRole('button').click();
  await expect(rows).not.toContainText('Maktora yopgan');
});

test('the accounts search is a plain address', async ({ page }) => {
  await page.goto('/dev/admin/users?q=leyla');
  await expect(page.getByRole('searchbox')).toHaveValue('leyla');
  await expect(rowsOf(page)).toHaveCount(1);
});

const rowsOf = (page: Page) => page.getByRole('row').filter({ has: page.getByRole('cell') });
