'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import { Envelope } from '@/components/envelope/envelope';
import { InlineMessage } from '@/components/ui';
import { routes } from '@/config/routes';
import { displayUrl, shareTargets } from '@/features/letters/share';
import type { DeliveryOutcome } from '@/features/letters/server/delivery';
import type { ResolvedTheme } from '@/features/letters/theme';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { formatLetterDate } from '@/lib/utils/letter-date';
import { qrMatrix, qrPath } from './qr';

export interface SentLetterView {
  recipientName: string;
  /** "Leylaga" / "Leyla", as the title and envelope write it. */
  to: string;
  addressee: string;
  url: string | null;
  opensAt: string | null;
  /** Decided where the page is built, so server and browser agree. */
  scheduled: boolean;
  timeZone: string;
  theme: ResolvedTheme;
}

const quietButton =
  'inline-flex min-h-11 cursor-pointer items-center rounded-xs border border-ink/30 bg-transparent px-4 font-sans text-[14px] text-ink no-underline hover:border-ink/60 hover:text-ink';

/**
 * S10 · Muhrlandi. The envelope settles and is stamped; then the private link
 * (copy, share to the sender's own apps, or the device's share sheet) and a
 * printable card with the link as a QR code.
 */
export function SentView({
  letter,
  delivery,
  archiveHref = routes.dashboard,
  createHref = routes.create,
}: {
  letter: SentLetterView;
  delivery: DeliveryOutcome | null;
  archiveHref?: string;
  createHref?: string;
}) {
  const t = useTranslations('studio.sent');
  const tBrand = useTranslations('brand');
  const locale = useLocale();
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const opensAt = letter.opensAt ? new Date(letter.opensAt) : null;
  const scheduled = letter.scheduled && opensAt !== null;
  const when = opensAt
    ? formatLetterDate(opensAt, locale, letter.timeZone, { weekday: 'long', time: true })
    : '';
  const whenShort = opensAt
    ? formatLetterDate(opensAt, locale, letter.timeZone, { time: true })
    : '';

  const matrix = useMemo(() => (letter.url ? qrMatrix(letter.url) : null), [letter.url]);
  const targets = letter.url
    ? shareTargets(letter.url, t('shareMessage'), t('shareSubject'))
    : null;

  const copy = async () => {
    if (!letter.url) return;
    try {
      await navigator.clipboard.writeText(letter.url);
      setCopied('yes');
      window.setTimeout(() => setCopied(null), 2400);
    } catch {
      setCopied('failed');
      linkRef.current?.select();
    }
  };

  const shareNative = async () => {
    if (!letter.url || !targets) return;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: t('shareSubject'),
          text: t('shareMessage'),
          url: letter.url,
        });
        return;
      } catch {
        // Cancelled or refused: nothing to do.
        return;
      }
    }
    window.location.href = targets.messages;
  };

  const downloadCard = async () => {
    if (!matrix || !cardRef.current) return;
    const blob = await drawCard({
      matrix,
      eyebrow: t('card.personal'),
      name: letter.recipientName,
      lines: [t('card.scan'), scheduled ? t('card.opensAt', { when: whenShort }) : ''].filter(
        Boolean,
      ),
      fonts: fontsOf(cardRef.current),
    });
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${t('card.fileName')}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="@container flex min-h-dvh flex-col bg-ivory grain text-ink print:bg-white">
      <header className="flex min-h-16 items-center justify-between gap-6 border-b border-ink/14 px-4 tablet:px-7 print:hidden">
        <Link
          href={routes.home}
          aria-label={tBrand('homeLabel')}
          className="inline-flex min-h-11 items-center text-ink no-underline hover:text-ink"
        >
          <Wordmark withDiamond={false} className="text-[22px] tablet:text-[26px]" />
        </Link>
        <Link href={archiveHref} className="flex min-h-11 items-center text-[14px] text-ink">
          {t('archive')}
        </Link>
      </header>

      <main
        id="main"
        className="mx-auto box-border grid w-full max-w-[1200px] flex-1 grid-cols-[repeat(auto-fit,minmax(min(460px,100%),1fr))] items-center gap-14 px-[clamp(20px,4cqi,64px)] py-12"
      >
        <div className="flex flex-col gap-[22px] print:hidden">
          <div className="relative w-[min(300px,80%)] animate-[sent-settle_1.2s_var(--ease-paper)_both] drop-shadow-[0_20px_24px_rgb(41_37_34/0.2)] motion-reduce:animate-none">
            <Envelope
              paper={letter.theme.colors.paper}
              liner={letter.theme.colors.liner}
              sealColor={letter.theme.colors.seal}
              monogram={letter.theme.monogram}
              addressee={letter.addressee}
            />
            <span
              aria-hidden
              className="absolute -top-[18px] -right-[18px] flex size-14 animate-[sent-stamp_0.6s_0.9s_var(--ease-paper)_both] items-center justify-center rounded-full bg-success motion-reduce:animate-none"
            >
              <svg width="22" height="22" viewBox="0 0 14 14">
                <path d="M2 7.5 L5.5 11 L12 3.5" fill="none" stroke="#F5F0E7" strokeWidth="1.8" />
              </svg>
            </span>
          </div>
          <h1 className="m-0 font-serif text-[44px] leading-none font-normal tablet:text-[60px]">
            {t.rich('title', {
              to: letter.to,
              br: () => <br />,
              em: (chunks) => <em className="text-burgundy">{chunks}</em>,
            })}
          </h1>
          <p className="m-0 max-w-[480px] text-[16px] leading-[1.65] text-ink-muted">
            {scheduled ? t('bodyScheduled', { when }) : t('bodyNow')}
            {delivery === 'emailNow' || delivery === 'emailLater'
              ? ` ${t(`delivery.${delivery}`)}`
              : null}
          </p>
          {delivery === 'emailFailed' ? (
            <InlineMessage tone="warning">{t('delivery.emailFailed')}</InlineMessage>
          ) : null}

          {letter.url ? (
            <div className="flex max-w-[520px] flex-col gap-2">
              <label htmlFor="letter-link" className="text-[13px] font-medium">
                {t('linkLabel')}
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={linkRef}
                  id="letter-link"
                  type="text"
                  readOnly
                  value={letter.url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-h-[52px] min-w-0 flex-1 basis-[220px] rounded-xs border border-ink/35 bg-paper px-4 font-sans text-[16px] text-ink"
                />
                <button
                  type="button"
                  onClick={() => void copy()}
                  className={cn(
                    'min-h-[52px] cursor-pointer rounded-xs border-0 px-[22px] font-sans text-[15px] font-medium text-ivory',
                    copied === 'yes' ? 'bg-success' : 'bg-burgundy hover:bg-burgundy-hover',
                  )}
                >
                  {copied === 'yes' ? t('copied') : t('copy')}
                </button>
              </div>
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  'min-h-[18px] text-[13px]',
                  copied === 'failed' ? 'text-error' : 'text-success',
                )}
              >
                {copied === 'yes'
                  ? t('copiedMsg', { name: letter.recipientName })
                  : copied === 'failed'
                    ? t('copyFailed')
                    : ''}
              </span>
            </div>
          ) : (
            <InlineMessage tone="warning">{t('linkUnavailable')}</InlineMessage>
          )}

          {targets ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="mr-1 text-[13px] text-ink-muted">{t('shareVia')}</span>
              <a
                href={targets.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className={quietButton}
              >
                {t('share.whatsapp')}
              </a>
              <a
                href={targets.telegram}
                target="_blank"
                rel="noopener noreferrer"
                className={quietButton}
              >
                {t('share.telegram')}
              </a>
              <a href={targets.email} className={quietButton}>
                {t('share.email')}
              </a>
              <button type="button" onClick={() => void shareNative()} className={quietButton}>
                {t('share.messages')}
              </button>
            </div>
          ) : null}
        </div>

        {matrix ? (
          <div className="flex flex-col items-center gap-[18px]">
            <div
              ref={cardRef}
              className="box-border flex w-[340px] max-w-full rotate-[1.5deg] flex-col items-center gap-[18px] border border-ink/16 bg-paper grain p-8 shadow-[0_30px_50px_-34px_rgb(41_37_34/0.5)] print:rotate-0 print:shadow-none"
              data-print-card
            >
              <span className="text-[10px] tracking-[0.2em] text-gold-ink uppercase">
                {t('card.personal')}
              </span>
              <span className="font-serif text-[38px] leading-none italic">
                {letter.recipientName}
              </span>
              <svg
                viewBox={`-2 -2 ${matrix.length + 4} ${matrix.length + 4}`}
                width="200"
                height="200"
                role="img"
                aria-label={`${t('card.qrLabel')}: ${displayUrl(letter.url!)}`}
                shapeRendering="crispEdges"
              >
                <rect
                  x="-2"
                  y="-2"
                  width={matrix.length + 4}
                  height={matrix.length + 4}
                  fill="#FBF8F2"
                />
                <path d={qrPath(matrix)} fill="#292522" />
              </svg>
              <span className="text-center text-[12px] leading-normal text-ink-muted">
                {t('card.scan')}
                {scheduled ? (
                  <>
                    <br />
                    {t('card.opensAt', { when: whenShort })}
                  </>
                ) : null}
              </span>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5 print:hidden">
              <button type="button" onClick={() => void downloadCard()} className={quietButton}>
                {t('card.download')}
              </button>
              <button type="button" onClick={() => window.print()} className={quietButton}>
                {t('card.print')}
              </button>
            </div>
            <span className="max-w-[300px] text-center text-[13px] text-ink-muted print:hidden">
              {t('card.tip')}
            </span>
          </div>
        ) : null}
      </main>

      <footer className="flex flex-wrap justify-between gap-4 border-t border-ink/14 px-4 py-[18px] text-[14px] tablet:px-7 print:hidden">
        <Link href={archiveHref} className="flex min-h-11 items-center text-ink">
          {scheduled ? t('seeScheduled') : t('seeArchive')}
        </Link>
        <Link href={createHref} className="flex min-h-11 items-center font-medium text-burgundy">
          {t('writeAnother')}
        </Link>
      </footer>
    </div>
  );
}

function fontsOf(el: HTMLElement) {
  const serif = getComputedStyle(el.querySelector('.font-serif') ?? el).fontFamily;
  const sans = getComputedStyle(el).fontFamily;
  return { serif, sans };
}

/** The card as a 2× PNG: what "Kartochkani yuklab olish" saves. */
async function drawCard({
  matrix,
  eyebrow,
  name,
  lines,
  fonts,
}: {
  matrix: boolean[][];
  eyebrow: string;
  name: string;
  lines: string[];
  fonts: { serif: string; sans: string };
}): Promise<Blob | null> {
  const scale = 2;
  const width = 340;
  const height = 420 + lines.length * 18;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#FBF8F2';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(41,37,34,0.16)';
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
  ctx.textAlign = 'center';

  ctx.fillStyle = '#6E5836';
  ctx.font = `500 10px ${fonts.sans}`;
  ctx.fillText(eyebrow.toUpperCase().split('').join(String.fromCharCode(8202)), width / 2, 46);

  ctx.fillStyle = '#292522';
  ctx.font = `italic 400 38px ${fonts.serif}`;
  ctx.fillText(name, width / 2, 96, width - 48);

  const size = 200;
  const cell = size / matrix.length;
  const left = (width - size) / 2;
  const top = 122;
  matrix.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) ctx.fillRect(left + x * cell, top + y * cell, Math.ceil(cell), Math.ceil(cell));
    }),
  );

  ctx.fillStyle = '#5E5650';
  ctx.font = `400 12px ${fonts.sans}`;
  lines.forEach((line, i) => ctx.fillText(line, width / 2, top + size + 34 + i * 18, width - 48));

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
