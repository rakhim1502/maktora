'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LockScreen } from '@/components/recipient/arrival-screen';
import { Ceremony } from '@/components/recipient/ceremony';
import { stagesFor, type Stage } from '@/components/recipient/ceremony-context';
import type { CeremonyServices } from '@/components/recipient/services';
import { letterFromDraft } from '@/features/recipient/from-draft';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { useLetterNames } from '../names';
import { useStudioNav } from '../studio-chrome';
import { useStudio } from '../studio-provider';

const MOMENTS = [
  ['arrival', 'arrival'],
  ['envelope', 'envelope'],
  ['seal', 'seal'],
  ['opening', 'opening'],
  ['unfold', 'unfold'],
  ['letter', 'message'],
  ['photos', 'gallery'],
  ['voice', 'voice'],
  ['surprise', 'surprise'],
  ['signature', 'signature'],
] as const satisfies readonly (readonly [string, Stage])[];

type Device = 'phone' | 'tablet' | 'desktop';

/** The size each device's screen is drawn at, then scaled into its frame. */
const VIEWPORTS: Record<Device, { width: number; height: number }> = {
  phone: { width: 390, height: 844 },
  tablet: { width: 834, height: 1112 },
  desktop: { width: 1440, height: 900 },
};

/**
 * Draws its children at a real device size and scales them to fit the frame,
 * so the preview is the recipient's layout, not a squeezed one.
 */
function ScaledViewport({ device, children }: { device: Device; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const { width, height } = VIEWPORTS[device];

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setScale(Math.min(el.clientWidth / width, el.clientHeight / height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width, height]);

  return (
    <div ref={box} data-scaled-preview className="absolute inset-0 overflow-hidden">
      <div
        className="absolute top-0 left-1/2 origin-top"
        style={{
          width,
          height,
          transform: `translateX(-50%) scale(${scale})`,
          visibility: scale ? 'visible' : 'hidden',
        }}
      >
        {children}
      </div>
    </div>
  );
}

const FRAMES: Record<Device, string> = {
  phone: 'h-[575px] w-[275px] rounded-[44px] border-[9px] border-[#0F0D0C]',
  tablet: 'h-[540px] w-[420px] max-w-full rounded-[28px] border-[10px] border-[#0F0D0C]',
  desktop:
    'h-[360px] w-[580px] max-w-full rounded-[6px] border border-t-[18px] border-ivory/20 border-t-[#0F0D0C]',
};

/**
 * S08 · Uning ko‘zi bilan: the recipient's ten moments, one at a time, on
 * phone, tablet or desktop: the real recipient screens (C1–C10), drawn from
 * the draft, recording nothing and sending nothing. Moving through the
 * ceremony inside the frame moves the list too.
 */
export function PreviewStep() {
  const t = useTranslations('studio.preview');
  const tNav = useTranslations('studio.nav');
  const { draft, author } = useStudio();
  const { name } = useLetterNames();
  const nav = useStudioNav();
  const [device, setDevice] = useState<Device>('phone');
  const [index, setIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [moment, stage] = MOMENTS[index]!;
  const locked = draft.lock.type !== 'none';
  const [now] = useState(() => new Date());
  const letter = useMemo(() => letterFromDraft(draft, author, now), [draft, author, now]);
  const stages = useMemo(() => stagesFor(letter), [letter]);
  const urls = useMemo(
    () => Object.fromEntries(draft.media.flatMap((m) => (m.url ? [[m.id, m.url] as const] : []))),
    [draft.media],
  );
  const services = useMemo<CeremonyServices>(
    () => ({
      mode: 'preview',
      isOwner: false,
      previewNote: t('note'),
      open: () => undefined,
      event: () => undefined,
      react: async () => 'error',
      mediaUrls: async () => urls,
    }),
    [urls, t],
  );
  const go = (to: Stage) => {
    const i = MOMENTS.findIndex(([, s]) => s === to);
    if (i >= 0) setIndex(i);
  };
  const absent =
    stage === 'gallery'
      ? t('noPhotos')
      : stage === 'voice'
        ? t('noVoice')
        : stage === 'surprise'
          ? t('noSurprise')
          : null;

  return (
    <div className="box-border flex flex-1 flex-col gap-3.5 px-[clamp(20px,3cqi,48px)] py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] tracking-[0.16em] text-gold-soft uppercase">
            {name ? t('eyebrow', { name }) : t('eyebrowNoName')}
          </span>
          <h1 className="m-0 font-serif text-[32px] leading-none font-normal tablet:text-[38px]">
            {t('title')}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label={t('device')}
            className="flex rounded-xs border border-ivory/30"
          >
            {(['phone', 'tablet', 'desktop'] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={device === d}
                onClick={() => setDevice(d)}
                className={cn(
                  'min-h-11 cursor-pointer border-0 px-3.5 font-sans text-[13px]',
                  device === d
                    ? 'bg-ivory text-ink'
                    : 'bg-transparent text-ivory hover:bg-ivory/10',
                )}
              >
                {t(`devices.${d}`)}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={reducedMotion}
            onClick={() => setReducedMotion((v) => !v)}
            className="min-h-11 cursor-pointer rounded-xs border border-ivory/30 bg-transparent px-3 font-sans text-[13px] text-ivory"
          >
            {t('reducedMotion', { state: reducedMotion ? t('motionOn') : t('motionOff') })}
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-wrap items-center justify-center gap-8">
        <ol
          aria-label={t('momentsLabel')}
          className="m-0 flex min-w-[200px] list-none flex-col gap-0.5 p-0"
        >
          {MOMENTS.map(([m], i) => (
            <li key={m}>
              <button
                type="button"
                aria-current={i === index ? 'step' : undefined}
                onClick={() => setIndex(i)}
                className={cn(
                  'flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xs border-0 px-3 text-left font-sans text-[14px]',
                  i === index
                    ? 'bg-ivory/10 text-ivory'
                    : 'bg-transparent text-ivory/75 hover:text-ivory',
                )}
              >
                <span className="w-6 font-serif text-[16px] text-gold-soft">
                  {String(i + 1).padStart(2, '0')}
                </span>
                {t(`moments.${m}`)}
              </button>
            </li>
          ))}
        </ol>
        <div className="flex max-w-full min-w-0 flex-col items-center gap-3">
          <div
            role="region"
            aria-label={t('frameLabel', {
              device: t(`devices.${device}`),
              moment: t(`moments.${moment}`),
            })}
            className={cn(
              'relative overflow-hidden bg-ink text-ink shadow-[0_40px_70px_-30px_rgb(0_0_0/0.7)]',
              FRAMES[device],
            )}
          >
            <ScaledViewport device={device}>
              {!stages.includes(stage) ? (
                <div className="flex h-full items-center justify-center bg-ink px-10 text-center font-serif text-[28px] text-ivory/80">
                  {absent}
                </div>
              ) : index === 0 && locked ? (
                <LockScreen
                  cover={letter}
                  lock={
                    draft.lock.type === 'question'
                      ? {
                          type: 'question',
                          question: draft.lock.question ?? '',
                          hint: null,
                          attemptsLeft: 3,
                        }
                      : { type: 'password' }
                  }
                  submit={async () => ({ ok: true })}
                  onUnlocked={() => go('envelope')}
                />
              ) : (
                <Ceremony
                  key={device}
                  letter={letter}
                  services={services}
                  stage={stage}
                  onStageChange={go}
                  reducedMotion={reducedMotion}
                />
              )}
            </ScaledViewport>
          </div>
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              aria-label={t('prev')}
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="size-11 cursor-pointer rounded-full border border-ivory/30 bg-transparent text-[18px] text-ivory disabled:opacity-40"
            >
              ←
            </button>
            <span aria-live="polite" className="min-w-16 text-center text-[13px] text-ivory/80">
              {t('position', { n: index + 1, total: MOMENTS.length })}
            </span>
            <button
              type="button"
              aria-label={t('next')}
              disabled={index === MOMENTS.length - 1}
              onClick={() => setIndex((i) => Math.min(MOMENTS.length - 1, i + 1))}
              className="size-11 cursor-pointer rounded-full border border-ivory/30 bg-transparent text-[18px] text-ivory disabled:opacity-40"
            >
              →
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-ivory/16 pt-4">
        <Link
          href={nav.hrefFor('privacy')}
          className="inline-flex min-h-[52px] items-center rounded-xs border border-ivory/35 px-6 text-[15px] text-ivory no-underline hover:text-ivory"
        >
          {tNav('back')}
        </Link>
        <Link
          href={nav.hrefFor('review')}
          className="inline-flex min-h-[52px] items-center rounded-xs bg-ivory px-[30px] text-[15px] font-medium tracking-button text-burgundy no-underline hover:text-burgundy"
        >
          {tNav('next.preview')}
        </Link>
      </div>
    </div>
  );
}
