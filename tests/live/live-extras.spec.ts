import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '../e2e/fixtures';
import {
  admin,
  breakSeal,
  createThrowaway,
  nextTotpWindow,
  openEnvelope,
  removeThrowaway,
  signIn,
  totp,
  type Throwaway,
} from './support';

/**
 * The rest of the product on the real dev project, beyond the main journey in
 * live-flow.spec.ts: a voice note and a film, a question lock, the full
 * ceremony with the wax seal, a written reply, a scheduled letter, and
 * two-step sign-in. Each test has its own throwaway account, removed after it.
 */

const VOICE = readFileSync('tests/live/fixtures/voice.mp3'); // 2 s, 440 Hz
const FILM = readFileSync('tests/live/fixtures/film.webm'); // 2 s, 320×240, VP8

/** Writes a letter to Leyla up to the lock-and-time step; returns its id. */
async function writeToLeyla(page: Page, words: string): Promise<string> {
  await page.goto('/create');
  await page.getByRole('radio', { name: /Yubiley/u }).check();
  await page.getByRole('link', { name: 'Qabul qiluvchiga o‘tish' }).click();
  await expect(page).toHaveURL(/\/create\/[0-9a-f-]{36}\/recipient$/u);
  const letterId = /\/create\/([0-9a-f-]{36})\//u.exec(page.url())![1]!;
  await page.getByLabel('Uning ismi').fill('Leyla');
  await page.getByRole('link', { name: 'Xatga o‘tish' }).click();
  await page.getByRole('textbox', { name: 'Xatingiz' }).click();
  await page.keyboard.type(words);
  await page.getByRole('link', { name: 'Suratlar qo‘shish' }).click();
  return letterId;
}

/** From the media step through stationery and surprise to the lock step. */
async function toLockStep(page: Page) {
  await page.getByRole('link', { name: 'Qog‘oz va mumni tanlash' }).click();
  await page.getByRole('link', { name: 'Syurpriz qo‘shish' }).click();
  await page.getByRole('link', { name: 'Qulf va vaqt' }).click();
}

/** From the lock step to the seal; returns the link. */
async function seal(page: Page): Promise<string> {
  await page.getByRole('link', { name: 'Leyla ko‘zi bilan ko‘rish' }).click();
  await page.getByRole('link', { name: 'Hammasi joyida — tekshirish' }).click();
  await page.getByRole('button', { name: 'Muhrlash va yuborish' }).click();
  await expect(page).toHaveURL(/\/sent(\?|$)/u, { timeout: 30_000 });
  return page.getByLabel('Maxfiy havolangiz').inputValue();
}

test.describe('the rest of the product, live', () => {
  let user: Throwaway | null = null;
  test.afterEach(async () => {
    await removeThrowaway(user?.id);
    user = null;
  });

  test('voice, film and a question lock; the full ceremony and a written reply', async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000);
    user = await createThrowaway();
    await signIn(page, user);
    await expect(page).toHaveURL(/\/dashboard$/u);

    const letterId = await writeToLeyla(page, 'Bu safar ovozimni ham yubordim. Tingla.');

    // A voice note and a short film, each checked by the server.
    await page.locator('input[type="file"][accept*="audio/mpeg"]').setInputFiles({
      name: 'ovoz.mp3',
      mimeType: 'audio/mpeg',
      buffer: VOICE,
    });
    await expect(page.getByRole('button', { name: 'Ovozli xabarni ijro etish' })).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('input[type="file"][accept*="video/mp4"]').setInputFiles({
      name: 'film.webm',
      mimeType: 'video/webm',
      buffer: FILM,
    });
    await expect(page.getByRole('button', { name: 'Boshqa video tanlash' })).toBeVisible({
      timeout: 30_000,
    });
    await expect
      .poll(
        async () =>
          (
            await admin
              .from('letter_media')
              .select('media_type, status')
              .eq('letter_id', letterId)
              .order('media_type')
          ).data,
        { timeout: 20_000 },
      )
      .toEqual([
        { media_type: 'audio', status: 'ready' },
        { media_type: 'video', status: 'ready' },
      ]);

    // A question only Leyla can answer; the answer is stored as a hash.
    await toLockStep(page);
    await page.getByRole('button', { name: 'Savol' }).click();
    await page
      .getByLabel('Faqat Leyla javob bera oladigan savol')
      .fill('Ilk bor qayerda uchrashganmiz?');
    const answerField = page.getByPlaceholder('Yana qo‘shish…');
    await answerField.fill('metro');
    await answerField.press('Enter');
    await page.getByRole('button', { name: 'Qulfni saqlash' }).click();
    await expect(page.getByText('Qulf saqlandi')).toBeVisible();
    const answers = await admin.from('letter_lock_answers').select('*').eq('letter_id', letterId);
    expect(answers.data).toHaveLength(1);
    expect(JSON.stringify(answers.data)).not.toContain('metro');

    const link = await seal(page);

    // Leyla, on her own phone: the lock first, nothing of the letter.
    const recipient = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const reader = await recipient.newPage();
    await reader.goto(new URL(link).pathname);
    await expect(reader.getByText(/bitta savol berdi/u)).toBeVisible();
    await expect(reader.getByText(/ovozimni/u)).toHaveCount(0);
    const answer = reader.getByLabel('Ilk bor qayerda uchrashganmiz?');
    await answer.fill('park');
    await reader.getByRole('button', { name: 'Ochish' }).click();
    await expect(reader.getByRole('status')).toHaveText(/^Unday emas\./u);
    await answer.fill(' Metro ');
    await reader.getByRole('button', { name: 'Ochish' }).click();
    await expect(reader.getByRole('status')).toHaveText('To‘g‘ri. Konvert sizniki.');

    // The whole ceremony: envelope, wax seal, flap, letter.
    await reader.getByRole('button', { name: 'Xatingizni oling' }).click();
    await openEnvelope(reader);
    await breakSeal(reader);
    await reader.getByRole('button', { name: 'Qopqoqni ko‘tarish' }).click();
    await reader.getByRole('button', { name: 'Xatni chiqarish' }).click();
    await reader.getByRole('button', { name: 'O‘qish', exact: true }).click();
    await expect(reader.getByRole('article').getByText(/ovozimni ham yubordim/u)).toBeVisible();
    await reader.getByRole('button', { name: 'Davom etish' }).click();

    // The voice note and the film arrive through signed links and really load.
    const voice = reader.locator('audio[src*="/storage/v1/object/sign/"]');
    await expect
      .poll(() => voice.evaluate((a: HTMLAudioElement) => a.duration), { timeout: 30_000 })
      .toBeGreaterThan(1.5);
    const film = reader.locator('video[src*="/storage/v1/object/sign/"]');
    await expect
      .poll(() => film.evaluate((v: HTMLVideoElement) => v.duration), { timeout: 30_000 })
      .toBeGreaterThan(1.5);
    await reader.getByRole('button', { name: 'Davom etish' }).click();

    // A reaction and a few words, sent for real.
    await reader.getByRole('button', { name: 'Biroz yig‘ladim' }).click();
    await reader.getByLabel(/Javob yozish/u).fill('Eshitdim. Rahmat.');
    await reader.getByRole('button', { name: /yuborish$/u }).click();
    await expect(reader.getByRole('status')).toContainText('Yuborildi.');
    await recipient.close();

    const reactions = await admin
      .from('letter_reactions')
      .select('reaction_type, message')
      .eq('letter_id', letterId);
    expect(reactions.data).toEqual([{ reaction_type: 'tearful', message: 'Eshitdim. Rahmat.' }]);

    // The sender reads the reply on the letter's page.
    await page.goto(`/letters/${letterId}`);
    await expect(page.getByText('Eshitdim. Rahmat.')).toBeVisible();
  });

  test('a scheduled letter stays sealed until its time', async ({ page, browser }) => {
    user = await createThrowaway();
    await signIn(page, user);
    await expect(page).toHaveURL(/\/dashboard$/u);

    const letterId = await writeToLeyla(page, 'Ertaga ertalab o‘qiysan.');
    await toLockStep(page);
    const tomorrow = new Date(Date.now() + 36 * 3_600_000).toISOString().slice(0, 10);
    await page.locator('#open-date').fill(tomorrow);
    await expect(page.locator('#open-time')).toBeEnabled();
    const link = await seal(page);

    const stored = await admin.from('letters').select('scheduled_at').eq('id', letterId).single();
    expect(new Date(stored.data!.scheduled_at!).getTime()).toBeGreaterThan(Date.now());

    // Before its time: an envelope and a countdown, not one word.
    const recipient = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const reader = await recipient.newPage();
    await reader.goto(new URL(link).pathname);
    await expect(reader.getByText('Hali emas')).toBeVisible();
    await expect(reader.getByText(/ertalab/u)).toHaveCount(0);
    await expect(reader.getByRole('button', { name: 'Marosimsiz o‘qish' })).toHaveCount(0);

    // When the time comes (moved here instead of waiting a day), it opens.
    await admin
      .from('letters')
      .update({ scheduled_at: new Date(Date.now() - 60_000).toISOString() })
      .eq('id', letterId);
    await reader.reload();
    await reader.getByRole('button', { name: 'Marosimsiz o‘qish' }).click();
    await expect(reader.getByRole('article').getByText(/Ertaga ertalab/u)).toBeVisible();
    await recipient.close();
  });

  test('two-step sign-in with an authenticator code', async ({ page }) => {
    test.setTimeout(240_000);
    user = await createThrowaway();
    await signIn(page, user);
    await expect(page).toHaveURL(/\/dashboard$/u);

    // Set it up: the key is shown for manual entry, and a fresh code confirms it.
    await page.goto('/settings/privacy');
    await page.getByRole('button', { name: 'Sozlash' }).click();
    const dialog = page.getByRole('dialog');
    const key = dialog.locator('code');
    await expect(key).toHaveText(/^[A-Z2-7]{16,}$/u);
    const secret = (await key.textContent())!.trim();
    await dialog.getByRole('textbox').fill('000000');
    await dialog.getByRole('button', { name: 'Yoqish' }).click();
    await expect(dialog.getByText(/^Kod mos kelmadi/u)).toBeVisible();
    await dialog.getByRole('textbox').fill(totp(secret));
    await dialog.getByRole('button', { name: 'Yoqish' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(/Yoqiq — kirishda/u)).toBeVisible();

    // Signed out and back in: the password alone is not enough.
    await page.context().clearCookies();
    await signIn(page, user);
    await expect(page).toHaveURL(/\/login\/verify/u);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login\/verify/u);

    await expect(page.getByRole('heading', { name: 'Yana bir qadam' })).toBeVisible();

    await nextTotpWindow(page);
    await page.getByLabel(/Kod/u).fill(totp(secret));
    await page.getByRole('button', { name: 'Kirish', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/u);
  });
});
