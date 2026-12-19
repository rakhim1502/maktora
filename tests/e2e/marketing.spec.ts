import { expect, test } from './fixtures';

/**
 * Behaviour of the Phase 2 marketing and account pages. Layout, touch targets
 * and accessibility for the same pages are covered in responsive.spec.ts.
 */

test.describe('template collection', () => {
  test('filters by occasion, shows the empty state, and recovers', async ({ page }) => {
    await page.goto('/templates');
    const grid = page.locator('main ul').filter({ has: page.locator('a[href*="/templates/"]') });
    const cards = grid.locator('a[href*="/templates/"]');
    await expect(cards).toHaveCount(8);

    const filters = page.getByRole('group', { name: 'Munosabat bo‘yicha saralash' });
    await filters.getByRole('button', { name: 'Tug‘ilgan kun' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'ta shablon' })).toHaveText(
      '1 ta shablon',
    );
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Atirgul albomi');

    await filters.getByRole('button', { name: 'Sovchilik' }).click();
    await expect(page.getByText('Sovchilik uchun hali hech narsa yo‘q.')).toBeVisible();
    await page.getByRole('button', { name: 'Barcha shablonlarni ko‘rsatish' }).click();
    await expect(cards).toHaveCount(8);
  });

  test('sorts A–Z', async ({ page }) => {
    await page.goto('/en/templates');
    await page.getByLabel('Sort').selectOption('alpha');
    const names = await page
      .locator('main a[href*="/templates/"] [data-template-name]')
      .allTextContents()
      .then((all) => all.map((name) => name.trim()));
    expect(names.length).toBeGreaterThan(1);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
  });

  test('a template card opens its detail page', async ({ page }) => {
    await page.goto('/templates');
    await page.locator('main a[href$="/templates/nokturn"]').click();
    await expect(page).toHaveURL(/\/templates\/nokturn$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nokturn');
  });

  test('unknown template slugs are a 404', async ({ page }) => {
    const response = await page.goto('/templates/yoq-shablon');
    expect(response?.status()).toBe(404);
  });
});

test.describe('template detail', () => {
  test('walks the live preview through sealed, open and letter', async ({ page }) => {
    await page.goto('/templates/oq-ahd');
    const preview = page.getByRole('region', { name: '«Oq ahd» shablonining jonli ko‘rinishi' });

    await preview.getByRole('button', { name: 'Muhrni bosib, konvertni ochish' }).click();
    await expect(page.getByRole('radio', { name: 'Ochilgan' })).toBeChecked();

    await preview.getByRole('button', { name: 'Xatni o‘qish' }).click();
    await expect(page.getByRole('radio', { name: 'Xat' })).toBeChecked();
    await expect(preview.getByText('Doim seniki, Amir')).toBeVisible();

    // The stage control works directly too, and so does the device switch.
    await page.getByText('Muhrlangan', { exact: true }).click();
    await expect(
      preview.getByRole('button', { name: 'Muhrni bosib, konvertni ochish' }),
    ).toBeVisible();
    await page.getByText('Kompyuter', { exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Kompyuter' })).toBeChecked();
  });

  test('changing the wax updates the note', async ({ page }) => {
    await page.goto('/templates/oq-ahd');
    await expect(page.getByText('Bordo mum, bosh harfingiz bilan bosilgan')).toBeVisible();
    await page.getByRole('radio', { name: 'Antik oltin' }).check({ force: true });
    await expect(page.getByText('Antik oltin mum, bosh harfingiz bilan bosilgan')).toBeVisible();
  });

  test('saving to favourites survives a reload and can be undone', async ({ page }) => {
    await page.goto('/templates/ilk-qor');
    await page.getByRole('button', { name: 'Sevimlilarga saqlash' }).click();
    await expect(page.getByRole('button', { name: 'Sevimlilarga saqlandi' })).toBeVisible();

    await page.reload();
    const saved = page.getByRole('button', { name: 'Sevimlilarga saqlandi' });
    await expect(saved).toBeVisible();
    await saved.click();
    await expect(page.getByRole('button', { name: 'Sevimlilarga saqlash' })).toBeVisible();
  });

  test('"start with" carries the template into the studio link', async ({ page }) => {
    await page.goto('/templates/nokturn');
    await expect(page.getByRole('link', { name: '«Nokturn» bilan boshlash' })).toHaveAttribute(
      'href',
      '/create?template=nokturn',
    );
  });
});

test.describe('FAQ', () => {
  test('search folds apostrophe variants and reports the count', async ({ page }) => {
    await page.goto('/faq');
    const search = page.getByRole('searchbox', { name: 'Savollardan qidirish' });

    // Typed with a plain ASCII apostrophe; the text uses ‘ (U+2018).
    await search.fill("qo'ysa");
    await expect(page.getByText('1 ta savol topildi')).toBeVisible();
    await expect(page.getByText('Agar u javobni unutib qo‘ysa-chi?')).toBeVisible();
    await expect(
      page.getByText('Uch urinishdan so‘ng sizning ishorangiz ko‘rinadi.', { exact: false }),
    ).toBeVisible();

    await search.fill('zzzz');
    await expect(page.getByText('Bunday savol hali yo‘q.')).toBeVisible();
    await page.getByRole('button', { name: 'Qidiruvni tozalash' }).click();
    await expect(search).toHaveValue('');
    await expect(page.locator('main details')).toHaveCount(8);
  });

  test('without a contact inbox, no contact entry point is offered', async ({ page }) => {
    // The test server runs without CONTACT_EMAIL.
    await page.goto('/faq');
    await expect(page.locator('#contact')).toHaveCount(0);
    await expect(page.locator('a[href*="#contact"]')).toHaveCount(0);
    await page.getByRole('searchbox').fill('zzzz');
    await expect(
      page.getByText('Boshqa so‘z bilan qidirib ko‘ring.', { exact: true }),
    ).toBeVisible();

    await page.goto('/pricing');
    await expect(page.getByText('Buyurtmalar tez orada qabul qilinadi')).toBeVisible();
    await expect(page.locator('a[href*="#contact"]')).toHaveCount(0);
  });
});

test.describe('pricing', () => {
  test('shows no invented prices and no period switch while prices are unset', async ({ page }) => {
    await page.goto('/pricing');
    await expect(page.getByText('Tez orada', { exact: true })).toHaveCount(3);
    await expect(page.getByRole('radio', { name: /oy/i })).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/so‘m|UZS|\$\d/);
  });
});

test.describe('account forms (no Supabase project on the test server)', () => {
  test('sign-in validates email and says plainly that nothing was sent', async ({ page }) => {
    await page.goto('/login');
    const submit = page.getByRole('button', { name: 'Kirish', exact: true });

    await submit.click();
    await expect(page.getByText('Xat yozadigan emailingizni kiriting.')).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');

    await page.getByLabel('Email').fill('amir@');
    await submit.click();
    await expect(page.getByText('Manzilda nimadir yetishmayapti', { exact: false })).toBeVisible();

    // A valid email with no password asks for a magic link. With no Supabase
    // project configured nothing can be sent, and the page says so.
    await page.getByLabel('Email').fill('amir@example.com');
    await submit.click();
    await expect(
      page.getByText('Hech narsa yuborilmadi va saqlanmadi', { exact: false }),
    ).toBeVisible();
  });

  test('registration enforces the password minimum', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Ismingiz', { exact: false }).fill('Amir');
    await page.getByLabel('Email').fill('amir@example.com');
    await page.getByLabel('Parol', { exact: true }).fill('qisqa');
    await page.getByRole('button', { name: 'Hisob ochish', exact: true }).last().click();
    await expect(page.getByText('Parol kamida 10 ta belgidan iborat bo‘lsin.')).toBeVisible();
  });

  test('the password can be shown and hidden', async ({ page }) => {
    await page.goto('/login');
    const password = page.getByLabel('Parol', { exact: true });
    await password.fill('maxfiy-parol');
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Parolni ko‘rsatish' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Parolni yashirish' }).click();
    await expect(password).toHaveAttribute('type', 'password');
  });

  test('tabs switch between sign-in and registration', async ({ page }) => {
    await page.goto('/login');
    const tabs = page.getByRole('navigation', { name: 'Hisob' });
    await expect(tabs.getByRole('link', { name: 'Kirish' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await tabs.getByRole('link', { name: 'Hisob ochish' }).click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Arxivingizni boshlang.');
  });

  test('on phones the form comes before the brand panel', async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith('phone'), 'phone layout only');
    await page.goto('/login');
    const form = await page.locator('main form').boundingBox();
    const aside = await page.locator('aside').boundingBox();
    expect(form!.y).toBeLessThan(aside!.y);
  });

  test('forgot-password is reachable from sign-in and validates', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('link', { name: 'Unutdingizmi?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await page.getByRole('button', { name: 'Havolani yuborish' }).click();
    await expect(page.getByText('Xat yozadigan emailingizni kiriting.')).toBeVisible();
  });
});

test('English pages are translated end to end', async ({ page }) => {
  await page.goto('/en/templates/oq-ahd');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('White Vow');
  await page.goto('/en/login');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome back.');
});
