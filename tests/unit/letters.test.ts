import { describe, expect, it } from 'vitest';
import {
  EMPTY_DOC,
  PAGE_TEXT_MAX,
  docFromText,
  excerpt,
  isEmptyDoc,
  letterDocSchema,
  photoIds,
  plainText,
  readingMinutes,
  wordCount,
} from '@/features/letters/document';
import { normalizeAnswer, lockInputSchema } from '@/features/letters/lock';
import { blankDraft, type StudioDraft } from '@/features/letters/model';
import { dative } from '@/features/letters/names';
import { checkReadiness, hasBlockers } from '@/features/letters/readiness';
import { linkExpiresAt, timeUntil, utcToZoned, zonedToUtc } from '@/features/letters/schedule';
import { draftPatchSchema, surpriseInputSchema } from '@/features/letters/schemas';
import { displayUrl, letterUrl, shareTargets } from '@/features/letters/share';
import {
  STUDIO_STEPS,
  nextStep,
  previousStep,
  stepNumber,
  studioPath,
} from '@/features/letters/steps';
import { parseThemeOverrides, resolveTheme } from '@/features/letters/theme';
import { STUDIO_CITIES, cityForZone, zoneFallbackName } from '@/features/letters/zones';
import { cleanFileName, contentMatches, kindAccepts, sniffMediaType } from '@/features/media/rules';
import type { PlanLimits } from '@/config/plans';
import { formatLetterDate } from '@/lib/utils/letter-date';

const LIMITS: PlanLimits = {
  lettersPerPeriod: null,
  photosPerLetter: 20,
  voiceNoteSeconds: 120,
  film: true,
  hiddenPage: true,
  locksAndScheduling: true,
  atelierTemplates: true,
  analytics: true,
  linkLifetimeDays: null,
};

const PAGE_ID = '11111111-1111-4111-8111-111111111111';

function readyDraft(fields: Partial<StudioDraft> = {}): StudioDraft {
  return blankDraft('22222222-2222-4222-8222-222222222222', {
    recipientName: 'Leyla',
    pages: [{ id: PAGE_ID, content: docFromText('O‘n yil oldin…') }],
    ...fields,
  });
}

describe('letter documents', () => {
  it('counts words and reading time from paragraphs only', () => {
    const doc = {
      type: 'doc' as const,
      content: [
        { type: 'paragraph' as const, content: [{ type: 'text' as const, text: 'Salom, Leyla.' }] },
        { type: 'pause' as const },
        { type: 'photo' as const, attrs: { mediaId: PAGE_ID } },
        {
          type: 'paragraph' as const,
          content: [{ type: 'text' as const, text: 'Seni sog‘indim.' }],
        },
      ],
    };
    expect(plainText(doc)).toBe('Salom, Leyla.\n\nSeni sog‘indim.');
    expect(wordCount(plainText(doc))).toBe(4);
    expect(readingMinutes(4)).toBe(1);
    expect(readingMinutes(1000)).toBe(5);
    expect(photoIds(doc)).toEqual([PAGE_ID]);
    expect(isEmptyDoc(EMPTY_DOC)).toBe(true);
    expect(isEmptyDoc(doc)).toBe(false);
  });

  it('accepts only paragraphs, bold, italic, pauses and photos', () => {
    expect(letterDocSchema.safeParse(docFromText('Bir\nIkki')).success).toBe(true);
    const heading = { type: 'doc', content: [{ type: 'heading', content: [] }] };
    expect(letterDocSchema.safeParse(heading).success).toBe(false);
    const link = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link' }] }] },
      ],
    };
    expect(letterDocSchema.safeParse(link).success).toBe(false);
    const badPhoto = { type: 'doc', content: [{ type: 'photo', attrs: { mediaId: '../etc' } }] };
    expect(letterDocSchema.safeParse(badPhoto).success).toBe(false);
  });

  it('refuses a page longer than the limit', () => {
    expect(letterDocSchema.safeParse(docFromText('a'.repeat(PAGE_TEXT_MAX))).success).toBe(true);
    expect(letterDocSchema.safeParse(docFromText('a'.repeat(PAGE_TEXT_MAX + 1))).success).toBe(
      false,
    );
  });

  it('shortens excerpts with an ellipsis', () => {
    expect(excerpt(docFromText('a'.repeat(300)), 10)).toBe(`${'a'.repeat(10)}…`);
    expect(excerpt(docFromText('qisqa'), 10)).toBe('qisqa');
  });
});

describe('recipient names', () => {
  it.each([
    ['Leyla', 'Leylaga'],
    ['Farhod', 'Farhodga'],
    ['Malik', 'Malikka'],
    ['Oqbuloq', 'Oqbuloqqa'],
    ['  Oyijon ', 'Oyijonga'],
    ['Dr. Yusupova', 'Dr. Yusupovaga'],
    ['Dr.', 'Dr.'],
    ['', ''],
  ])('%s → %s', (name, expected) => {
    expect(dative(name)).toBe(expected);
  });
});

describe('studio steps', () => {
  it('runs from occasion to review in nine steps', () => {
    expect(STUDIO_STEPS).toHaveLength(9);
    expect(stepNumber('occasion')).toBe(1);
    expect(stepNumber('review')).toBe(9);
    expect(previousStep('occasion')).toBeNull();
    expect(nextStep('review')).toBeNull();
    expect(nextStep('letter')).toBe('media');
    expect(studioPath('abc', 'sent')).toBe('/create/abc/sent');
  });
});

describe('stationery', () => {
  it('stamps the recipient’s initial unless a monogram is chosen', () => {
    expect(resolveTheme('oq-ahd', {}, 'leyla').monogram).toBe('L');
    expect(resolveTheme('oq-ahd', { monogram: 'AM' }, 'Leyla').monogram).toBe('AM');
    expect(resolveTheme('oq-ahd', {}, null).monogram).toBe('V');
  });

  it('applies palette overrides over the template and maps them to colours', () => {
    const theme = resolveTheme('oq-ahd', { paper: 'night', wax: 'gold' }, 'Leyla');
    expect(theme.paper).toBe('night');
    expect(theme.colors.paper).toBe('#2F2A27');
    expect(theme.colors.seal).toBe('#B49A70');
    expect(theme.liner).toBe('burgundy');
  });

  it('falls back to the default template for an unknown slug', () => {
    expect(resolveTheme('no-such-template', {}).paper).toBe(resolveTheme('oq-ahd', {}).paper);
  });

  it('ignores stored overrides that are not palette keys', () => {
    expect(
      parseThemeOverrides({ paper: '#ff0000', wax: 'gold', monogram: '<b>', extra: 1 }),
    ).toEqual({ wax: 'gold' });
    expect(parseThemeOverrides(null)).toEqual({});
  });
});

describe('scheduled openings', () => {
  it('converts a local time in the recipient’s zone to UTC and back', () => {
    const utc = zonedToUtc({ date: '2026-12-18', time: '08:00' }, 'Asia/Tashkent');
    expect(utc?.toISOString()).toBe('2026-12-18T03:00:00.000Z');
    expect(utcToZoned(utc!, 'Asia/Tashkent')).toEqual({ date: '2026-12-18', time: '08:00' });
    const ny = zonedToUtc({ date: '2026-07-01', time: '09:30' }, 'America/New_York');
    expect(ny?.toISOString()).toBe('2026-07-01T13:30:00.000Z');
  });

  it('counts down in days and hours, never below zero', () => {
    const now = new Date('2026-12-15T17:00:00Z');
    expect(timeUntil(new Date('2026-12-18T07:30:00Z'), now)).toEqual({
      days: 2,
      hours: 14,
      minutes: 30,
    });
    expect(timeUntil(new Date('2026-12-01T00:00:00Z'), now)).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
    });
  });

  it('closes links according to the chosen expiry and the plan', () => {
    const publishedAt = new Date('2026-12-01T00:00:00Z');
    const scheduledAt = new Date('2027-01-01T00:00:00Z');
    const base = { publishedAt, scheduledAt: null, firstOpenedAt: null, planLifetimeDays: null };
    expect(linkExpiresAt({ ...base, policy: 'never' })).toBeNull();
    expect(linkExpiresAt({ ...base, policy: 'after_30_days' })?.toISOString()).toBe(
      '2026-12-31T00:00:00.000Z',
    );
    // Thirty days from when it can be read, not from sealing.
    expect(linkExpiresAt({ ...base, scheduledAt, policy: 'after_30_days' })?.toISOString()).toBe(
      '2027-01-31T00:00:00.000Z',
    );
    expect(linkExpiresAt({ ...base, policy: 'after_first_open' })).toBeNull();
    expect(
      linkExpiresAt({
        ...base,
        policy: 'after_first_open',
        firstOpenedAt: new Date('2026-12-05T10:00:00Z'),
      })?.toISOString(),
    ).toBe('2026-12-06T10:00:00.000Z');
    expect(linkExpiresAt({ ...base, policy: 'never', planLifetimeDays: 7 })?.toISOString()).toBe(
      '2026-12-08T00:00:00.000Z',
    );
  });
});

describe('locks', () => {
  it('compares answers without case, apostrophe style, spacing or end punctuation', () => {
    expect(normalizeAnswer('  Chilonzor  YO‘LI! ')).toBe(normalizeAnswer("chilonzor yo'li"));
    expect(normalizeAnswer('Ma’rifat')).toBe(normalizeAnswer("ma'rifat"));
    expect(normalizeAnswer('«Metro»')).toBe('metro');
    expect(normalizeAnswer('!!!')).toBe('');
  });

  it('validates what the studio submits', () => {
    expect(lockInputSchema.safeParse({ type: 'password', password: 'abc' }).success).toBe(false);
    expect(lockInputSchema.safeParse({ type: 'password', password: 'abcd' }).success).toBe(true);
    expect(lockInputSchema.safeParse({ type: 'password' }).success).toBe(true);
    expect(
      lockInputSchema.safeParse({ type: 'question', question: ' ', answers: ['x'] }).success,
    ).toBe(false);
    expect(
      lockInputSchema.safeParse({ type: 'question', question: 'Qayerda?', answers: ['?'] }).success,
    ).toBe(false);
    expect(
      lockInputSchema.safeParse({ type: 'question', question: 'Qayerda?', answers: ['metro'] })
        .success,
    ).toBe(true);
  });
});

describe('draft patches', () => {
  it('trims names and turns empty text into null', () => {
    const parsed = draftPatchSchema.parse({
      recipientName: '  Leyla   Karimova ',
      senderName: '   ',
    });
    expect(parsed.recipientName).toBe('Leyla Karimova');
    expect(parsed.senderName).toBeNull();
  });

  it('refuses unknown fields, bad zones and malformed pages', () => {
    expect(draftPatchSchema.safeParse({ status: 'published' }).success).toBe(false);
    expect(draftPatchSchema.safeParse({ ownerId: 'x' }).success).toBe(false);
    expect(
      draftPatchSchema.safeParse({
        schedule: { date: '2026-12-18', time: '08:00', timeZone: 'Mars/Base' },
      }).success,
    ).toBe(false);
    expect(
      draftPatchSchema.safeParse({ pages: [{ id: 'not-a-uuid', content: EMPTY_DOC }] }).success,
    ).toBe(false);
    expect(draftPatchSchema.safeParse({ theme: { paper: '#000' } }).success).toBe(false);
  });

  it('keeps surprise content within 140 characters', () => {
    const parsed = surpriseInputSchema.parse({
      kind: 'inner_envelope',
      content: `  ${'a'.repeat(200)}`,
      reveal: 'after_letter',
      revealAt: null,
      countdownTo: null,
      confirmFirst: true,
    });
    expect(parsed.content).toHaveLength(140);
  });
});

describe('readiness to seal', () => {
  const now = new Date('2026-12-17T12:00:00Z');

  it('blocks an empty draft and names what is missing', () => {
    const issues = checkReadiness({
      draft: blankDraft('x'),
      limits: LIMITS,
      canPublish: true,
      now,
    });
    expect(issues.map((i) => i.code)).toEqual(['recipientMissing', 'letterEmpty']);
    expect(hasBlockers(issues)).toBe(true);
  });

  it('lets a complete letter be sealed', () => {
    expect(checkReadiness({ draft: readyDraft(), limits: LIMITS, canPublish: true, now })).toEqual(
      [],
    );
  });

  it('warns about failed uploads without blocking', () => {
    const draft = readyDraft({
      media: [
        {
          id: 'm1',
          type: 'photo',
          status: 'failed',
          fileName: 'a.jpg',
          mimeType: 'image/jpeg',
          size: 1,
          width: null,
          height: null,
          durationSeconds: null,
          caption: null,
          transcript: null,
          sortOrder: 0,
          url: null,
        },
      ],
    });
    const issues = checkReadiness({ draft, limits: LIMITS, canPublish: true, now });
    expect(issues).toEqual([{ code: 'mediaFailed', step: 'media', severity: 'warning', count: 1 }]);
    expect(hasBlockers(issues)).toBe(false);
  });

  it('blocks a past opening time, a lock without a secret, an invalid email and an empty account', () => {
    const draft = readyDraft({
      schedule: { date: '2026-12-01', time: '08:00', timeZone: 'Asia/Tashkent' },
      lock: {
        type: 'question',
        hasPassword: false,
        question: 'Qayerda?',
        hint: null,
        answerCount: 0,
      },
      deliveryChannel: 'email',
      recipientEmail: 'leyla@',
    });
    const codes = checkReadiness({ draft, limits: LIMITS, canPublish: false, now }).map(
      (i) => i.code,
    );
    expect(codes).toEqual([
      'recipientEmailInvalid',
      'answersMissing',
      'scheduleInPast',
      'noLetterLeft',
    ]);
  });

  it('holds plan features to the plan', () => {
    const draft = readyDraft({
      lock: { type: 'password', hasPassword: true, question: null, hint: null, answerCount: 0 },
      surprise: {
        kind: 'hidden_page',
        content: 'Yana bir sahifa',
        reveal: 'after_letter',
        revealAt: null,
        countdownTo: null,
        confirmFirst: true,
      },
    });
    const codes = checkReadiness({
      draft,
      limits: { ...LIMITS, hiddenPage: false, locksAndScheduling: false, atelierTemplates: false },
      canPublish: true,
      now,
    }).map((i) => i.code);
    expect(codes).toEqual(['templateNotIncluded', 'hiddenPageNotIncluded', 'locksNotIncluded']);
  });
});

describe('uploaded media', () => {
  const bytes = (...values: number[]) => {
    const out = new Uint8Array(32);
    out.set(values);
    return out;
  };
  const ascii = (text: string, at = 0, into = new Uint8Array(32)) => {
    into.set(
      [...text].map((c) => c.charCodeAt(0)),
      at,
    );
    return into;
  };

  it('recognises files by their first bytes', () => {
    expect(sniffMediaType(bytes(0xff, 0xd8, 0xff, 0xe0))?.family).toBe('jpeg');
    expect(sniffMediaType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.family).toBe(
      'png',
    );
    expect(sniffMediaType(ascii('WEBP', 8, ascii('RIFF')))?.family).toBe('webp');
    expect(sniffMediaType(bytes(0x1a, 0x45, 0xdf, 0xa3))?.family).toBe('webm');
    expect(sniffMediaType(ascii('ftypisom', 4))?.family).toBe('mp4');
    expect(sniffMediaType(ascii('ftypqt  ', 4))?.family).toBe('quicktime');
    expect(sniffMediaType(ascii('<html><script>'))).toBeNull();
  });

  it('accepts a file only when its content matches the declared type', () => {
    const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0);
    expect(contentMatches(jpeg, 'image/jpeg')).toBe(true);
    expect(contentMatches(jpeg, 'image/png')).toBe(false);
    expect(contentMatches(ascii('<svg onload=alert(1)>'), 'image/png')).toBe(false);
    expect(contentMatches(bytes(0x1a, 0x45, 0xdf, 0xa3), 'audio/webm;codecs=opus')).toBe(true);
  });

  it('accepts only the formats each kind allows', () => {
    expect(kindAccepts('photo', 'image/jpeg')).toBe(true);
    expect(kindAccepts('photo', 'image/svg+xml')).toBe(false);
    expect(kindAccepts('photo', 'image/heic')).toBe(false);
    expect(kindAccepts('audio', 'audio/webm;codecs=opus')).toBe(true);
    expect(kindAccepts('video', 'video/x-msvideo')).toBe(false);
  });

  it('keeps file names safe to show', () => {
    expect(cleanFileName('C:\\Users\\a\\to‘y.jpg')).toBe('to‘y.jpg');
    expect(cleanFileName('../../<script>x.png')).toBe('scriptx.png');
    expect(cleanFileName('\u202Egpj.exe')).toBe('gpj.exe');
    expect(cleanFileName('')).toBe('file');
    expect(cleanFileName('a'.repeat(300))).toHaveLength(120);
  });
});

describe('sharing', () => {
  it('builds the recipient link per language', () => {
    expect(letterUrl('https://maktora.uz/', 'abc')).toBe('https://maktora.uz/letter/abc');
    expect(letterUrl('https://maktora.uz', 'abc', 'en')).toBe('https://maktora.uz/en/letter/abc');
    expect(displayUrl('https://maktora.uz/letter/abc')).toBe('maktora.uz/letter/abc');
  });

  it('fills the sender’s own apps with the link, encoded', () => {
    const t = shareTargets('https://maktora.uz/letter/a&b', 'Senga xat bor.', 'Sizga xat bor');
    expect(t.whatsapp).toBe(
      `https://wa.me/?text=${encodeURIComponent('Senga xat bor.\nhttps://maktora.uz/letter/a&b')}`,
    );
    expect(t.telegram).toContain(`url=${encodeURIComponent('https://maktora.uz/letter/a&b')}`);
    expect(t.email.startsWith('mailto:?subject=')).toBe(true);
    expect(t.messages.startsWith('sms:?&body=')).toBe(true);
  });
});

describe('dates on letters', () => {
  const at = new Date('2026-12-18T03:00:00Z');

  it('writes Uzbek dates without relying on the browser’s Uzbek data', () => {
    expect(formatLetterDate(at, 'uz', 'Asia/Tashkent')).toBe('18-dekabr');
    expect(formatLetterDate(at, 'uz', 'Asia/Tashkent', { weekday: 'long', time: true })).toBe(
      '18-dekabr, juma, 08:00',
    );
    expect(
      formatLetterDate(at, 'uz', 'Asia/Tashkent', {
        weekday: 'short',
        shortMonth: true,
        time: true,
      }),
    ).toBe('Ju, 18-dek, 08:00');
    expect(formatLetterDate(at, 'uz', 'America/New_York')).toBe('17-dekabr');
    expect(formatLetterDate(at, 'uz', 'UTC', { year: true })).toBe('2026-yil 18-dekabr');
  });

  it('writes English dates in British order', () => {
    expect(formatLetterDate(at, 'en', 'Asia/Tashkent')).toBe('18 December');
  });
});

describe('opening cities', () => {
  it('maps zones to cities and names unlisted zones from their id', () => {
    expect(cityForZone('Asia/Tashkent')).toBe('tashkent');
    expect(cityForZone('Pacific/Fiji')).toBeNull();
    expect(zoneFallbackName('America/Port_of_Spain')).toBe('Port of Spain');
    for (const city of STUDIO_CITIES) {
      expect(() => new Intl.DateTimeFormat('en', { timeZone: city.zone })).not.toThrow();
    }
  });
});
