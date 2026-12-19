import { expect, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/dev/components');
  await page.evaluate(() => document.fonts.ready);
});

test.describe('stationery', () => {
  test('sealed envelope: named, 3:2, with seal and addressee', async ({ page }) => {
    const figure = page.getByTestId('envelope-closed');
    const envelope = figure.getByRole('img', { name: 'Muhrlangan konvert, Leylaga' });
    await expect(envelope).toBeVisible();

    const box = await figure.locator('[data-component="envelope"]').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width / box!.height).toBeCloseTo(1.5, 1);

    await expect(figure.locator('[data-part="seal"] svg')).toBeVisible();
    await expect(figure.locator('.font-script')).toHaveText('Leylaga');
  });

  test('open envelope: flap and letter are drawn above the body', async ({ page }) => {
    const figure = page.getByTestId('envelope-open');
    await expect(
      figure.getByRole('img', { name: 'Ichida xat bor ochilgan konvert' }),
    ).toBeVisible();
    const flap = await figure.locator('[data-part="flap"]').boundingBox();
    const pocket = await figure.locator('[data-part="pocket"]').boundingBox();
    expect(flap!.y).toBeLessThan(pocket!.y);
  });

  test('night envelope uses soft gold script on dark paper', async ({ page }) => {
    const script = page.getByTestId('envelope-night').locator('.font-script');
    await expect(script).toHaveCSS('color', 'rgb(217, 194, 154)');
  });

  test('wax seals render with unique gradients and the Cormorant monogram', async ({ page }) => {
    const seals = page.getByTestId('wax-seals').locator('[data-component="wax-seal"] svg');
    await expect(seals).toHaveCount(4);
    const ids = await page.locator('radialGradient').evaluateAll((nodes) => nodes.map((n) => n.id));
    expect(new Set(ids).size).toBe(ids.length);
    await expect(seals.first().locator('text').nth(1)).toHaveText('M');
    // The seal stays square.
    const box = await seals.first().boundingBox();
    expect(Math.abs(box!.width - box!.height)).toBeLessThan(1);
  });

  test('hero envelope rests at exactly −5° on tablet and up, straight on phone', async ({
    page,
  }) => {
    await page.goto('/');
    const wrapper = page.locator('[data-component="envelope"]').first().locator('..');
    // Wait for the entrance animation to finish, then read the resting tilt.
    await wrapper.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const degrees = await wrapper.evaluate((el) => {
      const m = new DOMMatrix(getComputedStyle(el).transform);
      const fromTransform = (Math.atan2(m.b, m.a) * 180) / Math.PI;
      const rotate = getComputedStyle(el).rotate;
      const fromRotate = rotate === 'none' ? 0 : parseFloat(rotate);
      return fromTransform + fromRotate;
    });
    const isPhone = (page.viewportSize()?.width ?? 0) < 600;
    expect(degrees).toBeCloseTo(isPhone ? 0 : -5, 0);
  });

  test('fonts are self-hosted and loaded', async ({ page }) => {
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
    });
    const joined = loaded.join(' ');
    expect(joined).toMatch(/Cormorant/i);
    expect(joined).toMatch(/DM Sans/i);
  });
});

test.describe('components', () => {
  test('loading button keeps its width and reports busy', async ({ page }) => {
    const button = page.getByTestId('loading-demo');
    const before = await button.boundingBox();
    await button.click();
    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(button).toHaveAccessibleName('Muhrlanmoqda…');
    const during = await button.boundingBox();
    expect(Math.round(during!.width)).toBe(Math.round(before!.width));
    await expect(button).not.toHaveAttribute('aria-busy', 'true', { timeout: 4000 });
  });

  test('confirm dialog: safe choice focused, Esc closes, confirm runs', async ({ page }) => {
    await page.getByRole('button', { name: 'O‘chirish oynasini ochish' }).click();
    const dialog = page.getByRole('dialog', { name: '«Shanba uchun uzr» o‘chirilsinmi?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Qoralamani qoldirish' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Qoralama qoldirildi.')).toBeVisible();

    await page.getByRole('button', { name: 'O‘chirish oynasini ochish' }).click();
    await dialog.getByRole('button', { name: 'O‘chirish', exact: true }).click();
    await expect(dialog).toBeHidden({ timeout: 4000 });
    await expect(page.getByText(/o‘chirish tasdiqlandi/)).toBeVisible();
  });

  test('toast announces politely and offers undo', async ({ page }) => {
    await page.getByRole('button', { name: 'Bildirishnomani ko‘rsatish' }).click();
    const region = page.locator('[aria-live="polite"]');
    await expect(region).toContainText('Havola nusxalandi');
    await region.getByRole('button', { name: 'Qaytarish' }).click();
    await expect(region).toContainText('Bekor qilindi');
  });

  test('switch, segmented control and swatches work from the keyboard', async ({ page }) => {
    const toggle = page.getByRole('switch', { name: 'Ochilganda xabar bering' });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');

    const phone = page.getByRole('radio', { name: 'Telefon' });
    await phone.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Planshet' })).toBeChecked();

    // Swatches: arrow keys move the selection…
    await page.getByRole('radio', { name: 'To‘q bordo' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Anor' })).toBeChecked();
    // …and clicking the visible swatch selects it.
    await page.getByTitle('Antik oltin').click();
    await expect(page.getByRole('radio', { name: 'Antik oltin' })).toBeChecked();
  });

  test('clicking the switch label toggles it', async ({ page }) => {
    const toggle = page.getByRole('switch', { name: 'Ochilganda xabar bering' });
    const before = await toggle.getAttribute('aria-checked');
    await page.locator('label', { hasText: 'Ochilganda xabar bering' }).first().click();
    await expect(toggle).not.toHaveAttribute('aria-checked', before ?? '');
  });

  test('field error is announced and described', async ({ page }) => {
    const input = page.getByLabel('Uning telefon raqami');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAccessibleDescription(/Raqamda bitta raqam yetishmayapti/);
  });
});
