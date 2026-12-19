import { isEmptyDoc, plainText, readingMinutes, wordCount } from '@/features/letters/document';
import type { StudioAuthor, StudioDraft } from '@/features/letters/model';
import { resolveTheme } from '@/features/letters/theme';
import { cityForZone, zoneFallbackName } from '@/features/letters/zones';
import { safeTimeZone } from '@/lib/utils/time';
import type { RecipientLetter } from './model';

/**
 * The draft as the recipient will receive it, for the studio's preview (S08).
 * Mirrors the server's mapping in server/load.ts, with two differences for
 * the sender's eyes: the surprise is always shown (even one set to open
 * later), and only media that finished uploading appear.
 */
export function letterFromDraft(
  draft: StudioDraft,
  author: StudioAuthor,
  now: Date,
): RecipientLetter {
  const recipientName = draft.recipientName?.trim() ?? '';
  const timeZone = safeTimeZone(author.timeZone);
  const pages = draft.pages.map((p) => p.content).filter((doc) => !isEmptyDoc(doc));
  const words = pages.reduce((sum, doc) => sum + wordCount(plainText(doc)), 0);
  const surprise = draft.surprise;
  const hasSurprise = surprise && (surprise.content.trim() || surprise.kind === 'countdown');

  return {
    recipientName,
    senderName: draft.senderName?.trim() || author.displayName?.trim() || '',
    theme: resolveTheme(draft.templateSlug, draft.theme, recipientName),
    fontStyle: draft.fontStyle,
    pages,
    signature: draft.signature?.trim() || null,
    placeId: cityForZone(timeZone),
    placeFallback: zoneFallbackName(timeZone),
    sealedAt: draft.publishedAt ?? now.toISOString(),
    firstOpenedAt: null,
    timeZone,
    media: draft.media
      .filter((m) => m.status === 'ready')
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m) => ({
        id: m.id,
        type: m.type,
        caption: m.caption,
        transcript: m.transcript,
        width: m.width,
        height: m.height,
        durationSeconds: m.durationSeconds,
      })),
    surprise: hasSurprise
      ? {
          kind: surprise.kind,
          confirmFirst: surprise.confirmFirst,
          reveal: surprise.reveal,
          countdownTo: surprise.countdownTo,
          due: true,
          content: surprise.content.trim(),
        }
      : null,
    words,
    minutes: readingMinutes(words),
    signatureStyle: author.signatureStyle ?? 'script',
    senderSees: author.analyticsLevel ?? 'full',
  };
}
