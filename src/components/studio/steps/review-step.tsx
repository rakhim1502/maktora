'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useState } from 'react';
import { Button, ButtonLink, Checkbox, InlineMessage } from '@/components/ui';
import { plainText, wordCount } from '@/features/letters/document';
import { checkReadiness, hasBlockers, type ReadinessIssue } from '@/features/letters/readiness';
import { zonedToUtc } from '@/features/letters/schedule';
import type { StudioStep } from '@/features/letters/steps';
import { resolveTheme } from '@/features/letters/theme';
import { cityForZone, zoneFallbackName } from '@/features/letters/zones';
import { Link, useRouter } from '@/i18n/navigation';
import { formatLetterDate } from '@/lib/utils/letter-date';
import { formatLength } from '../media/prepare-media';
import { useLetterNames } from '../names';
import { useStudioNav } from '../studio-chrome';
import { StepFooter } from '../step-layout';
import { useStudio } from '../studio-provider';
import { useNow } from '../use-now';

/** S09 · So‘nggi nazar: everything at a glance, what still needs fixing, and the seal. */
export function ReviewStep() {
  const t = useTranslations('studio.review');
  const tOccasion = useTranslations('occasions');
  const tTheme = useTranslations('studio.theme');
  const tWax = useTranslations('templates.detail.wax');
  const tSurprise = useTranslations('studio.surprise');
  const tCities = useTranslations('studio.cities');
  const tErrors = useTranslations('studio.errors');
  const tLetter = useTranslations('studio.letter');
  const locale = useLocale();
  const router = useRouter();
  const { draft, limits, canPublish, edit, flush, persistence, replace, readOnly } = useStudio();
  const { name, sender } = useLetterNames();
  const nav = useStudioNav();
  const now = useNow();
  const [sealing, setSealing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverIssues, setServerIssues] = useState<ReadinessIssue[] | null>(null);

  const issues = serverIssues ?? (now ? checkReadiness({ draft, limits, canPublish, now }) : []);
  const blocked = hasBlockers(issues);
  const sealed = draft.status === 'published';
  const issueText = t as unknown as (key: string, values?: Record<string, number>) => string;

  // Rows -----------------------------------------------------------------
  const who = name
    ? draft.deliveryChannel === 'email' && draft.recipientEmail
      ? t('values.toEmail', { name, email: draft.recipientEmail })
      : t('values.toLink', { name })
    : t('values.noName');

  const occasion =
    draft.occasion === 'custom'
      ? (draft.occasionCustom ?? t('values.noOccasion'))
      : draft.occasion
        ? tOccasion(draft.occasion)
        : t('values.noOccasion');
  const words = draft.pages.reduce((sum, p) => sum + wordCount(plainText(p.content)), 0);
  const signature =
    draft.signature?.trim() || (sender ? tLetter('signoffDefault', { name: sender }) : '');
  const letter = signature
    ? t('values.letter', { occasion, words, signature })
    : t('values.letterNoSignature', { occasion, words });

  const ready = draft.media.filter((m) => m.status === 'ready');
  const photos = ready.filter((m) => m.type === 'photo').length;
  const voice = ready.find((m) => m.type === 'audio');
  const film = ready.find((m) => m.type === 'video');
  const media =
    [
      photos ? t('values.photos', { count: photos }) : null,
      voice ? t('values.voice', { length: formatLength(voice.durationSeconds ?? 0) }) : null,
      film ? t('values.film') : null,
    ]
      .filter(Boolean)
      .join(' · ') || t('values.noMedia');

  const theme = resolveTheme(draft.templateSlug, draft.theme, draft.recipientName);
  const design = t('values.design', {
    paper: tTheme(`papers.${theme.paper}`),
    liner: tTheme(`liners.${theme.liner}`),
    wax: tWax(theme.wax),
    monogram: theme.monogram,
  });

  const s = draft.surprise;
  const surprise = !s
    ? t('values.noSurprise')
    : s.kind === 'countdown' && s.countdownTo
      ? t('values.countdown', {
          kind: tSurprise(`kinds.${s.kind}.label`),
          date: formatLetterDate(new Date(`${s.countdownTo}T12:00:00Z`), locale, 'UTC', {
            year: true,
          }),
        })
      : t('values.surprise', {
          kind: tSurprise(`kinds.${s.kind}.label`),
          content: s.content || '…',
        });

  const opensAt = draft.schedule ? zonedToUtc(draft.schedule, draft.schedule.timeZone) : null;
  const cityId = draft.schedule ? cityForZone(draft.schedule.timeZone) : null;
  const opens = [
    opensAt && draft.schedule
      ? t('values.opensAt', {
          when: formatLetterDate(opensAt, locale, draft.schedule.timeZone, {
            weekday: 'short',
            shortMonth: true,
            time: true,
          }),
          city: cityId ? tCities(cityId) : zoneFallbackName(draft.schedule.timeZone),
        })
      : t('values.opensNow'),
    draft.lock.type === 'question' && draft.lock.question
      ? t('values.afterQuestion', { question: draft.lock.question })
      : draft.lock.type === 'password'
        ? t('values.afterPassword')
        : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const rows: { key: string; label: string; value: string; step: StudioStep }[] = [
    { key: 'to', label: t('rows.to'), value: who, step: 'recipient' },
    { key: 'letter', label: t('rows.letter'), value: letter, step: 'letter' },
    { key: 'media', label: t('rows.media'), value: media, step: 'media' },
    { key: 'design', label: t('rows.design'), value: design, step: 'theme' },
    { key: 'surprise', label: t('rows.surprise'), value: surprise, step: 'surprise' },
    { key: 'opens', label: t('rows.opens'), value: opens, step: 'privacy' },
  ];

  // Sealing ----------------------------------------------------------------
  const seal = async () => {
    setSealing(true);
    setError(null);
    setServerIssues(null);
    const saved = await flush();
    if (!saved) {
      setSealing(false);
      setError(tErrors('generic'));
      return;
    }
    const result = await persistence.publish(draft.id, { notifyOnOpen: draft.notifyOnOpen });
    if (!result.ok) {
      setSealing(false);
      if (result.code === 'notReady' && result.issues) setServerIssues(result.issues);
      else setError(tErrors(result.code));
      return;
    }
    replace({ ...draft, status: 'published', publishedAt: new Date().toISOString() });
    router.push(`${nav.hrefFor('sent')}?delivery=${result.delivery}`);
  };

  return (
    <div className="box-border flex flex-1 flex-col gap-4 px-[clamp(20px,3cqi,56px)] pt-7 pb-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="m-0 font-serif text-[36px] leading-none font-normal tablet:text-[44px]">
          {t('title')}
        </h1>
        <p className="m-0 text-[15px] text-ink-muted">
          {name ? t('intro', { name }) : t('introNoName')}
        </p>
      </div>

      {sealed ? (
        <InlineMessage
          tone="success"
          action={
            <Link
              href={nav.hrefFor('sent')}
              className="flex min-h-11 items-center font-medium text-success"
            >
              {t('openSealed')}
            </Link>
          }
        >
          {t('alreadySealed')}
        </InlineMessage>
      ) : null}

      {!sealed && issues.length ? (
        <div className="flex flex-col gap-2" aria-label={t('issuesTitle')} role="group">
          {issues.map((issue) => (
            <InlineMessage
              key={issue.code}
              tone={issue.severity === 'blocker' ? 'error' : 'warning'}
              action={
                <Link
                  href={nav.hrefFor(issue.step)}
                  className="flex min-h-11 items-center font-medium text-ink"
                >
                  {t('fix')}
                </Link>
              }
            >
              {issueText(`issues.${issue.code}`, { count: issue.count ?? 0 })}
            </InlineMessage>
          ))}
        </div>
      ) : null}

      <dl className="m-0 grid grid-cols-[minmax(84px,120px)_minmax(0,1fr)_auto] border-t border-ink text-[14px]">
        {rows.map((row) => (
          <Fragment key={row.key}>
            <dt className="border-b border-ink/14 py-[11px] text-ink-muted">{row.label}</dt>
            <dd className="m-0 border-b border-ink/14 py-[11px] pr-3 break-words">{row.value}</dd>
            <dd className="m-0 flex items-center border-b border-ink/14">
              <Link
                href={nav.hrefFor(row.step)}
                aria-label={t('editRow', { row: row.label })}
                className="flex min-h-11 items-center text-burgundy"
              >
                {t('edit')}
              </Link>
            </dd>
          </Fragment>
        ))}
      </dl>

      <Checkbox
        label={name ? t('notify', { name }) : t('notifyNoName')}
        checked={draft.notifyOnOpen}
        disabled={readOnly}
        onChange={(e) => edit({ notifyOnOpen: e.target.checked })}
      />

      {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}

      <StepFooter
        backHref={nav.hrefFor('preview')}
        next={
          sealed ? (
            <ButtonLink
              href={nav.hrefFor('sent')}
              size="lg"
              className="bg-success hover:bg-success"
            >
              {t('sealed')}
            </ButtonLink>
          ) : (
            <Button
              type="button"
              size="lg"
              onClick={() => void seal()}
              disabled={readOnly || blocked || !now}
              loading={sealing}
              loadingLabel={t('sealing')}
            >
              {t('seal')}
            </Button>
          )
        }
      />
    </div>
  );
}
