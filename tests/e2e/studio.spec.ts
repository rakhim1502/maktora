import { expect, test, type Page } from './fixtures';

/**
 * The letter studio, end to end, through its demo (/dev/studio): the same
 * components as /create, with in-memory persistence instead of Server
 * Actions, so every step can be exercised without a Supabase project.
 * Server-side behaviour (ownership, uploads, sealing) is covered by the
 * integration tests.
 */

// A 2×2 PNG: enough for the browser to decode, redraw and re-encode.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==',
  'base64',
);

async function next(page: Page, name: string | RegExp) {
  await page.getByRole('link', { name }).click();
}

test('a sender writes, decorates, locks, previews and seals a letter', async ({ page }) => {
  await page.goto('/dev/studio/occasion');

  // S01 · occasion
  await page.getByRole('radio', { name: /Yubiley/ }).check();
  await next(page, 'Qabul qiluvchiga o‘tish');

  // S02 · recipient: the title follows the name, in the dative.
  await expect(page).toHaveURL(/\/dev\/studio\/recipient$/);
  await page.getByLabel('Uning ismi').fill('Leyla');
  // The live preview's envelope is addressed in the dative (the rail's title too, from 900px).
  await expect(
    page.getByRole('complementary').locator('.font-script', { hasText: 'Leylaga' }),
  ).toBeVisible();
  await next(page, 'Xatga o‘tish');

  // S03 · letter
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Leylaga yozing');
  const sheet = page.getByRole('textbox', { name: 'Xatingiz' });
  await sheet.click();
  await page.keyboard.type('O‘n yil oldin metroda uchrashgan edik.');
  await expect(page.getByText(/6 so‘z/)).toBeVisible();
  await next(page, 'Suratlar qo‘shish');

  // S04 · a photo is prepared, uploaded with progress and shown.
  await page.locator('input[type="file"][accept*="image/jpeg"]').setInputFiles({
    name: 'samarqand.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.getByRole('img', { name: '1-surat' })).toBeVisible();
  await expect(page.getByText('20 tadan 1 ta surat')).toBeVisible();
  await page.getByLabel('1-surat izohi').fill('Samarqand, o‘sha tong');
  await page.getByLabel('1-surat izohi').blur();
  await next(page, 'Qog‘oz va mumni tanlash');

  // S05 · stationery: the seal takes the recipient's initial by default.
  await expect(page.getByLabel('Muhrga bosiladigan harf')).toHaveAttribute('placeholder', 'L');
  await page.getByText('Siyoh tun', { exact: true }).click();
  await next(page, 'Syurpriz qo‘shish');

  // S06 · surprise
  await page.getByRole('radio', { name: /Kichik ichki konvert/ }).check();
  await page.getByLabel('Ichida nima bor').fill('Yostig‘ing ostiga qara.');
  await expect(page.getByText('117 ta belgi qoldi')).toBeVisible();
  await next(page, 'Qulf va vaqt');

  // S07 · a question lock; answers are hashed and never shown again.
  await page.getByRole('button', { name: 'Savol' }).click();
  await page
    .getByLabel('Faqat Leyla javob bera oladigan savol')
    .fill('Ilk bor qayerda uchrashganmiz?');
  const answer = page.getByPlaceholder('Yana qo‘shish…');
  await answer.fill('metro');
  await answer.press('Enter');
  await page.getByRole('button', { name: 'Qulfni saqlash' }).click();
  await expect(page.getByText('Qulf saqlandi')).toBeVisible();
  await expect(page.getByText(/1 ta javob saqlangan/)).toBeVisible();
  // Saving a lock changes the letter's version; the next autosave must use the
  // new one, not be mistaken for an edit from another window.
  await page.getByLabel('Havola muddati').selectOption('after_30_days');
  await expect(page.getByText('Xat ochiq bo‘lganidan 30 kun o‘tib havola yopiladi.')).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.getByText(/boshqa oynada o‘zgartirildi/u)).toHaveCount(0);
  await next(page, 'Leyla ko‘zi bilan ko‘rish');

  // S08 · the recipient's moments, one at a time.
  await expect(page.getByText('1 / 10')).toBeVisible();
  await page.getByRole('button', { name: 'Keyingi lahza' }).click();
  await expect(page.getByText('2 / 10')).toBeVisible();
  await next(page, 'Hammasi joyida — tekshirish');

  // S09 · review, then seal.
  await expect(page.getByText('Leyla · havolani o‘zingiz ulashasiz')).toBeVisible();
  await expect(page.getByText(/Yubiley · 6 so‘z/)).toBeVisible();
  await expect(page.getByText(/«Ilk bor qayerda uchrashganmiz\?» savolidan so‘ng/)).toBeVisible();
  await page.getByRole('button', { name: 'Muhrlash va yuborish' }).click();

  // S10 · sealed: link, share targets and the QR card.
  await expect(page).toHaveURL(/\/dev\/studio\/sent\?delivery=link$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Muhrlandi.');
  await expect(page.getByLabel('Maxfiy havolangiz')).toHaveValue(/letter\/demo-not-a-real-link$/);
  await expect(page.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\//,
  );
  await expect(page.getByRole('link', { name: 'Telegram' })).toHaveAttribute(
    'href',
    /^https:\/\/t\.me\/share\/url/,
  );
  await expect(page.getByRole('img', { name: /Xat havolasi uchun QR kod/ })).toBeVisible();
});

test('the review lists what is missing and will not seal an empty letter', async ({ page }) => {
  await page.goto('/dev/studio/review');
  await expect(page.getByText('Qabul qiluvchining ismi yozilmagan.')).toBeVisible();
  await expect(page.getByText('Xatning birinchi sahifasi hali bo‘sh.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Muhrlash va yuborish' })).toBeDisabled();
  // Each issue links to the step that fixes it.
  await page.getByRole('link', { name: 'Tuzatish' }).first().click();
  await expect(page).toHaveURL(/\/dev\/studio\/recipient$/);
});

test('words typed just before a refresh are restored from this device', async ({ page }) => {
  await page.goto('/dev/studio/letter');
  const sheet = page.getByRole('textbox', { name: 'Xatingiz' });
  await sheet.click();
  await page.keyboard.type('Bu so‘zlar yo‘qolmasligi kerak.');
  // Reload before the autosave pause has passed.
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Xatingiz' })).toContainText(
    'Bu so‘zlar yo‘qolmasligi kerak.',
  );
});

test('the rail only links to steps already reached', async ({ page }) => {
  await page.goto('/dev/studio/occasion');
  const rail = page.getByRole('navigation', { name: 'Xat bosqichlari' });
  test.skip(!(await rail.isVisible()), 'The rail is shown from 900px.');
  await expect(rail.getByRole('link', { name: /Munosabat/ })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(rail.getByRole('link', { name: /Xat$/ })).toHaveCount(0);
  await expect(page.getByRole('progressbar', { name: 'Xat tayyorligi' })).toHaveAttribute(
    'aria-valuenow',
    '1',
  );
});

test('the studio needs an account: signed-out visitors go to sign in', async ({ page }) => {
  await page.goto('/create');
  await expect(page).toHaveURL(/\/login\?next=%2Fcreate$/);
  await page.goto('/create/2b1c5f0e-4b8a-4c7e-9f3a-1d2e3f4a5b6c/letter');
  await expect(page).toHaveURL(/\/login\?next=/);
});

test('English studio speaks English, with the plain name', async ({ page }) => {
  await page.goto('/en/dev/studio/recipient');
  await page.getByLabel('Their name').fill('Leyla');
  await expect(
    page.getByRole('complementary').locator('.font-script', { hasText: 'For Leyla' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'On to the letter' })).toBeVisible();
});
