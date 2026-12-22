import { expect, test, type Page } from './fixtures';

/**
 * The desk (D1–D8), end to end, through its fixture (/dev/dashboard): the same
 * components as the signed-in pages, over made-up letters held in memory, so
 * every action can be exercised without a Supabase project. Ownership and
 * what the server writes are covered by the integration and database tests.
 */

const DELIVERED = 'Shunchaki, seni eslab';
const OPENED = 'Hammasi uchun rahmat, onajon';
const DRAFT = 'Bugun seni o‘ylab uyg‘ondim';

function row(page: Page, title: string) {
  return page.getByRole('row').filter({ has: page.getByRole('link', { name: title }) });
}

async function openMenu(page: Page, title: string) {
  await page.getByRole('button', { name: `«${title}» uchun amallar` }).click();
}

test('the sender revokes a link, and gives the letter a new one', async ({ page }) => {
  await page.goto('/dev/dashboard/all');
  await expect(row(page, DELIVERED)).toContainText('Yetkazilgan · ochilmagan');

  await openMenu(page, DELIVERED);
  await page.getByRole('button', { name: 'Havolani bekor qilish' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(`«${DELIVERED}» havolasi bekor qilinsinmi?`);
  await dialog.getByRole('button', { name: 'Havolani bekor qilish' }).click();

  await expect(page.getByText('Havola bekor qilindi. Endi u ochilmaydi.')).toBeVisible();
  await expect(row(page, DELIVERED)).toContainText('Havola bekor qilingan');

  // A revoked letter offers a new link, not a copy of the dead one.
  await openMenu(page, DELIVERED);
  await expect(page.getByRole('button', { name: 'Havolani nusxalash' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Yangi havola yaratish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yangi havola yaratish' }).click();
  await expect(page.getByText(/Yangi havola (nusxalandi|tayyor)/u)).toBeVisible();
  await expect(row(page, DELIVERED)).toContainText('Yetkazilgan · ochilmagan');
});

test('cancelling the revoke dialog changes nothing', async ({ page }) => {
  await page.goto('/dev/dashboard/all');
  await openMenu(page, DELIVERED);
  await page.getByRole('button', { name: 'Havolani bekor qilish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Havolani qoldirish' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row(page, DELIVERED)).toContainText('Yetkazilgan · ochilmagan');
});

test('the sender copies a link and downloads its QR code', async ({ page }) => {
  await page.goto('/dev/dashboard/opened');
  await openMenu(page, OPENED);
  await page.getByRole('button', { name: 'Havolani nusxalash' }).click();
  // Copied, or (where the browser refuses the clipboard) the link shown to copy by hand.
  await expect(page.getByText(/Havola nusxalandi\.|\/dev\/letter\/open/u).first()).toBeVisible();

  await openMenu(page, OPENED);
  await page.getByRole('button', { name: 'QR kod' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('img', { name: 'Xat havolasining QR kodi' })).toBeVisible();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'PNG yuklab olish' }).click();
  expect((await download).suggestedFilename()).toMatch(/^maktora-qr.*\.png$/u);
  await dialog.getByRole('button', { name: 'Yopish' }).click();
  await expect(dialog).toHaveCount(0);
});

test('a draft is deleted only after confirming, and the counts follow', async ({ page }) => {
  await page.goto('/dev/dashboard/drafts');
  const tab = page.getByRole('link', { name: /Qoralamalar/u }).last();
  await expect(tab).toContainText('2');

  await row(page, DRAFT).getByRole('button', { name: 'O‘chirish' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Buni qaytarib bo‘lmaydi.');
  await dialog.getByRole('button', { name: 'Qoralamani o‘chirish' }).click();

  await expect(page.getByText('Qoralama o‘chirildi.')).toBeVisible();
  await expect(row(page, DRAFT)).toHaveCount(0);
  await expect(tab).toContainText('1');
});

test('a letter is put away from the lists and stays readable', async ({ page }) => {
  await page.goto('/dev/dashboard/all');
  await openMenu(page, DELIVERED);
  await page.getByRole('button', { name: 'Ro‘yxatdan olib qo‘yish' }).click();
  await expect(page.getByText('Xat ro‘yxatdan olib qo‘yildi.')).toBeVisible();
  await expect(row(page, DELIVERED)).toHaveCount(0);
});

test('the archive leads to the next opening and the waiting draft', async ({ page }) => {
  await page.goto('/dev/dashboard/archive');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Rustam');
  await expect(page.getByText('Navbatdagi ochilish', { exact: false })).toBeVisible();
  await expect(page.getByText(/Bir yil oldin, xuddi shu kuni/u).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Yozishni davom ettirish' })).toHaveAttribute(
    'href',
    /\/create\/10000000-0000-4000-8000-000000000001\//u,
  );
});

test('a letter’s details show what the recipient did, and the written reply in full', async ({
  page,
}) => {
  await page.goto('/dev/dashboard/detail');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(OPENED);
  await expect(page.getByText('marta ochilgan')).toBeVisible();
  await expect(page.getByText('Muhrni sindirdi')).toBeVisible();
  await expect(page.getByText('Imzogacha o‘qidi')).toBeVisible();
  await expect(page.getByText(/O‘qib yig‘lab yubordim/u).first()).toBeVisible();
  // What the sender sees is said plainly, with the way to change it.
  await expect(page.getByRole('link', { name: 'Maxfiylik sozlamalari' })).toBeVisible();
});

test('privacy settings: the switches save, and account deletion needs the exact words', async ({
  page,
}) => {
  await page.goto('/dev/dashboard/privacy');
  const moments = page.getByRole('switch', { name: /Ichkaridagi lahzalarni ko‘rsating/u });
  await expect(moments).toBeChecked();
  await moments.click();
  await expect(moments).not.toBeChecked();

  const remove = page.getByRole('button', { name: 'Hisobni o‘chirish' });
  await expect(remove).toBeDisabled();
  await page.getByRole('textbox', { name: /Tasdiqlash uchun/u }).fill('xatlarimni');
  await expect(remove).toBeDisabled();
  await page.getByRole('textbox', { name: /Tasdiqlash uchun/u }).fill('xatlarimni o‘chir');
  await expect(remove).toBeEnabled();
});

test('privacy settings: the export downloads one file', async ({ page }) => {
  await page.goto('/dev/dashboard/privacy');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Yuklab olish' }).click();
  expect((await download).suggestedFilename()).toBe('maktora-fixture.json');
});

test('two-step sign-in is set up with a QR code and a code from the app', async ({ page }) => {
  await page.goto('/dev/dashboard/privacy');
  await page.getByRole('button', { name: 'Sozlash' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('JBSWY3DPEHPK3PXP')).toBeVisible();
  const code = dialog.getByRole('textbox');
  await code.fill('000000');
  await dialog.getByRole('button', { name: 'Yoqish' }).click();
  await expect(
    dialog.getByText('Kod mos kelmadi. Ilovadagi eng so‘nggi kodni yozing.'),
  ).toBeVisible();
  await code.fill('123456');
  await dialog.getByRole('button', { name: 'Yoqish' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/Yoqiq — kirishda/u)).toBeVisible();
});

test('Telegram is linked with the phone number and the code from the bot', async ({ page }) => {
  await page.goto('/dev/dashboard/account');
  await page.getByRole('button', { name: 'Telegram’ni ulash' }).click();
  const phone = page.getByLabel('Telefon raqami');
  await phone.fill('12');
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await expect(page.getByRole('heading', { name: 'Botda raqamingizni tasdiqlang' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Botni ochish' })).toHaveAttribute(
    'href',
    'https://t.me/maktora_bot?start=demo',
  );
  const code = page.getByLabel('Kod', { exact: true });
  await code.fill('000000');
  await page.getByRole('button', { name: 'Ulash' }).click();
  await expect(
    page.getByText('Kod noto‘g‘ri. Bot yuborgan 6 xonali kodni kiriting.'),
  ).toBeVisible();
  await code.fill('123456');
  await page.getByRole('button', { name: 'Ulash' }).click();
  await expect(page.getByText('Telegram ulandi.')).toBeVisible();
});

test('the English desk speaks English', async ({ page }) => {
  await page.goto('/en/dev/dashboard/all');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('All letters');
  await expect(page.getByRole('link', { name: 'Just because I thought of you' })).toBeVisible();
});

test('the second sign-in step needs a session: without one it goes to sign-in', async ({
  page,
}) => {
  await page.goto('/login/verify');
  await expect(page).toHaveURL(/\/login$/u);
});
