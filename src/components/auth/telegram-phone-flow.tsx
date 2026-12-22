'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { buttonClasses } from '@/components/ui/button-styles';
import { TextField } from '@/components/ui/field';
import { InlineMessage } from '@/components/ui/inline-message';
import {
  startTelegramLoginAction,
  verifyTelegramCodeAction,
  type TelegramActionResult,
  type TelegramStartResult,
} from '@/features/auth/server/telegram-actions';

/**
 * "Telegram orqali kirish": the phone number, then the bot (it confirms the
 * number and sends a code), then the code. Used on /login/telegram and to
 * link Telegram in the settings.
 *
 * The second step survives a reload (sessionStorage), because on a phone the
 * browser may drop the page while the person is in Telegram. The secret that
 * makes the code usable stays in the server's httpOnly cookie.
 */

type ErrorCode = Extract<TelegramActionResult, { ok: false }>['code'];

/** The codes this flow explains; anything else reads as "something went wrong". */
const FLOW_ERRORS = [
  'invalidPhone',
  'invalidCode',
  'notConfirmed',
  'expired',
  'tooManyAttempts',
  'taken',
  'rateLimited',
  'sessionExpired',
  'unavailable',
  'generic',
] as const satisfies readonly ErrorCode[];
type FlowError = (typeof FLOW_ERRORS)[number];

const STORE = 'maktora:telegram-login';
const KEEP_MS = 15 * 60 * 1000;

interface Pending {
  intent: 'signIn' | 'link';
  phone: string;
  botUrl: string;
  until: number;
}

function readPending(intent: Pending['intent']): Pending | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as Pending | null;
    if (!value || value.intent !== intent || value.until < Date.now()) return null;
    return /^https:\/\/t\.me\//.test(value.botUrl) ? value : null;
  } catch {
    return null;
  }
}

function forget() {
  try {
    sessionStorage.removeItem(STORE);
  } catch {
    // Storage may be unavailable (private mode); nothing to forget then.
  }
}

export function TelegramPhoneFlow({
  intent,
  start,
  verify,
  onDone,
  onCancel,
}: {
  intent: 'signIn' | 'link';
  start: (phone: string) => Promise<TelegramStartResult>;
  /** Signing in redirects and never resolves with success; linking answers ok. */
  verify: (code: string) => Promise<TelegramActionResult | undefined>;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const t = useTranslations('auth.telegram');
  const id = useId();
  const codeInput = useRef<HTMLInputElement>(null);
  const [phone, setPhone] = useState('+998 ');
  const [pending, setPending] = useState<Pending | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);

  useEffect(() => {
    const saved = readPending(intent);
    /* eslint-disable react-hooks/set-state-in-effect -- one-time restore from storage after mount */
    if (saved) setPending(saved);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [intent]);

  const restart = (code: ErrorCode | null = null) => {
    forget();
    setPending(null);
    setCode('');
    setError(code);
  };

  const onPhone = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await start(phone).catch(() => null);
    setBusy(false);
    if (!result) return setError('unavailable');
    if (!result.ok) return setError(result.code);
    const next: Pending = {
      intent,
      phone: phone.trim(),
      botUrl: result.botUrl,
      until: Date.now() + KEEP_MS,
    };
    try {
      sessionStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // Without storage the step simply does not survive a reload.
    }
    setPending(next);
  };

  const onCode = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await verify(code).catch(() => ({
      ok: false as const,
      code: 'unavailable' as const,
    }));
    setBusy(false);
    // Signing in redirects on the server: nothing comes back.
    if (!result) return;
    if (result.ok) {
      forget();
      setPending(null);
      setCode('');
      onDone?.();
      return;
    }
    if (result.code === 'expired' || result.code === 'tooManyAttempts') return restart(result.code);
    setError(result.code);
    codeInput.current?.focus();
  };

  const errorText = error
    ? t(
        `errors.${(FLOW_ERRORS as readonly ErrorCode[]).includes(error) ? (error as FlowError) : 'generic'}`,
      )
    : null;

  if (!pending) {
    return (
      <form onSubmit={onPhone} noValidate className="flex flex-col gap-5">
        <TextField
          label={t('phoneLabel')}
          help={t('phoneHint')}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder={t('phonePlaceholder')}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={error === 'invalidPhone' ? errorText : undefined}
          className="min-h-[52px] text-[18px]"
        />
        {error && error !== 'invalidPhone' ? (
          <InlineMessage tone={error === 'unavailable' ? 'warning' : 'error'}>
            {errorText}
          </InlineMessage>
        ) : null}
        <div className="flex flex-wrap items-center gap-4">
          <Button
            type="submit"
            size="lg"
            fullWidth={intent === 'signIn'}
            className="min-h-[54px]"
            loading={busy}
            loadingLabel={t('continuing')}
          >
            {t('continue')}
          </Button>
          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[14px] text-ink-muted underline underline-offset-2 hover:text-ink"
            >
              {t('cancel')}
            </button>
          ) : null}
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 font-serif text-[26px] leading-[1.15] font-normal">
          {t('confirmTitle')}
        </h2>
        <p className="m-0 text-[14px] text-ink-muted">
          {t('phoneShown', { phone: pending.phone })}
        </p>
      </div>
      <ol className="m-0 flex list-none flex-col gap-4 p-0">
        <li className="flex gap-4">
          <span
            aria-hidden
            className="w-5 shrink-0 font-serif text-[20px] leading-[1.3] text-gold-ink"
          >
            i
          </span>
          <div className="flex flex-col items-start gap-3">
            <span className="text-[15px] leading-[1.55]">{t('stepOpen')}</span>
            <a
              href={pending.botUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClasses({ variant: 'primary', size: 'md', className: 'min-h-12' })}
            >
              {t('openBot')}
            </a>
          </div>
        </li>
        <li className="flex gap-4">
          <span
            aria-hidden
            className="w-5 shrink-0 font-serif text-[20px] leading-[1.3] text-gold-ink"
          >
            ii
          </span>
          <span className="text-[15px] leading-[1.55]">{t('stepShare')}</span>
        </li>
        <li className="flex gap-4">
          <span
            aria-hidden
            className="w-5 shrink-0 font-serif text-[20px] leading-[1.3] text-gold-ink"
          >
            iii
          </span>
          <span className="text-[15px] leading-[1.55]">{t('stepCode')}</span>
        </li>
      </ol>

      <form onSubmit={onCode} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-code`} className="text-[14px]">
            {t('codeLabel')}
          </label>
          <input
            ref={codeInput}
            id={`${id}-code`}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-invalid={error ? true : undefined}
            className="min-h-[52px] w-full rounded-xs border border-ink/35 bg-paper px-4 font-mono text-[22px] tracking-[0.35em]"
          />
        </div>
        {errorText ? (
          <InlineMessage tone={error === 'unavailable' ? 'warning' : 'error'}>
            {errorText}
          </InlineMessage>
        ) : null}
        <Button
          type="submit"
          size="lg"
          fullWidth={intent === 'signIn'}
          className="min-h-[54px]"
          loading={busy}
          loadingLabel={t('verifying')}
        >
          {intent === 'signIn' ? t('signIn') : t('link')}
        </Button>
      </form>
      <div className="flex flex-wrap gap-x-6">
        <button
          type="button"
          onClick={() => restart()}
          className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[14px] text-ink-muted underline underline-offset-2 hover:text-ink"
        >
          {t('changePhone')}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={() => {
              forget();
              onCancel();
            }}
            className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[14px] text-ink-muted underline underline-offset-2 hover:text-ink"
          >
            {t('cancel')}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** The sign-in page's flow, with the real server actions. */
export function TelegramSignIn({ next }: { next?: string }) {
  return (
    <TelegramPhoneFlow
      intent="signIn"
      start={(phone) => startTelegramLoginAction('signIn', phone, next)}
      verify={(code) => verifyTelegramCodeAction(code)}
    />
  );
}
