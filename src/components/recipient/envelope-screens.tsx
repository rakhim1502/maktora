'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Envelope } from '@/components/envelope/envelope';
import { WaxSeal } from '@/components/envelope/wax-seal';
import { plainText } from '@/features/letters/document';
import { formatLetterDate } from '@/lib/utils/letter-date';
import { cn } from '@/lib/utils/cn';
import type { Locale } from '@/i18n/routing';
import { useCeremony, useRecipientNames } from './ceremony-context';
import { usePlace } from './place';
import { useCeremonyServices } from './services';
import { Eyebrow, primaryAction, quietAction, Screen } from './screen';

const up = (delay: number, duration = 0.8): CSSProperties => ({
  animation: `c-up ${duration}s ${delay}s var(--ease-paper) both`,
});

// ── C2 · The sealed envelope ─────────────────────────────────────────────────

export function EnvelopeScreen() {
  const t = useTranslations('recipient');
  const locale = useLocale() as Locale;
  const { letter, next, go, markOpened, sound } = useCeremony();
  const names = useRecipientNames(letter);
  const date = formatLetterDate(new Date(letter.sealedAt), locale, letter.timeZone, {
    weekday: 'long',
  });

  return (
    <Screen ground="linen" className="items-center justify-between px-6 pt-14 pb-7">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <Eyebrow>{date}</Eyebrow>
        {names.line ? <span className="font-serif text-[24px] italic">{names.line}</span> : null}
      </div>

      <div className="w-[min(340px,88%)] animate-[c-float_5s_1.6s_ease-in-out_infinite]">
        <div className="relative block w-full animate-[c-envelope-enter_1.4s_var(--ease-paper)_both] drop-shadow-[0_30px_28px_rgb(41_37_34/0.28)] motion-reduce:rotate-[-4deg]">
          {/* The envelope is a picture; the button laid over it carries the name. */}
          <div aria-hidden>
            <Envelope
              paper={letter.theme.colors.paper}
              liner={letter.theme.colors.liner}
              sealColor={letter.theme.colors.seal}
              monogram={letter.theme.monogram}
              addressee={names.to}
              label={null}
            />
          </div>
          <span
            aria-hidden
            className="absolute top-[59%] left-1/2 size-[25%] [transform:translate(-50%,-50%)] animate-[c-pulse_2.4s_1.8s_ease-out_infinite_both] rounded-full border-[1.5px] border-gold"
          />
          <button
            type="button"
            onClick={next}
            aria-label={t('envelope.openLabel')}
            className="absolute inset-0 cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-offset-4"
          />
        </div>
      </div>

      <div className="flex flex-col items-center gap-[18px] text-center" style={up(1.2, 0.9)}>
        <span className="max-w-[16ch] font-serif text-[26px] leading-[1.2]">
          {t('envelope.prompt')}
        </span>
        <div className="flex flex-wrap items-center justify-center gap-[18px]">
          <button
            type="button"
            aria-pressed={sound.enabled}
            onClick={() => sound.setEnabled(!sound.enabled)}
            className="min-h-11 cursor-pointer rounded-full border border-ink/30 bg-transparent px-4 font-sans text-[13px] text-ink"
          >
            {sound.enabled ? t('envelope.soundOn') : t('envelope.soundOff')}
          </button>
          <button
            type="button"
            onClick={() => {
              markOpened();
              go('message');
            }}
            className={quietAction()}
          >
            {t('common.readWithoutCeremony')}
          </button>
        </div>
      </div>
    </Screen>
  );
}

// ── C3 · Break the seal ──────────────────────────────────────────────────────

const HOLD_MS = 1000;
const RING = 779; // circumference of the r=124 ring, as drawn in the design

export function SealScreen() {
  const t = useTranslations('recipient.seal');
  const { letter, next, markOpened, sound, reducedMotion } = useCeremony();
  const services = useCeremonyServices();
  const names = useRecipientNames(letter);
  const [progress, setProgress] = useState(0);
  const [broken, setBroken] = useState(false);
  const frame = useRef<number | null>(null);
  const startedAt = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const breakSeal = () => {
    if (broken) return;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    setProgress(1);
    setBroken(true);
    sound.play('crack');
    markOpened();
    services.event('seal_broken');
  };

  const tick = (time: number) => {
    if (startedAt.current === null) startedAt.current = time;
    const p = Math.min(1, (time - startedAt.current) / HOLD_MS);
    setProgress(p);
    if (p >= 1) breakSeal();
    else frame.current = requestAnimationFrame(tick);
  };

  const press = (event: React.PointerEvent) => {
    if (broken || reducedMotion) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    startedAt.current = null;
    frame.current = requestAnimationFrame(tick);
  };

  const release = () => {
    if (broken) return;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    setProgress(0);
  };

  return (
    <Screen ground="paper" className="items-center justify-between px-7 pt-16 pb-8">
      <svg
        aria-hidden
        viewBox="0 0 390 844"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <path
          d="M-40,-20 L195,470 L430,-20"
          fill="#000"
          fillOpacity={0.035}
          stroke="#292522"
          strokeOpacity={0.13}
        />
        <path d="M-40,880 L195,560 L430,880" fill="none" stroke="#292522" strokeOpacity={0.1} />
      </svg>

      <div className="relative flex flex-col items-center gap-2 text-center">
        <Eyebrow>
          {broken
            ? t('brokenEyebrow')
            : names.sender
              ? t('eyebrow', { sender: names.sender })
              : t('eyebrowNoSender')}
        </Eyebrow>
        <h1 className="m-0 font-serif text-[34px] leading-[1.1] font-normal" aria-live="polite">
          {broken ? t('brokenTitle') : t('title')}
        </h1>
      </div>

      <div className="relative flex size-[260px] items-center justify-center">
        <svg aria-hidden viewBox="0 0 260 260" className="absolute inset-0 -rotate-90">
          <circle
            cx="130"
            cy="130"
            r="124"
            fill="none"
            stroke="#292522"
            strokeOpacity={0.1}
            strokeWidth={2}
          />
          <circle
            cx="130"
            cy="130"
            r="124"
            fill="none"
            stroke="#B49A70"
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - progress)}
          />
        </svg>
        <div
          className={cn(
            'relative size-[200px] rounded-full',
            'drop-shadow-[0_16px_18px_rgb(41_37_34/0.35)] transition-transform duration-[250ms] ease-[var(--ease-paper)]',
          )}
          style={{
            transform: broken ? 'rotate(6deg) translateY(6px)' : `scale(${1 - progress * 0.05})`,
          }}
        >
          {/* The wax is a picture; the button laid over it carries the name. */}
          <div aria-hidden>
            <WaxSeal color={letter.theme.colors.seal} monogram={letter.theme.monogram} />
          </div>
          {broken ? (
            <svg aria-hidden viewBox="0 0 200 200" className="absolute inset-0">
              <path
                d="M40,22 L78,70 L66,98 L104,118 L96,146 L132,180"
                fill="none"
                stroke="#1A0F12"
                strokeWidth={3.5}
                strokeLinejoin="round"
                strokeDasharray={260}
                className="animate-[c-crack_0.5s_ease-out_both]"
              />
              <path
                d="M104,118 L148,104 L176,120"
                fill="none"
                stroke="#1A0F12"
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeDasharray={260}
                className="animate-[c-crack_0.5s_ease-out_both]"
              />
            </svg>
          ) : null}
          <button
            type="button"
            aria-label={broken ? t('brokenLabel') : reducedMotion ? t('tapLabel') : t('holdLabel')}
            aria-disabled={broken}
            onPointerDown={press}
            onPointerUp={release}
            onPointerCancel={release}
            onPointerLeave={release}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => {
              // Keyboard (detail 0) and reduced motion break it at once.
              if (e.detail === 0 || reducedMotion) breakSeal();
            }}
            className="absolute inset-0 cursor-pointer touch-none rounded-full border-0 bg-transparent p-0 select-none [-webkit-touch-callout:none] focus-visible:outline-offset-[6px]"
          />
        </div>
      </div>

      <div className="relative flex min-h-[150px] flex-col items-center gap-3.5 text-center">
        {broken ? (
          <button
            type="button"
            onClick={next}
            className={primaryAction()}
            style={up(0.3, 0.7)}
            autoFocus
          >
            {t('lift')}
          </button>
        ) : (
          <>
            <span className="text-[15px] leading-normal text-ink-soft">
              {reducedMotion ? t('tapHelp') : t('holdHelp')}
            </span>
            <button
              type="button"
              onClick={breakSeal}
              className="min-h-11 cursor-pointer border-0 bg-transparent px-4 font-sans text-[13px] text-burgundy underline underline-offset-4"
            >
              {t('withoutHolding')}
            </button>
          </>
        )}
      </div>
    </Screen>
  );
}

// ── C4 · The envelope opens ──────────────────────────────────────────────────

export function OpeningScreen() {
  const t = useTranslations('recipient.opening');
  const { letter, next, sound } = useCeremony();
  const [run, setRun] = useState(0);

  useEffect(() => {
    sound.play('paper');
  }, [run, sound]);

  return (
    <Screen ground="rose" className="items-center justify-between px-6 pt-14 pb-8">
      <div
        key={`caption-${run}`}
        className="flex min-h-16 flex-col items-center gap-1.5 text-center"
      >
        <span
          role="status"
          className="animate-[c-fade-out_2.4s_both] text-[11px] tracking-[0.22em] text-ink-soft uppercase"
        >
          {t('eyebrow')}
        </span>
        <span className="font-serif text-[28px] italic" style={up(2.4)}>
          {t(`styles.${letter.theme.opening}`)}
        </span>
      </div>

      <div
        key={`envelope-${run}`}
        className={cn(
          'w-[min(330px,85%)] drop-shadow-[0_30px_26px_rgb(41_37_34/0.25)]',
          '[&_[data-part=flap]]:origin-[50%_100%] [&_[data-part=flap]]:[transform-box:fill-box]',
          '[&_[data-part=flap]]:animate-[c-flap_0.9s_0.2s_cubic-bezier(.3,.7,.2,1)_both]',
          '[&_[data-part=letter]]:animate-[c-rise_1.5s_1s_var(--ease-paper)_both]',
        )}
      >
        <Envelope
          open
          paper={letter.theme.colors.paper}
          liner={letter.theme.colors.liner}
          label={null}
        />
      </div>

      <div key={`actions-${run}`} className="flex flex-col items-center gap-3" style={up(2.4)}>
        <button type="button" onClick={next} className={primaryAction()}>
          {t('takeOut')}
        </button>
        <button type="button" onClick={() => setRun((n) => n + 1)} className={quietAction()}>
          {t('replay')}
        </button>
      </div>
    </Screen>
  );
}

// ── C5 · The letter unfolds ──────────────────────────────────────────────────

const FACE =
  'absolute inset-0 box-border [backface-visibility:hidden] [-webkit-backface-visibility:hidden]';
const PANEL = 'relative h-[min(180px,21cqh)] [transform-style:preserve-3d]';

export function UnfoldScreen() {
  const t = useTranslations('recipient');
  const locale = useLocale() as Locale;
  const { letter, next, sound } = useCeremony();
  const names = useRecipientNames(letter);
  const place = usePlace(letter);
  const date = formatLetterDate(new Date(letter.sealedAt), locale, letter.timeZone);
  const first = letter.pages[0] ? plainText(letter.pages[0]) : '';
  const style = letter.theme.opening;

  useEffect(() => {
    const timer = window.setTimeout(() => sound.play('paper'), 900);
    return () => window.clearTimeout(timer);
  }, [sound]);

  return (
    <Screen ground="rose" className="items-center justify-between px-6 pt-10 pb-8">
      <Eyebrow tone="muted">{t('unfold.eyebrow')}</Eyebrow>

      <div className="w-[min(330px,85%)] animate-[c-lift_0.8s_0.1s_var(--ease-paper)_both] drop-shadow-[0_24px_24px_rgb(41_37_34/0.22)]">
        <div
          className={cn(
            'flex flex-col [perspective:1400px]',
            style === 'ribbon' && 'animate-[c-unroll_1.6s_0.4s_var(--ease-fold)_both]',
          )}
        >
          <div
            className={cn(
              PANEL,
              'origin-[50%_100%]',
              style === 'twoFolds' && 'animate-[c-unfold-top_1.1s_1.9s_var(--ease-fold)_both]',
            )}
          >
            <div
              className={cn(
                FACE,
                'flex flex-col gap-[18px] border-b border-ink/[0.08] bg-paper grain px-[26px] pt-7',
              )}
            >
              <div className="flex justify-between gap-3 text-[9px] tracking-[0.16em] text-gold-ink uppercase">
                <span>{place}</span>
                <span>{date}</span>
              </div>
              {names.recipient ? (
                <span className="font-serif text-[34px] italic">{names.recipient} —</span>
              ) : null}
            </div>
            <div
              aria-hidden
              className={cn(
                FACE,
                '[transform:rotateX(180deg)] bg-[#F1EADF] grain shadow-[inset_0_-30px_40px_-30px_rgb(41_37_34/0.25)]',
              )}
            />
          </div>

          <div className="relative box-border h-[min(180px,21cqh)] overflow-hidden bg-paper grain px-[26px] py-1.5 shadow-[inset_0_12px_14px_-14px_rgb(41_37_34/0.35)]">
            <p className="m-0 line-clamp-5 font-serif text-[19px] leading-[1.55]">{first}</p>
          </div>

          <div
            className={cn(
              PANEL,
              'origin-[50%_0]',
              style !== 'ribbon' && 'animate-[c-unfold-bottom_1.1s_0.9s_var(--ease-fold)_both]',
            )}
          >
            <div
              className={cn(
                FACE,
                'bg-paper grain px-[26px] py-1.5 shadow-[inset_0_12px_14px_-14px_rgb(41_37_34/0.35)]',
              )}
            >
              <div aria-hidden className="flex flex-col gap-2 pt-5">
                {[92, 80, 86, 40].map((w) => (
                  <span key={w} className="h-1.5 bg-ink/10" style={{ width: `${w}%` }} />
                ))}
              </div>
            </div>
            <div
              className={cn(
                FACE,
                'flex [transform:rotateX(180deg)] items-center justify-center bg-[#F1EADF] grain shadow-[inset_0_30px_40px_-30px_rgb(41_37_34/0.25)]',
              )}
            >
              <span aria-hidden className="font-script text-[30px] text-burgundy">
                {names.to}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2" style={up(3)}>
        <button type="button" onClick={next} className={cn(primaryAction(), 'px-[34px]')}>
          {t('unfold.read')}
        </button>
        <span className="text-[12px] text-ink-soft">
          {t('unfold.meta', { minutes: letter.minutes, words: letter.words })}
        </span>
      </div>
    </Screen>
  );
}
