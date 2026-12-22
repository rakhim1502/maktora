import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';

/**
 * Which messages reach the browser. Server components read the whole
 * catalogue on the server; the browser receives only what the client
 * components of each part of the site use, instead of both catalogues'
 * ~90 KB on every page (emails, for example, never leave the server).
 *
 * Nested providers do not merge, so each group's list includes SHARED.
 * A missing message shows up as an IntlError on the console, which the
 * browser tests treat as a failure (tests/e2e/fixtures.ts).
 */

/** Header, footer, language switch, toasts, envelope, forms: on every page. */
export const SHARED = [
  'a11y',
  'brand',
  'common',
  'footer',
  'language',
  'nav',
  'notFound',
  'occasions',
  'stationery',
  'status',
  'validation',
] as const;

export const CLIENT_MESSAGES = {
  marketing: ['faq', 'home', 'howItWorks', 'pricing', 'templates', 'legal'],
  auth: ['auth', 'settings.twoStep'],
  // The studio's preview (S08) draws the recipient's screens.
  studio: ['studio', 'templates', 'recipient', 'auth'],
  letter: ['recipient', 'studio.cities'],
  // The Telegram Mini App's entry (/tg).
  miniApp: ['miniApp'],
  admin: ['admin'],
  desk: [
    'dashboard',
    'settings',
    // Linking Telegram in the account settings uses the sign-in flow's words.
    'auth.telegram',
    'recipient.signature.reactions',
    'studio.steps',
    'studio.cities',
    'templates.items',
    'templates.detail.wax',
  ],
} as const;

export type MessageGroup = keyof typeof CLIENT_MESSAGES;

/** The parts of `messages` named by dotted paths ("studio.cities"), nested as in the catalogue. */
export function pickMessages(
  messages: AbstractIntlMessages,
  paths: readonly string[],
): AbstractIntlMessages {
  const out: AbstractIntlMessages = {};
  for (const path of paths) {
    const keys = path.split('.');
    let source: unknown = messages;
    for (const key of keys) source = (source as Record<string, unknown> | undefined)?.[key];
    if (source === undefined) continue;
    let target = out as Record<string, unknown>;
    for (const key of keys.slice(0, -1)) {
      target[key] ??= {};
      target = target[key] as Record<string, unknown>;
    }
    target[keys.at(-1)!] = source;
  }
  return out;
}

/** Wraps a part of the site in the messages its client components use. */
export async function ClientMessages({
  group,
  children,
}: {
  group: MessageGroup | 'all' | 'shared';
  children: ReactNode;
}) {
  const messages = await getMessages();
  const picked =
    group === 'all'
      ? messages
      : pickMessages(
          messages,
          group === 'shared' ? SHARED : [...SHARED, ...CLIENT_MESSAGES[group]],
        );
  return <NextIntlClientProvider messages={picked}>{children}</NextIntlClientProvider>;
}
