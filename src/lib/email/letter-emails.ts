import { createTranslator } from 'next-intl';
import en from '@/i18n/messages/en.json';
import uz from '@/i18n/messages/uz.json';
import { safeTimeZone } from '@/lib/utils/time';
import { renderEmail } from './layout';

/**
 * Emails about letters. None of them contains a word of the letter itself:
 * - sealed:   to the sender, confirming the seal (links to their studio page,
 *             never to the letter, so the inbox holds no key to it);
 * - forYou:   to the recipient when the sender chose email delivery — the one
 *             email that carries the letter's link;
 * - reminder: to the sender the evening before a scheduled letter opens, if
 *             they asked for it, while there is still time to change a word;
 * - revealed: to the sender when a scheduled letter's opening time arrives;
 * - opened:   to the sender when the recipient first opens the letter;
 * - reaction: to the sender when the recipient replies. It names the chosen
 *             reaction only; a written reply is read in the archive, so the
 *             recipient's words do not sit in an inbox.
 */

export type LetterEmailKind = 'sealed' | 'forYou' | 'reminder' | 'revealed' | 'opened' | 'reaction';
export type ReactionEmailKey = 'smiling' | 'tearful' | 'callMe' | 'keepForever';

interface Base {
  locale: 'uz' | 'en';
}

export type LetterEmailInput = Base &
  (
    | {
        kind: 'sealed';
        senderName: string | null;
        recipientName: string;
        /** Opening time, or null if it opens at once. */
        opensAt: Date | null;
        timeZone: string;
        delivery: 'link' | 'emailNow' | 'emailLater' | 'emailFailed';
        studioUrl: string;
      }
    | {
        kind: 'forYou';
        senderName: string | null;
        recipientName: string;
        locked: boolean;
        letterUrl: string;
      }
    | {
        kind: 'reminder';
        senderName: string | null;
        recipientName: string;
        opensAt: Date;
        timeZone: string;
        editUrl: string;
      }
    | {
        kind: 'revealed' | 'opened';
        senderName: string | null;
        recipientName: string;
        dashboardUrl: string;
      }
    | {
        kind: 'reaction';
        senderName: string | null;
        recipientName: string;
        reaction: ReactionEmailKey;
        wroteMessage: boolean;
        dashboardUrl: string;
      }
  );

function formatWhen(date: Date, locale: 'uz' | 'en', timeZone: string): string {
  return new Intl.DateTimeFormat(locale === 'uz' ? 'uz' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: safeTimeZone(timeZone),
  }).format(date);
}

/**
 * What a letter notification says, before it is laid out for a channel: the
 * email (renderLetterEmail) and the Telegram message (lib/telegram) share it.
 */
export interface LetterMessageParts {
  subject: string;
  preheader: string;
  heading: string;
  /** "Assalomu alaykum, …" — emails open with it; short messages leave it out. */
  greeting: string;
  paragraphs: string[];
  action: { label: string; url: string };
  footer: string;
}

export function letterMessageParts(input: LetterEmailInput): LetterMessageParts {
  const t = createTranslator({
    locale: input.locale,
    messages: input.locale === 'en' ? en : uz,
    namespace: 'emails',
  });
  const recipient = input.recipientName.trim();
  const sender = input.senderName?.trim() || null;
  const greeting = sender ? t('greetingNamed', { name: sender }) : t('greeting');

  switch (input.kind) {
    case 'sealed':
      return {
        subject: t('letters.sealed.subject', { name: recipient }),
        preheader: t('letters.sealed.preheader', { name: recipient }),
        heading: t('letters.sealed.heading'),
        greeting,
        paragraphs: [
          input.opensAt
            ? t('letters.sealed.bodyScheduled', {
                name: recipient,
                when: formatWhen(input.opensAt, input.locale, input.timeZone),
              })
            : t('letters.sealed.bodyNow', { name: recipient }),
          t(`letters.sealed.delivery.${input.delivery}`, { name: recipient }),
        ],
        action: { label: t('letters.sealed.cta'), url: input.studioUrl },
        footer: t('footer'),
      };
    case 'forYou': {
      const from = sender ?? t('letters.forYou.someone');
      return {
        subject: t('letters.forYou.subject', { sender: from }),
        preheader: t('letters.forYou.preheader', { sender: from }),
        heading: t('letters.forYou.heading'),
        greeting: t('greetingNamed', { name: recipient }),
        paragraphs: [
          t('letters.forYou.body', { sender: from }),
          ...(input.locked ? [t('letters.forYou.locked', { sender: from })] : []),
        ],
        action: { label: t('letters.forYou.cta'), url: input.letterUrl },
        footer: t('letters.forYou.footer', { sender: from }),
      };
    }
    case 'reminder': {
      const when = formatWhen(input.opensAt, input.locale, input.timeZone);
      return {
        subject: t('letters.reminder.subject', { name: recipient }),
        preheader: t('letters.reminder.preheader', { name: recipient }),
        heading: t('letters.reminder.heading'),
        greeting,
        paragraphs: [
          t('letters.reminder.body', { name: recipient, when }),
          t('letters.reminder.edit'),
        ],
        action: { label: t('letters.reminder.cta'), url: input.editUrl },
        footer: t('letters.reminder.footer'),
      };
    }
    case 'opened':
      return {
        subject: t('letters.opened.subject', { name: recipient }),
        preheader: t('letters.opened.preheader', { name: recipient }),
        heading: t('letters.opened.heading', { name: recipient }),
        greeting,
        paragraphs: [t('letters.opened.body', { name: recipient })],
        action: { label: t('letters.opened.cta'), url: input.dashboardUrl },
        footer: t('footer'),
      };
    case 'reaction': {
      const reactions = createTranslator({
        locale: input.locale,
        messages: input.locale === 'en' ? en : uz,
        namespace: 'recipient.signature.reactions',
      });
      return {
        subject: t('letters.reaction.subject', { name: recipient }),
        preheader: t('letters.reaction.preheader', { name: recipient }),
        heading: t('letters.reaction.heading', { name: recipient }),
        greeting,
        paragraphs: [
          t('letters.reaction.body', { name: recipient, reaction: reactions(input.reaction) }),
          ...(input.wroteMessage ? [t('letters.reaction.wrote', { name: recipient })] : []),
        ],
        action: { label: t('letters.reaction.cta'), url: input.dashboardUrl },
        footer: t('footer'),
      };
    }
    case 'revealed':
      return {
        subject: t('letters.revealed.subject', { name: recipient }),
        preheader: t('letters.revealed.preheader', { name: recipient }),
        heading: t('letters.revealed.heading', { name: recipient }),
        greeting,
        paragraphs: [t('letters.revealed.body', { name: recipient })],
        action: { label: t('letters.revealed.cta'), url: input.dashboardUrl },
        footer: t('footer'),
      };
  }
}

export function renderLetterEmail(input: LetterEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const parts = letterMessageParts(input);
  const t = createTranslator({
    locale: input.locale,
    messages: input.locale === 'en' ? en : uz,
    namespace: 'emails',
  });
  const { html, text } = renderEmail({
    locale: input.locale,
    preheader: parts.preheader,
    heading: parts.heading,
    paragraphs: [parts.greeting, ...parts.paragraphs],
    action: { ...parts.action, fallbackLabel: t('linkFallback') },
    footer: parts.footer,
    tagline: t('tagline'),
  });
  return { subject: parts.subject, html, text };
}
