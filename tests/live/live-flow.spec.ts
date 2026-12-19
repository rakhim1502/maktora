import { createClient } from '@supabase/supabase-js';
import { expect, test } from '../e2e/fixtures';

/**
 * One sender and one recipient, for real, on the dev project. See
 * playwright.live.config.ts. The account is removed at the end through the
 * product's own "delete account" (and, if a step failed, by the service role).
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/u.exec(url ?? '')?.[1];
if (!ref || !serviceKey) throw new Error('The live check needs the dev project in .env.local.');
if (process.env.SUPABASE_PROJECT_REF && process.env.SUPABASE_PROJECT_REF !== ref)
  throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_PROJECT_REF disagree; refusing to run.');

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now().toString(36);
const email = `maktora-live-${stamp}@example.com`;
const password = `Live-${stamp}-${Math.random().toString(36).slice(2)}!`;
let userId: string | null = null;

// A 2×2 PNG: enough for the browser to decode, redraw and re-encode.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==',
  'base64',
);

test.beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: 'Jonli Sinov', locale: 'uz' },
  });
  if (error) throw error;
  userId = data.user.id;
});

test.afterAll(async () => {
  if (!userId) return;
  // Only if the product's own deletion did not run: files, then the account.
  const { data: still } = await admin.auth.admin.getUserById(userId);
  if (!still.user) return;
  const { data: letters } = await admin.from('letters').select('id').eq('owner_id', userId);
  for (const letter of letters ?? []) {
    const folder = `${userId}/${letter.id}`;
    const { data: files } = await admin.storage.from('letter-media').list(folder);
    if (files?.length)
      await admin.storage.from('letter-media').remove(files.map((f) => `${folder}/${f.name}`));
  }
  await admin.auth.admin.deleteUser(userId);
});

test('write, seal, open, revoke and leave — on the real dev project', async ({ page, browser }) => {
  // Sign in.
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Parol', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page).toHaveURL(/\/dashboard$/u);

  // Write.
  await page.goto('/create');
  await page.getByRole('radio', { name: /Yubiley/u }).check();
  await page.getByRole('link', { name: 'Qabul qiluvchiga o‘tish' }).click();
  await expect(page).toHaveURL(/\/create\/[0-9a-f-]{36}\/recipient$/u);
  const letterId = /\/create\/([0-9a-f-]{36})\//u.exec(page.url())![1]!;
  await page.getByLabel('Uning ismi').fill('Leyla');
  await page.getByRole('link', { name: 'Xatga o‘tish' }).click();
  await page.getByRole('textbox', { name: 'Xatingiz' }).click();
  await page.keyboard.type('O‘n yil oldin metroda uchrashgan edik. Bugun ham esimda.');
  await page.getByRole('link', { name: 'Suratlar qo‘shish' }).click();

  // A photo goes to private storage and is checked by the server.
  await page.locator('input[type="file"][accept*="image/jpeg"]').setInputFiles({
    name: 'samarqand.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.getByRole('img', { name: '1-surat' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('20 tadan 1 ta surat')).toBeVisible();
  const media = await admin
    .from('letter_media')
    .select('status, storage_path')
    .eq('letter_id', letterId);
  expect(media.data).toHaveLength(1);
  expect(media.data![0]!.storage_path.startsWith(`${userId}/${letterId}/`)).toBe(true);

  // Through the remaining steps to the seal.
  await page.getByRole('link', { name: 'Qog‘oz va mumni tanlash' }).click();
  await page.getByRole('link', { name: 'Syurpriz qo‘shish' }).click();
  await page.getByRole('link', { name: 'Qulf va vaqt' }).click();
  await page.getByRole('link', { name: 'Leyla ko‘zi bilan ko‘rish' }).click();
  await page.getByRole('link', { name: 'Hammasi joyida — tekshirish' }).click();
  await page.getByRole('button', { name: 'Muhrlash va yuborish' }).click();
  await expect(page).toHaveURL(/\/sent(\?|$)/u, { timeout: 30_000 });
  const link = await page.getByLabel('Maxfiy havolangiz').inputValue();
  expect(link).toMatch(/\/letter\/[A-Za-z0-9_-]{30,}$/u);

  // Only the hash of the link is in the database, never the link itself.
  const sealed = await admin
    .from('letters')
    .select('status, title, public_token_hash')
    .eq('id', letterId)
    .single();
  expect(sealed.data).toMatchObject({
    status: 'published',
    title: 'O‘n yil oldin metroda uchrashgan edik',
  });
  expect(sealed.data!.public_token_hash).not.toContain(link.split('/').pop()!);

  // The recipient, on another phone, without an account.
  const recipient = await browser.newContext({ ...{ viewport: { width: 390, height: 844 } } });
  const reader = await recipient.newPage();
  await reader.goto(new URL(link).pathname);
  await reader.getByRole('button', { name: 'Marosimsiz o‘qish' }).click();
  await expect(reader.getByRole('article').getByText(/metroda uchrashgan edik/u)).toBeVisible();
  await reader.getByRole('button', { name: 'Davom etish' }).click();
  // The photo arrives through a short-lived signed link and actually loads.
  const photo = reader.locator('img[src*="/storage/v1/object/sign/"]').first();
  await expect(photo).toBeVisible({ timeout: 30_000 });
  // Visible as soon as it is in the page; decoded a moment later.
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 20_000 })
    .toBeGreaterThan(0);

  // The sender sees the opening.
  await expect
    .poll(
      async () =>
        (await admin.from('letters').select('first_opened_at').eq('id', letterId).single()).data
          ?.first_opened_at,
      { timeout: 20_000 },
    )
    .not.toBeNull();
  await page.goto('/letters/opened');
  await expect(
    page.getByRole('link', { name: /O‘n yil oldin metroda uchrashgan edik/u }),
  ).toBeVisible();

  // Revoke: the link stops working at once.
  await page
    .getByRole('button', { name: '«O‘n yil oldin metroda uchrashgan edik» uchun amallar' })
    .click();
  await page.getByRole('button', { name: 'Havolani bekor qilish' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Havolani bekor qilish' }).click();
  await expect(page.getByText('Havola bekor qilindi. Endi u ochilmaydi.')).toBeVisible();
  await reader.reload();
  await expect(reader.getByText('Bu xat endi mavjud emas.')).toBeVisible();
  await recipient.close();

  // Leave: everything goes, files included.
  await page.goto('/settings/privacy');
  await page.getByRole('textbox', { name: /Tasdiqlash uchun/u }).fill('xatlarimni o‘chir');
  await page.getByRole('button', { name: 'Hisobni o‘chirish' }).click();
  await expect(page).toHaveURL(/localhost:\d+\/?$/u, { timeout: 30_000 });
  expect((await admin.auth.admin.getUserById(userId!)).data.user).toBeNull();
  const left = await admin.storage.from('letter-media').list(`${userId}/${letterId}`);
  expect(left.data ?? []).toHaveLength(0);
});
