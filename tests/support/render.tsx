import { render, type RenderOptions } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import en from '@/i18n/messages/en.json';
import uz from '@/i18n/messages/uz.json';
import type { Locale } from '@/i18n/routing';

const catalogs = { uz, en } as const;

/** Renders with the real message catalogue for `locale` (default: Uzbek). */
export function renderWithIntl(
  ui: ReactElement,
  { locale = 'uz', ...options }: { locale?: Locale } & Omit<RenderOptions, 'wrapper'> = {},
) {
  return render(ui, {
    wrapper: ({ children }) => (
      <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="Asia/Tashkent">
        {children}
      </NextIntlClientProvider>
    ),
    ...options,
  });
}
