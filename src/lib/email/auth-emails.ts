import { createTranslator } from 'next-intl';
import en from '@/i18n/messages/en.json';
import uz from '@/i18n/messages/uz.json';
import { renderEmail } from './layout';

/**
 * Account emails (sign-up confirmation, sign-in link, password reset, email
 * change, re-authentication code), in the recipient account's language.
 * Text lives in the message catalogues under `emails`, so it is translated
 * and checked like the rest of the product.
 */

export const AUTH_EMAIL_KINDS = [
  'signup',
  'magiclink',
  'recovery',
  'emailChange',
  'reauthentication',
  // Not from Supabase: confirms an email added to a Telegram account (ours).
  'emailAdd',
] as const;
export type AuthEmailKind = (typeof AUTH_EMAIL_KINDS)[number];

export interface AuthEmailInput {
  kind: AuthEmailKind;
  locale: 'uz' | 'en';
  name?: string | null;
  /** The confirmation link (all kinds except reauthentication). */
  url?: string;
  /** The one-time code (reauthentication). */
  code?: string;
  /** emailChange, emailAdd: the address being changed to or added. */
  newEmail?: string;
}

export function renderAuthEmail(input: AuthEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const t = createTranslator({
    locale: input.locale,
    messages: input.locale === 'en' ? en : uz,
    namespace: 'emails',
  });
  const k = input.kind;
  const name = input.name?.trim();

  const paragraphs = [
    name ? t('greetingNamed', { name }) : t('greeting'),
    k === 'emailChange' || k === 'emailAdd'
      ? t(`${k}.body`, { email: input.newEmail ?? '' })
      : t(`${k}.body`),
  ];

  if (k === 'reauthentication') {
    if (!input.code) throw new Error('reauthentication email needs a code');
  } else if (!input.url) {
    throw new Error(`${k} email needs a link`);
  }

  const { html, text } = renderEmail({
    locale: input.locale,
    preheader: t(`${k}.preheader`),
    heading: t(`${k}.heading`),
    paragraphs,
    code: k === 'reauthentication' ? input.code : undefined,
    action:
      k === 'reauthentication'
        ? undefined
        : { label: t(`${k}.cta`), url: input.url!, fallbackLabel: t('linkFallback') },
    footer: t('footer'),
    tagline: t('tagline'),
  });

  return { subject: t(`${k}.subject`), html, text };
}
