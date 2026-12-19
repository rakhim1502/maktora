import { describe, expect, it } from 'vitest';
import { stagesFor } from '@/components/recipient/ceremony-context';
import { splitSignature } from '@/components/recipient/letter-doc';
import { blankDraft } from '@/features/letters/model';
import { decideAccess, surpriseIsDue, type StoredLetterAccess } from '@/features/recipient/access';
import { letterFromDraft } from '@/features/recipient/from-draft';
import type { RecipientMedia, RecipientSurprise } from '@/features/recipient/model';
import {
  cookieNames,
  lockFingerprint,
  readAttempts,
  signAttempts,
  signUnlock,
  UNLOCK_TTL_SECONDS,
  verifyUnlock,
} from '@/features/recipient/server/unlock-cookie';
import { daysUntil, timeLeft } from '@/features/recipient/time';

const NOW = new Date('2026-12-18T08:00:00Z');
const HOUR = 3_600_000;

const published = (fields: Partial<StoredLetterAccess> = {}): StoredLetterAccess => ({
  status: 'published',
  expiresAt: null,
  scheduledAt: null,
  lockType: 'none',
  ...fields,
});

describe('who may open a letter (decideAccess)', () => {
  const at = (letter: StoredLetterAccess | null, unlocked = false) =>
    decideAccess(letter, { now: NOW, unlocked }).state;

  it('an unknown link and a draft are both "not found"', () => {
    expect(at(null)).toBe('notFound');
    expect(at(published({ status: 'draft' }))).toBe('notFound');
  });

  it('a revoked link says so, even when it is also locked, expired or not yet due', () => {
    expect(
      at(
        published({
          status: 'revoked',
          lockType: 'question',
          expiresAt: new Date(NOW.getTime() - HOUR),
          scheduledAt: new Date(NOW.getTime() + HOUR),
        }),
      ),
    ).toBe('revoked');
  });

  it('expires at the exact moment, not a second later', () => {
    expect(at(published({ expiresAt: NOW }))).toBe('expired');
    expect(at(published({ expiresAt: new Date(NOW.getTime() + 1000) }))).toBe('open');
  });

  it('an expired letter says "expired" before "not yet" or the lock', () => {
    expect(
      at(
        published({
          expiresAt: new Date(NOW.getTime() - 1),
          scheduledAt: new Date(NOW.getTime() + HOUR),
          lockType: 'password',
        }),
      ),
    ).toBe('expired');
  });

  it('is not open before its reveal time, and opens at it', () => {
    const opensAt = new Date(NOW.getTime() + HOUR);
    expect(decideAccess(published({ scheduledAt: opensAt }), { now: NOW, unlocked: true })).toEqual(
      {
        state: 'notYet',
        opensAt,
      },
    );
    expect(at(published({ scheduledAt: NOW }))).toBe('open');
  });

  it('a scheduled letter shows its countdown before any lock is asked', () => {
    expect(
      at(published({ scheduledAt: new Date(NOW.getTime() + HOUR), lockType: 'question' })),
    ).toBe('notYet');
  });

  it('a locked letter stays locked until this browser has unlocked it', () => {
    expect(at(published({ lockType: 'password' }))).toBe('locked');
    expect(at(published({ lockType: 'question' }))).toBe('locked');
    expect(at(published({ lockType: 'question' }), true)).toBe('open');
  });

  it('an unlocked browser does not unlock a letter without a lock any further', () => {
    expect(at(published(), true)).toBe('open');
  });
});

describe('when the surprise may be sent (surpriseIsDue)', () => {
  it('surprises revealed by the ceremony order are always part of the letter', () => {
    expect(surpriseIsDue({ reveal: 'after_letter', revealAt: null }, NOW)).toBe(true);
    expect(surpriseIsDue({ reveal: 'after_photos', revealAt: null }, NOW)).toBe(true);
  });

  it('a surprise set to a time stays on the server until then', () => {
    expect(surpriseIsDue({ reveal: 'at_time', revealAt: new Date(NOW.getTime() + 1) }, NOW)).toBe(
      false,
    );
    expect(surpriseIsDue({ reveal: 'at_time', revealAt: NOW }, NOW)).toBe(true);
  });
});

describe('unlock and attempt cookies', () => {
  const secret = 'a-test-secret-that-is-long-enough-1234';
  const letterId = '7d3c1a0e-0000-4000-8000-000000000001';
  const fingerprint = lockFingerprint({
    type: 'question',
    passwordHash: null,
    question: 'Qayerda?',
  });

  it('names reveal nothing about the letter, and differ between letters', () => {
    const a = cookieNames(secret, letterId);
    const b = cookieNames(secret, '7d3c1a0e-0000-4000-8000-000000000002');
    expect(a.unlocked).toMatch(/^mk_u_[\w-]{16}$/);
    expect(a.attempts).toMatch(/^mk_t_[\w-]{16}$/);
    expect(a.unlocked).not.toContain(letterId.slice(0, 8));
    expect(a.unlocked).not.toBe(b.unlocked);
  });

  it('an unlock is valid for its letter and lock, until it lapses', () => {
    const value = signUnlock(secret, letterId, fingerprint, NOW);
    expect(verifyUnlock(secret, value, letterId, fingerprint, NOW)).toBe(true);
    const later = new Date(NOW.getTime() + UNLOCK_TTL_SECONDS * 1000);
    expect(verifyUnlock(secret, value, letterId, fingerprint, later)).toBe(false);
  });

  it('changing the lock, the letter or the secret invalidates an unlock', () => {
    const value = signUnlock(secret, letterId, fingerprint, NOW);
    const changed = lockFingerprint({ type: 'question', passwordHash: null, question: 'Qachon?' });
    expect(verifyUnlock(secret, value, letterId, changed, NOW)).toBe(false);
    expect(verifyUnlock(secret, value, `${letterId.slice(0, -1)}2`, fingerprint, NOW)).toBe(false);
    expect(verifyUnlock(`${secret}x`, value, letterId, fingerprint, NOW)).toBe(false);
  });

  it('a forged or extended unlock is refused', () => {
    const value = signUnlock(secret, letterId, fingerprint, NOW);
    const [expires, signature] = value.split('.');
    expect(
      verifyUnlock(secret, `${Number(expires) + 3600}.${signature}`, letterId, fingerprint, NOW),
    ).toBe(false);
    expect(verifyUnlock(secret, `${expires}.forged`, letterId, fingerprint, NOW)).toBe(false);
    expect(verifyUnlock(secret, undefined, letterId, fingerprint, NOW)).toBe(false);
    expect(verifyUnlock(secret, 'garbage', letterId, fingerprint, NOW)).toBe(false);
  });

  it('attempt counts round-trip, and a tampered count reads as zero', () => {
    expect(readAttempts(secret, signAttempts(secret, letterId, 2), letterId)).toBe(2);
    const [, signature] = signAttempts(secret, letterId, 2).split('.');
    expect(readAttempts(secret, `0.${signature}`, letterId)).toBe(0);
    expect(readAttempts(secret, undefined, letterId)).toBe(0);
    expect(readAttempts(secret, '-1.x', letterId)).toBe(0);
  });
});

describe('the ceremony order (stagesFor)', () => {
  const photo: RecipientMedia = {
    id: 'p',
    type: 'photo',
    caption: null,
    transcript: null,
    width: null,
    height: null,
    durationSeconds: null,
  };
  const voice: RecipientMedia = { ...photo, id: 'v', type: 'audio' };
  const surprise = (reveal: RecipientSurprise['reveal']): RecipientSurprise => ({
    kind: 'inner_envelope',
    confirmFirst: false,
    reveal,
    countdownTo: null,
    due: true,
    content: 'x',
  });
  const base = ['arrival', 'envelope', 'seal', 'opening', 'unfold', 'message'];

  it('a letter of words only goes straight from the message to the signature', () => {
    expect(stagesFor({ media: [], surprise: null })).toEqual([...base, 'signature']);
  });

  it('photos, then voice, then the surprise, then the signature', () => {
    expect(stagesFor({ media: [voice, photo], surprise: surprise('after_photos') })).toEqual([
      ...base,
      'gallery',
      'voice',
      'surprise',
      'signature',
    ]);
  });

  it('a surprise "after the letter" comes straight after the words', () => {
    expect(stagesFor({ media: [photo], surprise: surprise('after_letter') })).toEqual([
      ...base,
      'surprise',
      'gallery',
      'signature',
    ]);
  });
});

describe('signatures', () => {
  it('splits the closing from the name at the last comma', () => {
    expect(splitSignature('Doim seniki, Amir')).toEqual({ closing: 'Doim seniki,', name: 'Amir' });
    expect(splitSignature('Love, always, Amir')).toEqual({
      closing: 'Love, always,',
      name: 'Amir',
    });
  });

  it('a signature without a closing is all name', () => {
    expect(splitSignature('Amir')).toEqual({ closing: null, name: 'Amir' });
    expect(splitSignature('Amir,')).toEqual({ closing: null, name: 'Amir,' });
  });
});

describe('countdowns', () => {
  it('counts calendar days on the letter’s own clock', () => {
    // 23:30 in Tashkent on the 18th; the target is 00:30 on the 19th there.
    const now = new Date('2026-12-18T18:30:00Z');
    const target = new Date('2026-12-18T19:30:00Z');
    expect(daysUntil(target, now, 'Asia/Tashkent')).toBe(1);
    expect(daysUntil(target, now, 'UTC')).toBe(0);
    expect(daysUntil(now, target, 'Asia/Tashkent')).toBe(-1);
  });

  it('an unknown time zone falls back to UTC rather than failing', () => {
    expect(daysUntil(new Date('2026-12-20T00:00:00Z'), NOW, 'Not/AZone')).toBe(2);
  });

  it('splits what is left into days, hours and minutes, never below zero', () => {
    const target = new Date(NOW.getTime() + (2 * 24 + 3) * HOUR + 5 * 60_000 + 1);
    expect(timeLeft(target, NOW)).toMatchObject({ days: 2, hours: 3, minutes: 6 });
    expect(timeLeft(new Date(NOW.getTime() - HOUR), NOW)).toMatchObject({
      days: 0,
      hours: 0,
      minutes: 0,
      ms: 0,
    });
  });
});

describe('the studio preview’s letter (letterFromDraft)', () => {
  const author = { displayName: 'Amir', timeZone: 'Asia/Tashkent' };
  const draft = blankDraft('d', {
    recipientName: ' Leyla ',
    pages: [
      { id: '1', content: { type: 'doc', content: [] } },
      {
        id: '2',
        content: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Salom, Leyla' }] }],
        },
      },
    ],
    media: [
      {
        id: 'b',
        type: 'photo',
        status: 'ready',
        fileName: null,
        mimeType: 'image/png',
        size: 1,
        width: 1,
        height: 1,
        durationSeconds: null,
        caption: null,
        transcript: null,
        sortOrder: 2,
        url: 'blob:b',
      },
      {
        id: 'a',
        type: 'photo',
        status: 'ready',
        fileName: null,
        mimeType: 'image/png',
        size: 1,
        width: 1,
        height: 1,
        durationSeconds: null,
        caption: 'Samarqand',
        transcript: null,
        sortOrder: 1,
        url: 'blob:a',
      },
      {
        id: 'c',
        type: 'photo',
        status: 'pending',
        fileName: null,
        mimeType: 'image/png',
        size: 1,
        width: 1,
        height: 1,
        durationSeconds: null,
        caption: null,
        transcript: null,
        sortOrder: 0,
        url: null,
      },
    ],
    surprise: {
      kind: 'inner_envelope',
      content: ' Yostig‘ing ostiga qara. ',
      reveal: 'at_time',
      revealAt: { date: '2030-01-01', time: '09:00' },
      countdownTo: null,
      confirmFirst: true,
    },
  });

  it('matches what the recipient receives: names trimmed, empty pages dropped, ready media in order', () => {
    const letter = letterFromDraft(draft, author, NOW);
    expect(letter.recipientName).toBe('Leyla');
    expect(letter.senderName).toBe('Amir');
    expect(letter.pages).toHaveLength(1);
    expect(letter.words).toBe(2);
    expect(letter.media.map((m) => m.id)).toEqual(['a', 'b']);
    expect(letter.placeId).toBe('tashkent');
    expect(letter.theme.monogram).toBe('L');
  });

  it('shows the sender their surprise, even one set to open later', () => {
    expect(letterFromDraft(draft, author, NOW).surprise).toMatchObject({
      due: true,
      content: 'Yostig‘ing ostiga qara.',
      confirmFirst: true,
    });
  });

  it('an empty surprise is no surprise', () => {
    const empty = { ...draft, surprise: { ...draft.surprise!, content: '  ' } };
    expect(letterFromDraft(empty, author, NOW).surprise).toBeNull();
  });
});
