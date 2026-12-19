'use client';

import { useTranslations } from 'next-intl';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { InlineMessage } from '@/components/ui/inline-message';
import { signOutAction } from '@/features/auth/server/actions';
import { verifySecondStepAction } from '@/features/auth/server/two-step';

/** The sign-in's second step: the code from the authenticator app. */
export function SecondStepForm({ next }: { next?: string }) {
  const t = useTranslations('settings.twoStep');
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Success redirects on the server; only failures come back.
      const result = await verifySecondStepAction(code, next);
      if (result && !result.ok) {
        setError(t(`errors.${result.code}`));
        input.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-code`} className="text-[14px]">
            {t('code')} <span className="text-ink-muted">({t('codeHint')})</span>
          </label>
          <input
            ref={input}
            id={`${id}-code`}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-invalid={error ? true : undefined}
            className="min-h-[52px] w-full rounded-xs border border-ink/35 bg-paper px-4 font-mono text-[22px] tracking-[0.35em]"
          />
        </div>
        {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
        <Button
          type="submit"
          size="lg"
          fullWidth
          className="min-h-[54px]"
          loading={busy}
          loadingLabel={t('verifying')}
        >
          {t('verify')}
        </Button>
      </form>
      <form action={signOutAction}>
        <button
          type="submit"
          className="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[14px] text-ink-muted underline underline-offset-2 hover:text-ink"
        >
          {t('signOut')}
        </button>
      </form>
    </div>
  );
}
