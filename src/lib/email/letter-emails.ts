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

export function renderLetterEmail(input: LetterEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const t = createTranslator({
    locale: input.locale,
    messages: input.locale === 'en' ? en : uz,
    namespace: 'emails',
  });
  const recipient = input.recipientName.trim();
  const sender = input.senderName?.trim() || null;

  if (input.kind === 'sealed') {
    const paragraphs = [
      sender ? t('greetingNamed', { name: sender }) : t('greeting'),
      input.opensAt
        ? t('letters.sealed.bodyScheduled', {
            name: recipient,
            when: formatWhen(input.opensAt, input.locale, input.timeZone),
          })
        : t('letters.sealed.bodyNow', { name: recipient }),
      t(`letters.sealed.delivery.${input.delivery}`, { name: recipient }),
    ];
    const { html, text } = renderEmail({
      locale: input.locale,
      preheader: t('letters.sealed.preheader', { name: recipient }),
      heading: t('letters.sealed.heading'),
      paragraphs,
      action: {
        label: t('letters.sealed.cta'),
        url: input.studioUrl,
        fallbackLabel: t('linkFallback'),
      },
      footer: t('footer'),
      tagline: t('tagline'),
    });
    return { subject: t('letters.sealed.subject', { name: recipient }), html, text };
  }

  if (input.kind === 'forYou') {
    const from = sender ?? t('letters.forYou.someone');
    const paragraphs = [
      t('greetingNamed', { name: recipient }),
      t('letters.forYou.body', { sender: from }),
      ...(input.locked ? [t('letters.forYou.locked', { sender: from })] : []),
    ];
    const { html, text } = renderEmail({
      locale: input.locale,
      preheader: t('letters.forYou.preheader', { sender: from }),
      heading: t('letters.forYou.heading'),
      paragraphs,
      action: {
        label: t('letters.forYou.cta'),
        url: input.letterUrl,
        fallbackLabel: t('linkFallback'),
      },
      footer: t('letters.forYou.footer', { sender: from }),
      tagline: t('tagline'),
    });
    return { subject: t('letters.forYou.subject', { sender: from }), html, text };
  }

  if (input.kind === 'reminder') {
    const when = formatWhen(input.opensAt, input.locale, input.timeZone);
    const { html, text } = renderEmail({
      locale: input.locale,
      preheader: t('letters.reminder.preheader', { name: recipient }),
      heading: t('letters.reminder.heading'),
      paragraphs: [
        sender ? t('greetingNamed', { name: sender }) : t('greeting'),
        t('letters.reminder.body', { name: recipient, when }),
        t('letters.reminder.edit'),
      ],
      action: {
        label: t('letters.reminder.cta'),
        url: input.editUrl,
        fallbackLabel: t('linkFallback'),
      },
      footer: t('letters.reminder.footer'),
      tagline: t('tagline'),
    });
    return { subject: t('letters.reminder.subject', { name: recipient }), html, text };
  }

  if (input.kind === 'opened') {
    const { html, text } = renderEmail({
      locale: input.locale,
      preheader: t('letters.opened.preheader', { name: recipient }),
      heading: t('letters.opened.heading', { name: recipient }),
      paragraphs: [
        sender ? t('greetingNamed', { name: sender }) : t('greeting'),
        t('letters.opened.body', { name: recipient }),
      ],
      action: {
        label: t('letters.opened.cta'),
        url: input.dashboardUrl,
        fallbackLabel: t('linkFallback'),
      },
      footer: t('footer'),
      tagline: t('tagline'),
    });
    return { subject: t('letters.opened.subject', { name: recipient }), html, text };
  }

  if (input.kind === 'reaction') {
    const reactions = createTranslator({
      locale: input.locale,
      messages: input.locale === 'en' ? en : uz,
      namespace: 'recipient.signature.reactions',
    });
    const { html, text } = renderEmail({
      locale: input.locale,
      preheader: t('letters.reaction.preheader', { name: recipient }),
      heading: t('letters.reaction.heading', { name: recipient }),
      paragraphs: [
        sender ? t('greetingNamed', { name: sender }) : t('greeting'),
        t('letters.reaction.body', { name: recipient, reaction: reactions(input.reaction) }),
        ...(input.wroteMessage ? [t('letters.reaction.wrote', { name: recipient })] : []),
      ],
      action: {
        label: t('letters.reaction.cta'),
        url: input.dashboardUrl,
        fallbackLabel: t('linkFallback'),
      },
      footer: t('footer'),
      tagline: t('tagline'),
    });
    return { subject: t('letters.reaction.subject', { name: recipient }), html, text };
  }

  const { html, text } = renderEmail({
    locale: input.locale,
    preheader: t('letters.revealed.preheader', { name: recipient }),
    heading: t('letters.revealed.heading', { name: recipient }),
    paragraphs: [
      sender ? t('greetingNamed', { name: sender }) : t('greeting'),
      t('letters.revealed.body', { name: recipient }),
    ],
    action: {
      label: t('letters.revealed.cta'),
      url: input.dashboardUrl,
      fallbackLabel: t('linkFallback'),
    },
    footer: t('footer'),
    tagline: t('tagline'),
  });
  return { subject: t('letters.revealed.subject', { name: recipient }), html, text };
}
