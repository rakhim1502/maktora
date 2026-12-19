'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Envelope } from '@/components/envelope/envelope';
import { WaxSeal } from '@/components/envelope/wax-seal';
import { excerpt } from '@/features/letters/document';
import { zonedToUtc, timeUntil } from '@/features/letters/schedule';
import { resolveTheme } from '@/features/letters/theme';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { useLetterNames } from './names';
import { useStudio } from './studio-provider';
import { useNow } from './use-now';

export type PreviewStage =
  | 'arrival'
  | 'envelope'
  | 'seal'
  | 'opening'
  | 'letter'
  | 'gallery'
  | 'voice'
  | 'surprise'
  | 'signature'
  | 'locked';
type Device = 'phone' | 'desktop';

/**
 * LivePreview (design-reference/LivePreview.dc.html): what the recipient will
 * see at the moment the current step shapes, drawn from the draft as it is
 * typed. A sketch of the recipient screens, not the screens themselves (the
 * full preview, S08, shows those).
 */
export function LivePreview({ stage, fullHref }: { stage: PreviewStage; fullHref: string }) {
  const t = useTranslations('studio.livePreview');
  const { name } = useLetterNames();
  const [device, setDevice] = useState<Device>('phone');

  return (
    <aside
      aria-label={t('label')}
      className="flex min-h-[640px] w-full flex-col gap-[18px] border-ink/14 bg-linen grain px-7 pt-6 pb-7 @min-[1180px]:border-l"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="eyebrow">{t('label')}</span>
          <span className="text-[14px]">{name ? t('sees', { name }) : t('seesNoName')}</span>
        </div>
        <div role="group" aria-label={t('device')} className="flex rounded-xs border border-ink/30">
          {(['phone', 'desktop'] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={device === d}
              onClick={() => setDevice(d)}
              className={cn(
                'min-h-11 cursor-pointer border-0 px-3 font-sans text-[12px]',
                device === d ? 'bg-ink text-ivory' : 'bg-transparent text-ink',
              )}
            >
              {t(`devices.${d}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center">
        <div
          data-device={device}
          data-stage={stage}
          className={cn(
            'relative overflow-hidden bg-ivory shadow-[0_30px_50px_-30px_rgb(41_37_34/0.6)]',
            device === 'phone'
              ? 'h-[540px] w-[270px] rounded-[38px] border-8 border-ink'
              : 'h-[270px] w-full max-w-[400px] rounded-[6px] border border-t-[16px] border-ink/30 border-t-ink',
          )}
        >
          <PreviewScreen stage={stage} />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 text-[13px]">
        <span className="text-ink-soft">{t('updates')}</span>
        <Link href={fullHref} className="flex min-h-11 items-center font-medium text-ink">
          {t('openFull')}
        </Link>
      </div>
    </aside>
  );
}

/** One recipient moment, drawn small. Also used by S08's stage. */
export function PreviewScreen({ stage }: { stage: PreviewStage }) {
  const t = useTranslations('studio.livePreview');
  const tOccasion = useTranslations('occasions');
  const tLetter = useTranslations('studio.letter');
  const tPreview = useTranslations('studio.preview');
  const { draft } = useStudio();
  const { name, sender, addressee } = useLetterNames();
  const now = useNow();
  const theme = resolveTheme(draft.templateSlug, draft.theme, draft.recipientName);
  const recipient = name ?? t('recipientFallback');
  const occasion =
    draft.occasion === 'custom'
      ? (draft.occasionCustom ?? '')
      : draft.occasion
        ? tOccasion(draft.occasion)
        : '';

  switch (stage) {
    case 'arrival':
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-ink grain p-5 text-center text-ivory">
          <span className="text-[9px] tracking-[0.2em] text-gold-soft uppercase">
            {t('personal')}
          </span>
          <span className="font-serif text-[44px] leading-none break-words italic">
            {recipient}
          </span>
          {sender ? (
            <span className="text-[11px] text-ivory/75">
              {occasion ? t('from', { sender, occasion }) : t('fromNoOccasion', { sender })}
            </span>
          ) : null}
        </div>
      );
    case 'envelope':
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-ivory grain p-5">
          <div className="w-[88%]">
            <Envelope
              paper={theme.colors.paper}
              liner={theme.colors.liner}
              sealColor={theme.colors.seal}
              monogram={theme.monogram}
              addressee={addressee}
              label={null}
            />
          </div>
          <span className="text-[11px] text-ink-muted">{t('tapSeal')}</span>
        </div>
      );
    case 'seal':
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-ink grain p-5 text-center text-ivory">
          <div className="w-[40%] max-w-[140px]">
            <WaxSeal color={theme.colors.seal} monogram={theme.monogram} label="" />
          </div>
          <span className="font-serif text-[24px] italic">{tPreview('breakSeal')}</span>
        </div>
      );
    case 'opening':
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-end bg-ivory grain p-5 pb-[18%]">
          <div className="w-[88%]">
            <Envelope
              paper={theme.colors.paper}
              liner={theme.colors.liner}
              sealColor={theme.colors.seal}
              monogram={theme.monogram}
              addressee={addressee}
              open
              label={null}
            />
          </div>
        </div>
      );
    case 'voice': {
      const voice = draft.media.find((m) => m.type === 'audio' && m.status === 'ready');
      const film = draft.media.find((m) => m.type === 'video' && m.status === 'ready');
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-ink grain p-5 text-center text-ivory">
          {voice ? (
            <>
              <span
                aria-hidden
                className="flex size-14 items-center justify-center rounded-full bg-burgundy"
              >
                <svg width="16" height="16" viewBox="0 0 14 14">
                  <path d="M3 1.5 L12 7 L3 12.5 Z" fill="#F5F0E7" />
                </svg>
              </span>
              <span className="font-serif text-[22px] italic">{tPreview('playVoice')}</span>
            </>
          ) : null}
          {film ? (
            <span className="text-[12px] tracking-[0.14em] text-gold-soft uppercase">
              {tPreview('film')}
            </span>
          ) : null}
          {!voice && !film ? (
            <span className="text-[13px] text-ivory/75">{tPreview('noVoice')}</span>
          ) : null}
        </div>
      );
    }
    case 'signature': {
      const signoff =
        draft.signature?.trim() || (sender ? tLetter('signoffDefault', { name: sender }) : '');
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-paper grain p-6 text-center">
          <span className="font-script text-[40px] leading-tight text-burgundy">
            {signoff || '—'}
          </span>
          <div className="w-12">
            <WaxSeal color={theme.colors.seal} monogram={theme.monogram} label="" />
          </div>
        </div>
      );
    }
    case 'letter': {
      const text = draft.pages.map((p) => excerpt(p.content, 320)).find(Boolean);
      const signoff =
        draft.signature?.trim() || (sender ? tLetter('signoffDefault', { name: sender }) : '');
      return (
        <div
          className={cn(
            'absolute inset-0 flex flex-col gap-2.5 overflow-hidden bg-paper grain px-[22px] py-[26px]',
            draft.fontStyle === 'sans' ? 'font-sans' : 'font-serif',
          )}
        >
          <span className="font-serif text-[22px] italic">{recipient} —</span>
          <span
            className={cn(
              'text-[15px] leading-[1.55] whitespace-pre-line',
              !text && 'text-ink-muted italic',
            )}
          >
            {text || t('placeholderText')}
          </span>
          {signoff ? (
            <span className="mt-auto font-script text-[28px] text-burgundy">{signoff}</span>
          ) : null}
        </div>
      );
    }
    case 'gallery': {
      const photos = draft.media.filter((m) => m.type === 'photo' && m.status === 'ready');
      const first = photos[0];
      return (
        <div className="absolute inset-0 flex flex-col justify-center gap-3 bg-ink p-4">
          <div className="relative flex aspect-[4/5] items-end overflow-hidden bg-ink-soft p-3 text-[11px] text-ivory/80">
            {first?.url ? (
              // Signed, short-lived URL from private storage: not for next/image's cache.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={first.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <span>{photos.length ? t('yourPhoto') : t('noPhotos')}</span>
            )}
          </div>
          {first?.caption ? (
            <span className="text-center font-script text-[24px] text-ivory">{first.caption}</span>
          ) : null}
          {photos.length ? (
            <span className="text-center text-[10px] tracking-[0.14em] text-ivory/75">
              {t('count', { n: 1, total: photos.length })}
            </span>
          ) : null}
        </div>
      );
    }
    case 'surprise':
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-[18px] bg-burgundy grain p-[22px] text-center text-ivory">
          <span className="font-serif text-[28px] leading-[1.15] italic">{t('oneMore')}</span>
          <div className="box-border flex aspect-[3/2] w-[80%] items-center justify-center bg-ivory grain p-3 font-serif text-[20px] break-words text-ink">
            {draft.surprise ? draft.surprise.content || '…' : tPreview('noSurprise')}
          </div>
        </div>
      );
    case 'locked': {
      const opensAt = draft.schedule ? zonedToUtc(draft.schedule, draft.schedule.timeZone) : null;
      const left = opensAt && now && opensAt > now ? timeUntil(opensAt, now) : null;
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-ink grain p-[22px] text-center text-ivory">
          <div className="w-[54px]">
            <WaxSeal color={theme.colors.seal} monogram={theme.monogram} label="" />
          </div>
          {left ? (
            <>
              <span className="text-[9px] tracking-[0.2em] text-gold-soft uppercase">
                {t('opensIn')}
              </span>
              <span className="font-serif text-[34px] leading-none">
                {t('countdown', { days: left.days, hours: left.hours })}
              </span>
            </>
          ) : null}
          {draft.lock.type === 'question' && draft.lock.question ? (
            <span className="text-[11px] leading-[1.5] text-ivory/75">
              {t('thenQuestion')}
              <br />
              <em className="font-serif text-[16px]">{draft.lock.question}</em>
            </span>
          ) : draft.lock.type === 'password' ? (
            <span className="text-[11px] text-ivory/75">{t('thenPassword')}</span>
          ) : null}
        </div>
      );
    }
  }
}
