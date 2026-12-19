'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Envelope } from '@/components/envelope/envelope';
import type { RecipientSurprise } from '@/features/recipient/model';
import { daysUntil } from '@/features/recipient/time';
import type { Locale } from '@/i18n/routing';
import { formatLetterDate } from '@/lib/utils/letter-date';
import { cn } from '@/lib/utils/cn';
import { useCeremony, useRecipientNames } from './ceremony-context';
import { Eyebrow, primaryAction, Screen } from './screen';
import { useCeremonyServices } from './services';

/** The gold card the surprise is written on (R09). */
function GoldCard({ children, sign }: { children: ReactNode; sign: string }) {
  return (
    <div className="relative w-[min(300px,100%)] animate-[c-card_0.9s_var(--ease-paper)_both] overflow-hidden rounded-xs bg-[linear-gradient(135deg,#C8AF84_0%,#B49A70_55%,#9C8259_100%)] px-7 py-10 text-ink shadow-[0_24px_40px_-18px_rgb(41_37_34/0.6)]">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 animate-[c-sheen_2.4s_0.6s_ease-out_both] bg-[linear-gradient(115deg,transparent_30%,rgb(255_255_255/0.45)_50%,transparent_70%)]"
      />
      <div className="relative flex flex-col gap-4">
        {children}
        {sign ? (
          <span className="self-end font-script text-[30px] leading-none">{sign}</span>
        ) : null}
      </div>
    </div>
  );
}

function ScratchCard({ content, sign, onDone }: { content: string; sign: string; onDone(): void }) {
  const t = useTranslations('recipient.surprise');
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cleared, setCleared] = useState(false);
  const drawing = useRef(false);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const { width, height } = el.getBoundingClientRect();
    el.width = Math.max(1, Math.round(width));
    el.height = Math.max(1, Math.round(height));
    const g = ctx.createLinearGradient(0, 0, el.width, el.height);
    g.addColorStop(0, '#C8AF84');
    g.addColorStop(0.55, '#B49A70');
    g.addColorStop(1, '#9C8259');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, el.width, el.height);
    ctx.globalCompositeOperation = 'destination-out';
  }, []);

  const clear = () => {
    setCleared(true);
    onDone();
  };

  const scratch = (x: number, y: number) => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const r = el.getBoundingClientRect();
    ctx.beginPath();
    ctx.arc(x - r.left, y - r.top, 22, 0, Math.PI * 2);
    ctx.fill();
  };

  const measure = () => {
    const el = canvas.current;
    const ctx = el?.getContext('2d', { willReadFrequently: true });
    if (!el || !ctx || cleared) return;
    const data = ctx.getImageData(0, 0, el.width, el.height).data;
    let clear0 = 0;
    let seen = 0;
    for (let i = 3; i < data.length; i += 4 * 16) {
      seen += 1;
      if (data[i] === 0) clear0 += 1;
    }
    if (seen && clear0 / seen > 0.55) clear();
  };

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <div className="relative w-[min(300px,100%)]">
        <div className="rounded-xs bg-paper px-7 py-10 text-ink">
          <p className="m-0 font-serif text-[30px] leading-[1.15] whitespace-pre-line italic">
            {content}
          </p>
          {sign ? (
            <span className="mt-4 block text-right font-script text-[30px] leading-none">
              {sign}
            </span>
          ) : null}
        </div>
        {!cleared ? (
          <canvas
            ref={canvas}
            role="img"
            aria-label={t('scratchLabel')}
            className="absolute inset-0 h-full w-full cursor-crosshair touch-none rounded-xs"
            onPointerDown={(e) => {
              drawing.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              scratch(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (drawing.current) scratch(e.clientX, e.clientY);
            }}
            onPointerUp={() => {
              drawing.current = false;
              measure();
            }}
            onPointerCancel={() => {
              drawing.current = false;
            }}
          />
        ) : null}
      </div>
      {!cleared ? (
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="text-[13px] text-ivory/80">{t('scratchHelp')}</span>
          <button
            type="button"
            onClick={clear}
            className="min-h-11 cursor-pointer border-0 bg-transparent px-3 font-sans text-[13px] text-ivory underline underline-offset-4"
          >
            {t('scratchReveal')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function GiftCode({ code, sign }: { code: string; sign: string }) {
  const t = useTranslations('recipient.surprise');
  const [copied, setCopied] = useState(false);
  return (
    <GoldCard sign={sign}>
      <span className="font-mono text-[26px] tracking-[0.08em] break-all select-all">{code}</span>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
        className="min-h-11 cursor-pointer self-start rounded-xs border border-ink/40 bg-transparent px-4 font-sans text-[13px] text-ink"
      >
        {copied ? t('copied') : t('copyCode')}
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? t('copied') : ''}
      </span>
    </GoldCard>
  );
}

function Countdown({
  surprise,
  content,
  sign,
}: {
  surprise: RecipientSurprise;
  content: string;
  sign: string;
}) {
  const t = useTranslations('recipient.surprise');
  const locale = useLocale() as Locale;
  const { letter } = useCeremony();
  const target = surprise.countdownTo ? new Date(surprise.countdownTo) : null;
  const [now] = useState(() => new Date());
  const days = target ? daysUntil(target, now, letter.timeZone) : null;
  return (
    <GoldCard sign={sign}>
      {days === null ? null : (
        <span className="font-serif text-[44px] leading-none">
          {days > 0
            ? t('countdownDays', { days })
            : days === 0
              ? t('countdownToday')
              : t('countdownPast')}
        </span>
      )}
      {target ? (
        <span className="text-[13px] tracking-[0.04em]">
          {t('countdownUntil', {
            when: formatLetterDate(target, locale, letter.timeZone, { year: true }),
          })}
        </span>
      ) : null}
      {content ? (
        <p className="m-0 font-serif text-[24px] leading-[1.2] whitespace-pre-line italic">
          {content}
        </p>
      ) : null}
    </GoldCard>
  );
}

// ── C9 · The surprise ────────────────────────────────────────────────────────

export function SurpriseScreen() {
  const t = useTranslations('recipient');
  const locale = useLocale() as Locale;
  const { letter, next } = useCeremony();
  const services = useCeremonyServices();
  const names = useRecipientNames(letter);
  const surprise = letter.surprise;
  const [phase, setPhase] = useState<'closed' | 'asking' | 'open'>('closed');
  const notYetRef = useRef<HTMLButtonElement>(null);
  const sign = names.sender ? `— ${names.sender.slice(0, 1).toUpperCase()}.` : '';

  useEffect(() => {
    if (phase === 'asking') notYetRef.current?.focus();
  }, [phase]);

  if (!surprise) return null;

  const reveal = () => {
    setPhase('open');
    services.event('surprise_opened');
  };
  const ask = () => (surprise.confirmFirst ? setPhase('asking') : reveal());

  let body: ReactNode;
  if (!surprise.due) {
    body = (
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="font-serif text-[30px] leading-[1.15]">{t('surprise.laterTitle')}</span>
        <span className="text-[15px] text-ivory/85">
          {t('surprise.later', {
            when: formatLetterDate(new Date(surprise.revealAt), locale, letter.timeZone, {
              time: true,
            }),
          })}
        </span>
      </div>
    );
  } else if (phase !== 'open') {
    body = (
      <div className="w-[250px] rotate-[-3deg] animate-[c-envelope-enter_1.2s_var(--ease-paper)_both]">
        <Envelope
          paper="#E7E0D5"
          liner={letter.theme.colors.liner}
          sealColor="#B49A70"
          monogram={(names.sender || letter.theme.monogram).slice(0, 1).toUpperCase()}
          addressee={t('surprise.envelopeAddressee')}
          label={null}
        />
      </div>
    );
  } else if (surprise.kind === 'scratch') {
    body = <ScratchCard content={surprise.content} sign={sign} onDone={() => undefined} />;
  } else if (surprise.kind === 'gift_code') {
    body = <GiftCode code={surprise.content} sign={sign} />;
  } else if (surprise.kind === 'countdown') {
    body = <Countdown surprise={surprise} content={surprise.content} sign={sign} />;
  } else {
    body = (
      <GoldCard sign={sign}>
        {surprise.kind === 'hidden_page' ? (
          <span className="text-[11px] tracking-[0.16em] uppercase">
            {t('surprise.hiddenPage')}
          </span>
        ) : null}
        <p className="sm:text-[38px] m-0 font-serif text-[30px] leading-[1.15] whitespace-pre-line italic">
          {surprise.content}
        </p>
      </GoldCard>
    );
  }

  return (
    <Screen ground="ink" className="gap-7 overflow-y-auto px-7 pt-16 pb-8">
      <div className="flex flex-col gap-2">
        <Eyebrow tone="goldSoft">{t('surprise.eyebrow')}</Eyebrow>
        <h1 className="m-0 max-w-[10ch] font-serif text-[44px] leading-[1.02] font-normal italic">
          {t('surprise.title')}
        </h1>
      </div>

      <div className="flex flex-1 items-center justify-center">{body}</div>

      {phase === 'asking' ? (
        <div
          role="alertdialog"
          aria-modal="false"
          aria-labelledby="surprise-ask"
          className="flex flex-col gap-3.5 border-t border-ivory/20 pt-5"
        >
          <span id="surprise-ask" className="font-serif text-[22px] leading-[1.25]">
            {names.sender ? t('surprise.ask', { sender: names.sender }) : t('surprise.askNoSender')}
          </span>
          <div className="grid grid-cols-2 gap-3">
            <button
              ref={notYetRef}
              type="button"
              onClick={() => setPhase('closed')}
              className="min-h-12 cursor-pointer rounded-xs border border-ivory/40 bg-transparent font-sans text-[14px] text-ivory"
            >
              {t('surprise.notYet')}
            </button>
            <button
              type="button"
              onClick={reveal}
              className="min-h-12 cursor-pointer rounded-xs border-0 bg-ivory font-sans text-[14px] font-medium text-burgundy"
            >
              {t('surprise.ready')}
            </button>
          </div>
        </div>
      ) : surprise.due && phase === 'closed' ? (
        <button type="button" onClick={ask} className={cn(primaryAction('ivory'), 'w-full')}>
          {t(`surprise.open.${surprise.kind}`)}
        </button>
      ) : (
        <button
          type="button"
          onClick={next}
          className="flex min-h-[52px] w-full cursor-pointer items-center justify-center rounded-xs border border-ivory/40 bg-transparent font-sans text-[15px] text-ivory"
        >
          {t('surprise.finish')}
        </button>
      )}
    </Screen>
  );
}
