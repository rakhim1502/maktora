import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './fixtures';

const PAGES = [
  { name: 'home-uz', path: '/' },
  { name: 'home-en', path: '/en' },
  { name: 'gallery-uz', path: '/dev/components' },
  { name: 'gallery-en', path: '/en/dev/components' },
  { name: 'not-found-uz', path: '/bu-sahifa-yoq' },
  { name: 'how-it-works-uz', path: '/how-it-works' },
  { name: 'how-it-works-en', path: '/en/how-it-works' },
  { name: 'templates-uz', path: '/templates' },
  { name: 'templates-en', path: '/en/templates' },
  { name: 'template-detail-uz', path: '/templates/oq-ahd' },
  { name: 'template-detail-dark-en', path: '/en/templates/nokturn' },
  { name: 'pricing-uz', path: '/pricing' },
  { name: 'pricing-en', path: '/en/pricing' },
  { name: 'faq-uz', path: '/faq' },
  { name: 'faq-en', path: '/en/faq' },
  { name: 'privacy-uz', path: '/legal/privacy' },
  { name: 'terms-en', path: '/en/legal/terms' },
  { name: 'login-uz', path: '/login' },
  { name: 'login-en', path: '/en/login' },
  { name: 'register-uz', path: '/register' },
  { name: 'forgot-password-uz', path: '/forgot-password' },
  { name: 'reset-password-en', path: '/en/reset-password' },
  { name: 'login-link-error-uz', path: '/login?error=link' },
  // The studio, through its demo (in-memory persistence; dev routes only).
  { name: 'studio-occasion-uz', path: '/dev/studio/occasion' },
  { name: 'studio-recipient-en', path: '/en/dev/studio/recipient' },
  { name: 'studio-letter-uz', path: '/dev/studio/letter' },
  { name: 'studio-media-uz', path: '/dev/studio/media' },
  { name: 'studio-theme-uz', path: '/dev/studio/theme' },
  { name: 'studio-surprise-en', path: '/en/dev/studio/surprise' },
  { name: 'studio-privacy-uz', path: '/dev/studio/privacy' },
  { name: 'studio-preview-uz', path: '/dev/studio/preview' },
  { name: 'studio-review-uz', path: '/dev/studio/review' },
  { name: 'studio-sent-uz', path: '/dev/studio/sent' },
  // The recipient's first screens: the sample letter and the fixture states.
  { name: 'letter-sample-uz', path: '/letter/sample' },
  { name: 'letter-sample-en', path: '/en/letter/sample' },
  { name: 'letter-question-uz', path: '/dev/letter/question' },
  { name: 'letter-password-en', path: '/en/dev/letter/password' },
  { name: 'letter-not-yet-uz', path: '/dev/letter/notYet' },
  { name: 'letter-expired-uz', path: '/dev/letter/expired' },
  { name: 'letter-revoked-en', path: '/en/dev/letter/revoked' },
  // The desk, through its fixture (made-up letters in memory; dev routes only).
  { name: 'desk-archive-uz', path: '/dev/dashboard/archive' },
  { name: 'desk-all-uz', path: '/dev/dashboard/all' },
  { name: 'desk-drafts-en', path: '/en/dev/dashboard/drafts' },
  { name: 'desk-scheduled-uz', path: '/dev/dashboard/scheduled' },
  { name: 'desk-opened-uz', path: '/dev/dashboard/opened' },
  { name: 'desk-archived-en', path: '/en/dev/dashboard/archived' },
  { name: 'desk-detail-uz', path: '/dev/dashboard/detail' },
  { name: 'desk-account-uz', path: '/dev/dashboard/account' },
  { name: 'desk-privacy-en', path: '/en/dev/dashboard/privacy' },
  // The owner's admin panel, through its fixture.
  { name: 'admin-overview-uz', path: '/dev/admin/overview' },
  { name: 'admin-overview-en', path: '/en/dev/admin/overview' },
  { name: 'admin-users-uz', path: '/dev/admin/users' },
  { name: 'admin-user-uz', path: '/dev/admin/user' },
  { name: 'admin-letters-uz', path: '/dev/admin/letters' },
  { name: 'admin-log-en', path: '/en/dev/admin/log' },
  { name: 'admin-two-step-uz', path: '/dev/admin/two-step' },
] as const;

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  // Let the entrance animation finish so screenshots show the resting state.
  await page.waitForTimeout(1300);
}

for (const { name, path } of PAGES) {
  test.describe(`${name} (${path})`, () => {
    test('has no horizontal overflow', async ({ page }) => {
      await page.goto(path);
      await settle(page);
      const overflow = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
      }));
      expect(
        overflow.scroll,
        `scrollWidth ${overflow.scroll} > ${overflow.viewport}`,
      ).toBeLessThanOrEqual(overflow.viewport);
    });

    test('keeps every link and button at least 44px tall (E3 touch targets)', async ({ page }) => {
      await page.goto(path);
      await settle(page);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('a, button, [role="switch"]')]
          .filter((el) => {
            const style = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            // Ignore hidden elements and visually-hidden ones (the skip link
            // is checked separately once focused).
            const clipped = style.clipPath !== 'none' || style.clip !== 'auto';
            // WCAG 2.5.8 inline exception: a link inside a sentence is sized by
            // the line of text it sits in.
            const inSentence =
              el.tagName === 'A' && style.display === 'inline' && el.closest('p') !== null;
            // The studio preview draws the recipient's screens at their real
            // size, scaled down into a device frame; they are checked full size
            // in recipient.spec.ts.
            const miniature = el.closest('[data-scaled-preview]') !== null;
            return (
              style.visibility !== 'hidden' &&
              !clipped &&
              !inSentence &&
              !miniature &&
              rect.width > 1 &&
              rect.height > 1
            );
          })
          .map((el) => ({
            text: (el.textContent ?? '').trim().slice(0, 40),
            h: el.getBoundingClientRect().height,
          }))
          .filter((item) => item.h < 43.5),
      );
      expect(small, JSON.stringify(small)).toEqual([]);
    });

    test('has no serious accessibility violations', async ({ page }) => {
      await page.goto(path);
      await settle(page);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const serious = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(
        serious.map(
          (v) =>
            `${v.id}: ${v.nodes
              .map((n) => n.target.join(' '))
              .slice(0, 3)
              .join(' | ')}`,
        ),
      ).toEqual([]);
    });

    test('screenshot for visual review', async ({ page }, testInfo) => {
      await page.goto(path);
      await settle(page);
      await page.screenshot({
        path: `test-results/screens/${testInfo.project.name}/${name}.png`,
        fullPage: true,
        // Fast-forward entrance animations to their resting frame.
        animations: 'disabled',
      });
    });
  });
}

test('skip link appears on first Tab and jumps to main content', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Asosiy qismga o‘tish' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  const box = await skip.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

test('unknown pages return a localized 404', async ({ page }) => {
  const uz = await page.goto('/bu-sahifa-yoq');
  expect(uz?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bu sahifa topilmadi.');

  const en = await page.goto('/en/no-such-page');
  expect(en?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This page couldn’t be found.');
});

test('respects reduced motion: the hero envelope does not animate', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const duration = await page
    .locator('[data-component="envelope"]')
    .first()
    .evaluate((el) => getComputedStyle(el.parentElement as Element).animationDuration);
  // Either no animation (phone) or collapsed to ~0 by the reduced-motion rule.
  expect(['0s', '1e-05s', '0.00001s']).toContain(duration);
});

// The phone menu must not change height when the web font arrives: it used to
// wrap in the fallback font at 390px and snap back to one row (CLS 0.29).
test('phone menu keeps one row with or without the web font', async ({ page }, testInfo) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, 'phone layout only');
  const rowHeight = async () =>
    page
      .locator('header nav')
      .first()
      .locator('ul')
      .evaluate((ul) => (ul as HTMLElement).offsetHeight);

  await page.route(/\.woff2$/, (route) => route.abort());
  await page.goto('/');
  const withFallback = await rowHeight();

  await page.unrouteAll();
  await page.goto('/?with-font');
  await page.evaluate(() => document.fonts.ready);
  const withFont = await rowHeight();

  expect(withFont, testInfo.project.name).toBe(44);
  expect(withFallback, testInfo.project.name).toBe(withFont);
});
