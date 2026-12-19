import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './fixtures';

/**
 * The recipient's letter, end to end: the designed sample (/letter/sample)
 * and every state of a link through the development fixture
 * (/dev/letter/[state]), which renders the same screens without a database.
 * What the server checks (tokens, locks, schedules, revocation) is covered
 * by tests/integration/recipient-actions.test.ts.
 */

/** The sealed envelope floats; click it where it is. */
async function openEnvelope(page: Page) {
  await page.getByRole('button', { name: 'Konvertni ochish' }).click({ force: true });
}

async function breakSeal(page: Page) {
  const seal = page.getByRole('button', { name: 'Muhrni sindirish uchun bosib turing' });
  await seal.waitFor();
  const box = (await seal.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1250);
  await page.mouse.up();
  await expect(page.getByRole('heading', { name: 'Mana. Ochildi.' })).toBeVisible();
}

/** Every visible link and button on the current screen is at least 44px tall. */
async function smallTargets(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main a, main button, main [role="switch"]')]
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        return getComputedStyle(el).visibility !== 'hidden' && rect.width > 1 && rect.height > 1;
      })
      .map((el) => ({
        text: (el.textContent ?? '').trim().slice(0, 30),
        h: el.getBoundingClientRect().height,
      }))
      .filter((item) => item.h < 43.5),
  );
}

async function overflows(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
}

test('the sample letter, from arrival to signature', async ({ page }) => {
  await page.goto('/letter/sample');
  await expect(page).toHaveTitle('Namuna xat · Maktora');

  // C1 · arrival
  await expect(page.getByRole('heading', { level: 1, name: 'Leyla' })).toBeVisible();
  await expect(page.getByText('Amirdan', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Xatingizni oling' }).click();

  // C2 · the sealed envelope, addressed in the dative
  await expect(page.getByText('Leylaga, Amirdan')).toBeVisible();
  await openEnvelope(page);

  // C3 · press and hold the wax
  await expect(page.getByRole('heading', { name: 'Muhrni sindiring' })).toBeVisible();
  await breakSeal(page);
  await page.getByRole('button', { name: 'Qopqoqni ko‘tarish' }).click();

  // C4 · opening, C5 · unfolding
  await page.getByRole('button', { name: 'Xatni chiqarish' }).click();
  await expect(page.getByText(/Taxminan 1 daqiqa · \d+ so‘z/)).toBeVisible();
  await page.getByRole('button', { name: 'O‘qish', exact: true }).click();

  // C6 · the letter itself
  await expect(page.getByRole('article').getByText('Leyla —')).toBeVisible();
  await expect(page.getByRole('article').getByText(/metroda xaritani teskari/)).toBeVisible();
  await page.getByRole('button', { name: 'Kattaroq matn' }).click();
  await expect(page.getByRole('button', { name: 'Kattaroq matn' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Davom etish' }).click();

  // C9 · the surprise asks first
  await expect(page.getByRole('heading', { name: 'Yana bitta narsa bor.' })).toBeVisible();
  await page.getByRole('button', { name: 'Kichik konvertni ochish' }).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('Tayyormisan? Amir shuni so‘radi.');
  await expect(ask.getByRole('button', { name: 'Hali emas' })).toBeFocused();
  await ask.getByRole('button', { name: 'Tayyorman' }).click();
  await expect(page.getByText('Yostig‘ing ostiga qara.')).toBeVisible();
  await page.getByRole('button', { name: 'Xatni yakunlash' }).click();

  // C10 · the signature; the sample sends nothing and says so
  await expect(page.getByText('Doim seniki,', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Amirga javob yuboring' })).toBeVisible();
  await expect(page.getByText('Bu namuna xat: javob yuborilmaydi.')).toBeVisible();
  await expect(page.getByRole('button', { name: /yuborish$/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /saqlash/i })).toHaveCount(0);

  // "Muhrdan boshlab qayta ochish" goes back to the envelope.
  await page.getByRole('button', { name: 'Muhrdan boshlab qayta ochish' }).click();
  await expect(page.getByRole('button', { name: 'Konvertni ochish' })).toBeVisible();
});

test('a recipient replies with a reaction and a few words', async ({ page }) => {
  await page.goto('/dev/letter/open');
  await page.getByRole('button', { name: 'Marosimsiz o‘qish' }).click();

  // "Read without ceremony" goes straight to the words.
  await expect(page.getByRole('article').getByText(/metroda xaritani teskari/)).toBeVisible();
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await page.getByRole('button', { name: 'Kichik konvertni ochish' }).click();
  await page.getByRole('button', { name: 'Tayyorman' }).click();
  await page.getByRole('button', { name: 'Xatni yakunlash' }).click();

  // Sending without a reaction asks for one.
  await page.getByRole('button', { name: 'Amirga yuborish' }).click();
  await expect(page.getByText('Munosabatni tanlang.')).toBeVisible();

  // A failure keeps what was written.
  await page.getByRole('button', { name: 'Biroz yig‘ladim' }).click();
  await expect(page.getByRole('button', { name: 'Biroz yig‘ladim' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByLabel(/Javob yozish/).fill('fail');
  await page.getByRole('button', { name: 'Amirga yuborish' }).click();
  await expect(page.getByText(/^Javobni yuborib bo‘lmadi/)).toHaveAttribute('role', 'alert');
  await expect(page.getByLabel(/Javob yozish/)).toHaveValue('fail');

  await page.getByLabel(/Javob yozish/).fill('Rahmat, Amir.');
  await page.getByRole('button', { name: 'Amirga yuborish' }).click();
  await expect(page.getByRole('status')).toContainText('Yuborildi.');
  await expect(page.getByRole('status')).toContainText(
    '«Biroz yig‘ladim» yo‘lda. Amir qaragan zahoti ko‘radi.',
  );
});

test('a question lock: wrong answers count down to the hint, the right one opens the envelope', async ({
  page,
}) => {
  await page.goto('/dev/letter/question');
  await expect(page.getByText('Amir avval bitta savol berdi')).toBeVisible();
  // The letter's words are not on the page while it is locked.
  await expect(page.getByText(/metroda/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Marosimsiz o‘qish' })).toHaveCount(0);

  const answer = page.getByLabel('Ilk bor qayerda uchrashganmiz?');
  await page.getByRole('button', { name: 'Ochish' }).click();
  await expect(page.getByRole('status')).toHaveText('Javobni yozing.');

  await answer.fill('park');
  await page.getByRole('button', { name: 'Ochish' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Unday emas. Ishoragacha yana 2 ta urinish qoldi.',
  );
  await expect(answer).toHaveAttribute('aria-invalid', 'true');
  await answer.fill('kafe');
  await page.getByRole('button', { name: 'Ochish' }).click();
  await answer.fill('bozor');
  await page.getByRole('button', { name: 'Ochish' }).click();
  await expect(page.getByText('Amirdan ishora: Yer ostida')).toBeVisible();

  await answer.fill(' Metro ');
  await page.getByRole('button', { name: 'Ochish' }).click();
  await expect(page.getByRole('status')).toHaveText('To‘g‘ri. Konvert sizniki.');
  await page.getByRole('button', { name: 'Xatingizni oling' }).click();
  // The arrival was the lock: the ceremony goes on from the envelope.
  await expect(page.getByRole('button', { name: 'Konvertni ochish' })).toBeVisible();
});

test('a wrong password is said plainly, without a hint', async ({ page }) => {
  await page.goto('/en/dev/letter/password');
  await expect(page.getByText('Amir locked this letter with a password')).toBeVisible();
  const field = page.getByPlaceholder('Password');
  await expect(field).toHaveAttribute('type', 'password');
  await field.fill('wrong');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('That password doesn’t match. Try again.');
});

test('before its time: the sealed envelope and a countdown, nothing else', async ({ page }) => {
  await page.goto('/dev/letter/notYet');
  await expect(page.getByText('Hali emas')).toBeVisible();
  await expect(
    page.getByText(/^2 kun · 5 soat · \d+ daqiqa$|^2 kun · 4 soat · 59 daqiqa$/),
  ).toBeVisible();
  await expect(page.getByText(/da ochiladi$/)).toBeVisible();
  await expect(page.getByText(/metroda/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Qayta tekshirish' })).toBeVisible();
});

for (const [state, title] of [
  ['revoked', 'Bu xat endi mavjud emas.'],
  ['expired', 'Bu havolaning muddati tugagan.'],
  ['notFound', 'Bu xatni topa olmadik.'],
  ['unavailable', 'Xatni hozir ochib bo‘lmayapti.'],
] as const) {
  test(`a ${state} link says so and shows nothing of the letter`, async ({ page }) => {
    await page.goto(`/dev/letter/${state}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByText(/Leyla|Amir|metroda/)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Maktora haqida' })).toHaveAttribute('href', '/');
  });
}

test('a real link that matches no letter shows no letter', async ({ page }) => {
  // A well-formed token no letter has: "not found", or "unavailable" without a database.
  const response = await page.goto(`/letter/${'A'.repeat(43)}`);
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  expect(response?.headers()['x-robots-tag']).toContain('noindex');
  expect(response?.headers()['cache-control']).toContain('no-store');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /Bu xatni topa olmadik\.|Xatni hozir ochib bo‘lmayapti\./,
  );
  await expect(page).toHaveTitle('Shaxsiy xat · Maktora');
  // The page's preview metadata names no one.
  const og = await page.locator('meta[property="og:title"]').getAttribute('content');
  expect(og).toBe('Shaxsiy xat · Maktora');
});

test('with reduced motion the seal breaks with one tap', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dev/letter/open');
  await page.getByRole('button', { name: 'Xatingizni oling' }).click();
  await openEnvelope(page);
  await expect(page.getByText('Muhrga bir marta teging.')).toBeVisible();
  await page.getByRole('button', { name: 'Muhrni sindirish', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mana. Ochildi.' })).toBeVisible();
});

test('the seal also breaks from the keyboard', async ({ page }) => {
  await page.goto('/dev/letter/open');
  await page.getByRole('button', { name: 'Xatingizni oling' }).click();
  await openEnvelope(page);
  const seal = page.getByRole('button', { name: 'Muhrni sindirish uchun bosib turing' });
  await seal.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Mana. Ochildi.' })).toBeVisible();
});

test('the English letter speaks English, with plain names', async ({ page }) => {
  await page.goto('/en/letter/sample');
  await expect(page).toHaveTitle('A sample letter · Maktora');
  await page.getByRole('button', { name: 'Read without ceremony' }).click();
  await expect(page.getByText(/upside down/)).toBeVisible();
  await expect(page.getByText('From Amir · 1 of 1')).toBeVisible();
});

test('every screen fits the width, with full-size targets and no serious accessibility issues', async ({
  page,
}) => {
  // Nine screens, each scanned by axe: longer than one ordinary test.
  test.setTimeout(90_000);
  const check = async (screen: string) => {
    await page.waitForTimeout(1600);
    // Scan the settled screen, not a button halfway through its fade-in (the
    // opening screen's actions arrive at 2.4 s). Endless loops are ignored.
    await page.waitForFunction(
      () =>
        document
          .getAnimations()
          .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
      undefined,
      { timeout: 8000 },
    );
    expect(await overflows(page), `${screen}: horizontal overflow`).toBe(false);
    expect(await smallTargets(page), `${screen}: small targets`).toEqual([]);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const serious = results.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map(
        (v) =>
          `${v.id}: ${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 3)
            .join(' | ')}`,
      );
    expect(serious, `${screen}: accessibility`).toEqual([]);
  };

  await page.goto('/dev/letter/open');
  await check('arrival');
  await page.getByRole('button', { name: 'Xatingizni oling' }).click();
  await check('envelope');
  await openEnvelope(page);
  await check('seal');
  await breakSeal(page);
  await page.getByRole('button', { name: 'Qopqoqni ko‘tarish' }).click();
  await check('opening');
  await page.getByRole('button', { name: 'Xatni chiqarish' }).click();
  await check('unfold');
  await page.getByRole('button', { name: 'O‘qish', exact: true }).click();
  // The lines ink in one after another; the footer comes last (up to 5.6 s).
  await page.waitForTimeout(4500);
  await check('message');
  await page.getByRole('button', { name: 'Davom etish' }).click();
  await check('surprise');
  await page.getByRole('button', { name: 'Kichik konvertni ochish' }).click();
  await page.getByRole('button', { name: 'Tayyorman' }).click();
  await check('surprise-open');
  await page.getByRole('button', { name: 'Xatni yakunlash' }).click();
  await check('signature');
});
