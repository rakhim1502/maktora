import 'server-only';
import { getTranslations } from 'next-intl/server';
import { docFromText, readingMinutes, wordCount } from '@/features/letters/document';
import { resolveTheme } from '@/features/letters/theme';
import type { Locale } from '@/i18n/routing';
import type { RecipientLetter } from './model';

/** The token of the designed sample letter; real tokens are 43 base64url characters. */
export const SAMPLE_TOKEN = 'sample';

/**
 * The sample letter from the design (R01–R10: Leyla, from Amir), built from
 * the translations. A clearly labelled design preview, not a real letter:
 * its dates are "today" and nothing it does is recorded.
 */
export async function sampleLetter(locale: Locale, now = new Date()): Promise<RecipientLetter> {
  const t = await getTranslations({ locale, namespace: 'recipient.sample' });
  const text = (['p1', 'p2', 'p3', 'p4'] as const).map((key) => t(`paragraphs.${key}`)).join('\n');
  const words = wordCount(text);
  const recipientName = t('recipient');
  return {
    recipientName,
    senderName: t('sender'),
    theme: resolveTheme('oq-ahd', {}, recipientName),
    fontStyle: 'serif',
    pages: [docFromText(text)],
    signature: t('signature'),
    placeId: 'tashkent',
    placeFallback: '',
    sealedAt: new Date(now.getTime() - 3 * 86_400_000).toISOString(),
    firstOpenedAt: null,
    timeZone: 'Asia/Tashkent',
    media: [],
    surprise: {
      kind: 'inner_envelope',
      confirmFirst: true,
      reveal: 'after_photos',
      countdownTo: null,
      due: true,
      content: t('surprise'),
    },
    words,
    minutes: readingMinutes(words),
    signatureStyle: 'script',
    senderSees: 'full',
  };
}
