import { expect, test as base } from '@playwright/test';

/**
 * Every browser test also fails if a page shows a message that its part of
 * the site did not send to the browser (next-intl reports it on the console
 * as an IntlError; see src/i18n/client-messages.tsx).
 */
export const test = base.extend<{ missingMessages: void }>({
  missingMessages: [
    async ({ page }, use) => {
      const missing: string[] = [];
      page.on('console', (message) => {
        if (/MISSING_MESSAGE|IntlError/u.test(message.text())) missing.push(message.text());
      });
      await use();
      expect(missing, 'messages missing in the browser').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
export type { Page } from '@playwright/test';
