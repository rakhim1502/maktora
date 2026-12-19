'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import { Envelope } from '@/components/envelope/envelope';
import type { RecipientCover } from '@/features/recipient/model';
import { timeLeft } from '@/features/recipient/time';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatLetterDate } from '@/lib/utils/letter-date';
import { cn } from '@/lib/utils/cn';
import { useRecipientNames } from './ceremony-context';
import { Eyebrow, primaryAction, quietAction, Screen } from './screen';

const UP = 'animate-[c-up_1s_var(--ease-paper)_both]';

/**
 * Before the reveal: the sealed envelope and a countdown. Nothing of the
 * letter's words is on this page; when the countdown reaches zero the page
 * asks the server again, which decides whether it may open now.
 */
export function NotYetScreen({
  cover,
  opensAt,
  timeZone,
}: {
  cover: RecipientCover;
  opensAt: string;
  timeZone: string;
}) {
  const t = useTranslations('recipient');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const names = useRecipientNames(cover);
  const target = new Date(opensAt);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const ms = new Date(opensAt).getTime() - Date.now();
    // setTimeout overflows past ~24.8 days; the interval above re-renders long before then.
    if (ms > 2 ** 31 - 1) return;
    const id = window.setTimeout(() => router.refresh(), Math.max(0, ms) + 1_000);
    return () => window.clearTimeout(id);
  }, [opensAt, router]);

  const left = now ? timeLeft(target, now) : null;
  const when = formatLetterDate(target, locale, timeZone, {
    weekday: 'long',
    year: true,
    time: true,
  });

  return (
    <Screen
      ground="linen"
      className="items-center justify-between gap-6 px-6 pt-14 pb-8 text-center"
    >
      <div className={cn('flex flex-col items-center gap-2', UP)}>
        <Eyebrow>{t('notYet.eyebrow')}</Eyebrow>
        {names.line ? <span className="font-serif text-[24px] italic">{names.line}</span> : null}
      </div>

      <div className="w-[min(320px,84%)] rotate-[-4deg] drop-shadow-[0_30px_28px_rgb(41_37_34/0.24)]">
        <Envelope
          paper={cover.theme.colors.paper}
          liner={cover.theme.colors.liner}
          sealColor={cover.theme.colors.seal}
          monogram={cover.theme.monogram}
          addressee={names.to}
          label={null}
        />
      </div>

      <div
        className={cn('flex flex-col items-center gap-3', UP)}
        style={{ animationDelay: '0.4s' }}
      >
        <span className="font-serif text-[26px] leading-[1.2]">
          {t('notYet.opensOn', { when })}
        </span>
        <div className="flex flex-col items-center gap-1">
          <span className="text-[11px] tracking-[0.16em] text-ink-muted uppercase">
            {t('notYet.countdownLabel')}
          </span>
          <span className="font-serif text-[22px] text-burgundy" aria-live="off">
            {left
              ? t('notYet.countdown', { days: left.days, hours: left.hours, minutes: left.minutes })
              : ' '}
          </span>
        </div>
        <p className="m-0 max-w-[32ch] text-[14px] leading-[1.55] text-ink-soft">
          {t('notYet.note')}
        </p>
        <button type="button" onClick={() => router.refresh()} className={quietAction()}>
          {t('notYet.check')}
        </button>
      </div>
    </Screen>
  );
}

export type GoneState = 'notFound' | 'revoked' | 'expired' | 'unavailable';

/** A link that leads nowhere (now): said plainly, with nothing about the letter. */
export function GoneScreen({ state }: { state: GoneState }) {
  const t = useTranslations('recipient.gone');
  return (
    <Screen ground="ink" className="justify-between px-7 pt-14 pb-8">
      <div className={cn('flex justify-center', UP)}>
        <Wordmark tone="dark" withDiamond={false} className="text-[18px] opacity-75" />
      </div>
      <div
        className={cn('flex flex-col items-center gap-4 text-center', UP)}
        style={{ animationDelay: '0.3s' }}
      >
        <Eyebrow tone="goldSoft">{t('eyebrow')}</Eyebrow>
        <h1 className="m-0 max-w-[14ch] font-serif text-[40px] leading-[1.05] font-normal italic">
          {t(`${state}.title`)}
        </h1>
        <p className="m-0 max-w-[32ch] text-[15px] leading-[1.55] text-ivory/80">
          {t(`${state}.body`)}
        </p>
      </div>
      <div
        className={cn('flex flex-col items-center gap-2', UP)}
        style={{ animationDelay: '0.6s' }}
      >
        {state === 'unavailable' ? (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={cn(primaryAction('ivory'), 'w-full')}
          >
            {t('reload')}
          </button>
        ) : null}
        <Link href="/" className={cn(quietAction(true), 'text-ivory')}>
          {t('about')}
        </Link>
      </div>
    </Screen>
  );
}
