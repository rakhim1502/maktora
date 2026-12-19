import { describe, expect, it } from 'vitest';
import {
  fixtureCounts,
  fixtureDesk,
  fixtureOverview,
  fixturePage,
} from '@/features/dashboard/fixtures';
import {
  cleanSearch,
  formatDuration,
  isLetterTab,
  letterState,
  measuredSeconds,
  parsePage,
  summarizeActivity,
  titleFromDoc,
  TITLE_MAX,
  type ActivityInput,
} from '@/features/dashboard/model';
import { EMPTY_DOC, type LetterDoc } from '@/features/letters/document';
import { isReminderDue, reminderSendAt, retentionCutoff } from '@/features/letters/schedule';
import {
  analyticsLevelFrom,
  analyticsLevelOf,
  analyticsSwitches,
  matchesDeletePhrase,
} from '@/features/profiles/settings';
import { renderLetterEmail } from '@/lib/email/letter-emails';

const NOW = new Date('2026-12-19T12:00:00Z');
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000).toISOString();

function doc(text: string): LetterDoc {
  return {
    ...EMPTY_DOC,
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  } as LetterDoc;
}

describe('letterState', () => {
  const base = { scheduledAt: null, firstOpenedAt: null, expiresAt: null };
  it('reads drafts and revoked links from the status', () => {
    expect(letterState({ ...base, status: 'draft' }, NOW)).toBe('draft');
    expect(letterState({ ...base, status: 'revoked', firstOpenedAt: hours(-1) }, NOW)).toBe(
      'revoked',
    );
  });
  it('works out the rest from dates, opened first', () => {
    expect(letterState({ ...base, status: 'published' }, NOW)).toBe('delivered');
    expect(letterState({ ...base, status: 'published', scheduledAt: hours(5) }, NOW)).toBe(
      'scheduled',
    );
    expect(letterState({ ...base, status: 'published', scheduledAt: hours(-5) }, NOW)).toBe(
      'delivered',
    );
    expect(letterState({ ...base, status: 'published', expiresAt: hours(-1) }, NOW)).toBe(
      'expired',
    );
    expect(
      letterState(
        { ...base, status: 'published', firstOpenedAt: hours(-2), expiresAt: hours(-1) },
        NOW,
      ),
    ).toBe('opened');
  });
});

describe('search and paging input', () => {
  it('drops characters with a meaning in a PostgREST filter', () => {
    expect(cleanSearch('Leyla,(status.eq.draft)*%_\\:"')).toBe('Leyla status.eq.draft');
    expect(cleanSearch('  a   b ')).toBe('a b');
    expect(cleanSearch(42)).toBe('');
    expect(cleanSearch('x'.repeat(100))).toHaveLength(60);
  });
  it('accepts only sensible page numbers and known tabs', () => {
    expect(parsePage('3')).toBe(3);
    expect(parsePage('0')).toBe(1);
    expect(parsePage('-2')).toBe(1);
    expect(parsePage('abc')).toBe(1);
    expect(parsePage(['2'])).toBe(1);
    expect(isLetterTab('drafts')).toBe(true);
    expect(isLetterTab('everything')).toBe(false);
  });
});

describe('titleFromDoc', () => {
  it('takes the first sentence of the first page', () => {
    expect(titleFromDoc(doc('Bugun seni o‘ylab uyg‘ondim. Tushimda bog‘ edi.'))).toBe(
      'Bugun seni o‘ylab uyg‘ondim',
    );
    expect(titleFromDoc(doc('Leyla, sen bormisan?'))).toBe('Leyla, sen bormisan?');
  });
  it('is null for an empty page and shortened at a word for a long one', () => {
    expect(titleFromDoc(EMPTY_DOC)).toBeNull();
    const long = titleFromDoc(doc(`${'so‘z '.repeat(40)}oxiri`))!;
    expect(long.endsWith('…')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(TITLE_MAX + 1);
    expect(long).not.toMatch(/\s…$/u);
  });
});

describe('summarizeActivity', () => {
  const input: ActivityInput = {
    views: [
      { id: 'b', openedAt: hours(10) },
      { id: 'a', openedAt: hours(0) },
    ],
    events: [
      { viewId: 'a', type: 'seal_broken', value: null, createdAt: hours(0.01) },
      { viewId: 'a', type: 'photo_viewed', value: { index: 0 }, createdAt: hours(0.02) },
      { viewId: 'a', type: 'photo_viewed', value: { index: 1 }, createdAt: hours(0.03) },
      { viewId: 'a', type: 'photo_viewed', value: { index: 1 }, createdAt: hours(0.04) },
      { viewId: 'b', type: 'photo_viewed', value: { index: 2 }, createdAt: hours(10.1) },
      { viewId: 'a', type: 'photo_viewed', value: { index: -1 }, createdAt: hours(0.05) },
      { viewId: 'a', type: 'audio_played', value: null, createdAt: hours(0.06) },
      { viewId: 'a', type: 'audio_played', value: null, createdAt: hours(0.07) },
      { viewId: 'a', type: 'read_to_end', value: null, createdAt: hours(0.1) },
      {
        viewId: 'a',
        type: 'stage_time',
        value: { stage: 'message', seconds: 100 },
        createdAt: hours(0.05),
      },
      {
        viewId: 'b',
        type: 'stage_time',
        value: { stage: 'message', seconds: 20 },
        createdAt: hours(10.2),
      },
      {
        viewId: 'a',
        type: 'stage_time',
        value: { stage: 'gallery', seconds: 99_999 },
        createdAt: hours(0.06),
      },
      {
        viewId: 'a',
        type: 'stage_time',
        value: { stage: 'elsewhere', seconds: 5 },
        createdAt: hours(0.06),
      },
      {
        viewId: 'a',
        type: 'stage_time',
        value: { stage: 'voice', seconds: -3 },
        createdAt: hours(0.06),
      },
    ],
    reactions: [{ reaction: 'tearful', message: 'Rahmat', createdAt: hours(0.2) }],
    photoCount: 4,
  };
  const result = summarizeActivity(input);

  it('counts visits, photos, plays and the reading', () => {
    expect(result.openCount).toBe(2);
    expect(result.photosSeen).toBe(3);
    expect(result.photoCount).toBe(4);
    expect(result.audioPlays).toBe(2);
    expect(result.readToEnd).toBe(true);
  });
  it('adds measured time per moment, capped, ignoring anything malformed', () => {
    const message = result.stages.find((s) => s.stage === 'message');
    const gallery = result.stages.find((s) => s.stage === 'gallery');
    expect(message?.seconds).toBe(120);
    expect(gallery?.seconds).toBeLessThan(99_999);
    expect(result.stages.map((s) => s.stage)).toEqual(['message', 'gallery']);
    expect(result.seconds).toBe(120 + gallery!.seconds);
  });
  it('tells the first visit moment by moment, then the reply and the return, in time order', () => {
    expect(result.timeline.map((e) => e.kind)).toEqual([
      'opened',
      'sealBroken',
      'photos',
      'audio',
      'readToEnd',
      'reaction',
      'reopened',
    ]);
    const photos = result.timeline.find((e) => e.kind === 'photos');
    expect(photos).toMatchObject({ seen: 2, total: 4 });
  });
  it('is empty before any visit', () => {
    const empty = summarizeActivity({ views: [], events: [], reactions: [], photoCount: 2 });
    expect(empty).toMatchObject({ openCount: 0, seconds: null, timeline: [] });
  });
  it('sums a list row’s measured seconds and formats durations', () => {
    expect(
      measuredSeconds([
        { stage: 'message', seconds: 30 },
        { stage: 'x', seconds: 9 },
      ]),
    ).toBe(30);
    expect(measuredSeconds([])).toBeNull();
    expect(formatDuration(372)).toBe('6:12');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(3725)).toBe('1:02:05');
  });
});

describe('privacy settings', () => {
  it('maps the two switches onto one stored level and back', () => {
    for (const level of ['full', 'basic', 'off'] as const) {
      expect(analyticsLevelFrom(analyticsSwitches(level))).toBe(level);
    }
    expect(analyticsLevelFrom({ opening: false, moments: true })).toBe('off');
    expect(analyticsLevelOf('nonsense')).toBe('full');
  });
  it('confirms account deletion only with the exact words, any apostrophe', () => {
    expect(matchesDeletePhrase('xatlarimni o‘chir')).toBe(true);
    expect(matchesDeletePhrase("  Xatlarimni  o'chir ")).toBe(true);
    expect(matchesDeletePhrase('xatlarimni oʻchir')).toBe(true);
    expect(matchesDeletePhrase('DELETE my letters')).toBe(true);
    expect(matchesDeletePhrase('xatlarimni')).toBe(false);
    expect(matchesDeletePhrase(null)).toBe(false);
  });
});

describe('reveal reminder and retention', () => {
  it('reminds at 19:00 the evening before, in the letter’s own zone', () => {
    // Opens 22 December 09:00 in Tashkent (UTC+5) → reminder 21 December 19:00 local = 14:00 UTC.
    const opens = new Date('2026-12-22T04:00:00Z');
    expect(reminderSendAt(opens, 'Asia/Tashkent')?.toISOString()).toBe('2026-12-21T14:00:00.000Z');
    // The same instant in New York is 21 December 23:00 → reminder 20 December 19:00 EST.
    expect(reminderSendAt(opens, 'America/New_York')?.toISOString()).toBe(
      '2026-12-21T00:00:00.000Z',
    );
  });
  it('is due only between that evening and two hours before the opening', () => {
    const opens = new Date('2026-12-22T04:00:00Z');
    expect(isReminderDue(opens, 'Asia/Tashkent', new Date('2026-12-21T13:59:00Z'))).toBe(false);
    expect(isReminderDue(opens, 'Asia/Tashkent', new Date('2026-12-21T14:00:00Z'))).toBe(true);
    expect(isReminderDue(opens, 'Asia/Tashkent', new Date('2026-12-22T01:30:00Z'))).toBe(true);
    expect(isReminderDue(opens, 'Asia/Tashkent', new Date('2026-12-22T02:30:00Z'))).toBe(false);
  });
  it('keeps letters forever unless the sender chose a period', () => {
    expect(retentionCutoff('never', NOW)).toBeNull();
    expect(retentionCutoff('anything', NOW)).toBeNull();
    expect(retentionCutoff('after_open_30d', NOW)?.toISOString()).toBe('2026-11-19T12:00:00.000Z');
    expect(retentionCutoff('one_year', NOW)?.toISOString()).toBe('2025-12-19T12:00:00.000Z');
  });
  it('renders the reminder email in both languages without a word of the letter', () => {
    for (const locale of ['uz', 'en'] as const) {
      const email = renderLetterEmail({
        kind: 'reminder',
        locale,
        senderName: 'Rustam',
        recipientName: 'Leyla',
        opensAt: new Date('2026-12-22T04:00:00Z'),
        timeZone: 'Asia/Tashkent',
        editUrl: 'https://maktora.example/create/abc/letter',
      });
      expect(email.subject).toContain('Leyla');
      expect(email.html).toContain('https://maktora.example/create/abc/letter');
      expect(email.text).toMatch(/09:00/u);
    }
  });
});

describe('desk fixture (development only)', () => {
  const desk = fixtureDesk('uz', NOW);
  it('splits letters into the tabs the way the database filters do', () => {
    const counts = fixtureCounts(desk.letters);
    expect(counts).toEqual({ all: 8, drafts: 2, scheduled: 2, sealed: 6, opened: 2, archived: 1 });
    const scheduled = fixturePage(desk.letters, 'scheduled', '', 1).items;
    expect(scheduled.map((l) => l.recipientName)).toEqual(['Leyla', 'Jasur']);
    expect(fixturePage(desk.letters, 'all', 'leyla', 1).total).toBe(2);
  });
  it('builds the archive overview from live letters only', () => {
    const overview = fixtureOverview(desk.letters);
    expect(overview.next?.recipientName).toBe('Leyla');
    expect(overview.waitingDraft?.state).toBe('draft');
    expect(overview.total).toBe(8);
    expect(overview.shelf.every((l) => !l.archived)).toBe(true);
  });
});
