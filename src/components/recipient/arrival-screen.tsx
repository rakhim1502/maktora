'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import type { RecipientCover } from '@/features/recipient/model';
import { cn } from '@/lib/utils/cn';
import { useCeremony, useRecipientNames } from './ceremony-context';
import { Eyebrow, primaryAction, quietAction, Screen } from './screen';

const UP = 'animate-[c-up_1s_var(--ease-paper)_both]';

/** The name, large and italic; long names step down so they never overflow. */
function NameTitle({ name }: { name: string }) {
  const size =
    name.length <= 7
      ? 'text-[92px]'
      : name.length <= 11
        ? 'text-[64px]'
        : name.length <= 18
          ? 'text-[46px]'
          : 'text-[34px]';
  return (
    <h1
      className={cn('m-0 font-serif leading-[0.9] font-normal break-words italic', size, UP)}
      style={{ animationDelay: '0.6s' }}
    >
      {name}
    </h1>
  );
}

/** C1's frame: wordmark, the recipient's name, a middle slot, the quiet way out. */
export function ArrivalLayout({
  cover,
  middle,
  onSkip,
}: {
  cover: RecipientCover;
  middle: ReactNode;
  /** "Marosimsiz o‘qish"; omitted while the letter is still locked. */
  onSkip?: () => void;
}) {
  const t = useTranslations('recipient');
  const names = useRecipientNames(cover);
  return (
    <Screen ground="ink" className="justify-between px-7 pt-14 pb-8">
      <div className={cn('flex justify-center', UP)} style={{ animationDelay: '0.2s' }}>
        <Wordmark tone="dark" withDiamond={false} className="text-[18px] opacity-75" />
      </div>
      <div className="flex flex-col items-center gap-3.5 text-center">
        <Eyebrow tone="goldSoft" className={UP}>
          {t('arrival.eyebrow')}
        </Eyebrow>
        {names.recipient ? <NameTitle name={names.recipient} /> : null}
        {names.from ? (
          <span className={cn('text-[14px] text-ivory/80', UP)} style={{ animationDelay: '0.6s' }}>
            {names.from}
          </span>
        ) : null}
      </div>
      <div className={UP} style={{ animationDelay: '1s' }}>
        {middle}
      </div>
      <div
        className={cn('flex flex-col items-center gap-2.5 text-center', UP)}
        style={{ animationDelay: '1.4s' }}
      >
        <span className="text-[13px] text-ivory/75">{t('arrival.hush')}</span>
        {onSkip ? (
          <button
            type="button"
            onClick={onSkip}
            className={cn(quietAction(true), 'no-underline hover:underline')}
          >
            {t('common.readWithoutCeremony')}
          </button>
        ) : null}
      </div>
    </Screen>
  );
}

/** C1 for a letter without a lock (or once it is unlocked). */
export function ArrivalScreen() {
  const t = useTranslations('recipient');
  const { letter, next, go, markOpened } = useCeremony();
  return (
    <ArrivalLayout
      cover={letter}
      onSkip={() => {
        markOpened();
        go('message');
      }}
      middle={
        <button type="button" onClick={next} className={cn(primaryAction('ivory'), 'w-full')}>
          {t('arrival.begin')}
        </button>
      }
    />
  );
}

export type UnlockOutcome =
  | { ok: true }
  | { ok: false; code: 'wrong'; attemptsLeft: number; hint: string | null }
  | { ok: false; code: 'gone' | 'rateLimited' | 'unavailable' | 'invalid' };

/**
 * C1 with its lock: the sender's question (or a password). The answer is
 * checked on the server; the letter's words are not on this page at all
 * until it is right. A wrong answer shakes the field, counts down to the
 * sender's hint, then shows it.
 */
export function LockScreen({
  cover,
  lock,
  submit,
  onUnlocked,
}: {
  cover: RecipientCover;
  lock:
    | { type: 'password' }
    | { type: 'question'; question: string; hint: string | null; attemptsLeft: number };
  submit: (attempt: string) => Promise<UnlockOutcome>;
  /** Called when the recipient takes the letter after a correct answer. */
  onUnlocked: () => void;
}) {
  const t = useTranslations('recipient.lock');
  const tArrival = useTranslations('recipient.arrival');
  const tCommon = useTranslations('recipient.common');
  const names = useRecipientNames(cover);
  const inputId = useId();
  const messageId = useId();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [status, setStatus] = useState<'idle' | 'wrong' | 'ok' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [hint, setHint] = useState(lock.type === 'question' ? lock.hint : null);
  const [shake, setShake] = useState(0);

  const isQuestion = lock.type === 'question';
  const asked = isQuestion
    ? names.sender
      ? t('askedQuestion', { sender: names.sender })
      : t('askedQuestionNoSender')
    : names.sender
      ? t('askedPassword', { sender: names.sender })
      : t('askedPasswordNoSender');
  const hintText = hint
    ? names.sender
      ? t('hint', { sender: names.sender, hint })
      : t('hintNoSender', { hint })
    : null;

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || status === 'ok') return;
    if (!value.trim()) {
      setStatus('wrong');
      setMessage(t('required'));
      return;
    }
    setBusy(true);
    try {
      const result = await submit(value);
      if (result.ok) {
        setStatus('ok');
        setMessage(t('ok'));
        return;
      }
      if (result.code === 'wrong') {
        setStatus('wrong');
        setShake((n) => n + 1);
        if (result.hint) setHint(result.hint);
        setMessage(
          !isQuestion
            ? t('wrongPassword')
            : result.attemptsLeft > 0
              ? t('wrongLeft', { count: result.attemptsLeft })
              : t('wrong'),
        );
        return;
      }
      if (result.code === 'gone') {
        // The letter changed state (revoked, expired): show the page as it is now.
        window.location.reload();
        return;
      }
      setStatus('error');
      setMessage(result.code === 'rateLimited' ? t('rateLimited') : t('error'));
    } catch {
      setStatus('error');
      setMessage(t('error'));
    } finally {
      setBusy(false);
    }
  };

  const idle = isQuestion ? t('idleQuestion') : t('idlePassword');
  const tone =
    status === 'wrong' || status === 'error'
      ? 'text-[#F2B8B0]'
      : status === 'ok'
        ? 'text-[#B9D6C3]'
        : 'text-ivory/70';

  return (
    <ArrivalLayout
      cover={cover}
      middle={
        <form
          onSubmit={onSubmit}
          noValidate
          className="flex flex-col gap-3.5 border border-gold-soft/40 p-[22px]"
        >
          <span className="text-[12px] text-gold-soft">{asked}</span>
          <label htmlFor={inputId} className="font-serif text-[26px] leading-[1.15] italic">
            {isQuestion ? lock.question : t('passwordLabel')}
          </label>
          <div key={shake} className={cn('flex gap-2', shake > 0 && 'animate-[c-shake_0.35s]')}>
            <input
              id={inputId}
              type={isQuestion ? 'text' : 'password'}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              disabled={status === 'ok'}
              aria-invalid={status === 'wrong'}
              aria-describedby={messageId}
              placeholder={isQuestion ? t('answerPlaceholder') : t('passwordLabel')}
              maxLength={128}
              className={cn(
                'min-h-[52px] min-w-0 flex-1 rounded-xs border bg-ivory/[0.06] px-3.5 font-sans text-[16px] text-ivory outline-none',
                'placeholder:text-ivory/50 focus:border-gold-soft',
                status === 'wrong' ? 'border-[#F2B8B0]' : 'border-ivory/35',
              )}
            />
            <button
              type="submit"
              disabled={busy || status === 'ok'}
              className="min-h-[52px] cursor-pointer rounded-xs border-0 bg-ivory px-[18px] font-sans text-[15px] font-medium text-burgundy transition-colors hover:bg-white active:translate-y-px disabled:cursor-default disabled:opacity-70"
            >
              {busy ? t('checking') : t('submit')}
            </button>
          </div>
          <span
            id={messageId}
            role="status"
            aria-live="polite"
            className={cn('min-h-[18px] text-[13px]', tone)}
          >
            {message ?? idle}
          </span>
          {hintText && status !== 'ok' ? (
            <span className="font-serif text-[18px] leading-snug text-gold-soft italic">
              {hintText}
            </span>
          ) : null}
          {status === 'ok' ? (
            <button
              type="button"
              disabled={opening}
              onClick={() => {
                setOpening(true);
                onUnlocked();
              }}
              className={cn(primaryAction('burgundy'), 'min-h-12 w-full')}
              autoFocus
            >
              {opening ? tCommon('loading') : tArrival('begin')}
            </button>
          ) : null}
        </form>
      }
    />
  );
}
