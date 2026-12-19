'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { qrMatrix, qrPath } from '@/components/studio/sent/qr';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import type { TwoStepErrorCode } from '@/features/auth/server/two-step';
import { useSettingsServices } from './services';

/** D8 "Ikki bosqichli kirish": the row, and the dialogs that turn it on or off. */
export function TwoStepControl({ enabled: initial }: { enabled: boolean }) {
  const t = useTranslations('settings');
  const services = useSettingsServices();
  const { toast } = useToast();
  const [enabled, setEnabled] = useState(initial);
  const [mode, setMode] = useState<'setup' | 'disable' | null>(null);
  const [starting, setStarting] = useState(false);
  const [setup, setSetup] = useState<{ factorId: string; uri: string; secret: string } | null>(
    null,
  );
  const errorText = (code: TwoStepErrorCode) => t(`twoStep.errors.${code}`);

  const begin = async () => {
    setStarting(true);
    const result = await services.startTwoStep();
    setStarting(false);
    if (!result.ok) {
      toast({ message: errorText(result.code) });
      return;
    }
    setSetup(result);
    setMode('setup');
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 pb-3.5">
      <div className="flex flex-col gap-[3px]">
        <span className="text-[15px]">{t('privacy.security.twoStep')}</span>
        <span className="text-[13px] text-ink-muted">
          {enabled ? t('privacy.security.twoStepOn') : t('privacy.security.twoStepOff')}
        </span>
      </div>
      {enabled ? (
        <Button variant="secondary" onClick={() => setMode('disable')}>
          {t('privacy.security.turnOff')}
        </Button>
      ) : (
        <Button
          variant="secondary"
          onClick={() => void begin()}
          loading={starting}
          loadingLabel={t('twoStep.starting')}
        >
          {t('privacy.security.setUp')}
        </Button>
      )}

      {mode ? (
        <CodeDialog
          mode={mode}
          setup={setup}
          onClose={() => setMode(null)}
          submit={(code) =>
            mode === 'setup' && setup
              ? services.confirmTwoStep(setup.factorId, code)
              : services.disableTwoStep(code)
          }
          onDone={() => {
            const turnedOn = mode === 'setup';
            setEnabled(turnedOn);
            setMode(null);
            setSetup(null);
            toast({ message: turnedOn ? t('twoStep.enabled') : t('twoStep.disabled') });
            services.refresh();
          }}
          errorText={errorText}
        />
      ) : null}
    </div>
  );
}

function CodeDialog({
  mode,
  setup,
  onClose,
  submit,
  onDone,
  errorText,
}: {
  mode: 'setup' | 'disable';
  setup: { uri: string; secret: string } | null;
  onClose: () => void;
  submit: (code: string) => Promise<{ ok: true } | { ok: false; code: TwoStepErrorCode }>;
  onDone: () => void;
  errorText: (code: TwoStepErrorCode) => string;
}) {
  const t = useTranslations('settings.twoStep');
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matrix = useMemo(() => (setup ? qrMatrix(setup.uri) : null), [setup]);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      input.current?.focus();
    }
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await submit(code);
    setBusy(false);
    if (result.ok) onDone();
    else {
      setError(errorText(result.code));
      input.current?.focus();
    }
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto w-[min(440px,calc(100vw-40px))] border border-ink/16 bg-ivory grain p-6 text-ink shadow-dialog backdrop:bg-ink/40"
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <h2 id={`${id}-title`} className="m-0 font-serif text-[26px] leading-[1.1] font-normal">
          {mode === 'setup' ? t('setupTitle') : t('disableTitle')}
        </h2>
        {mode === 'setup' && setup && matrix ? (
          <>
            <p className="m-0 text-[13px] leading-[1.55] text-ink-soft">{t('setupStep1')}</p>
            <div className="mx-auto w-[200px] bg-white p-3">
              <svg
                role="img"
                aria-label={t('qrLabel')}
                viewBox={`-1 -1 ${matrix.length + 2} ${matrix.length + 2}`}
                className="block size-full"
                shapeRendering="crispEdges"
              >
                <path d={qrPath(matrix)} fill="#292522" />
              </svg>
            </div>
            <p className="m-0 text-[12px] text-ink-muted">
              {t('setupManual')}{' '}
              <code className="font-mono text-[13px] break-all text-ink select-all">
                {setup.secret}
              </code>
            </p>
            <p className="m-0 text-[13px] text-ink-soft">{t('setupStep2')}</p>
          </>
        ) : (
          <p className="m-0 text-[13px] leading-[1.55] text-ink-soft">{t('disableBody')}</p>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-code`} className="text-[13px] text-ink-soft">
            {t('code')} <span className="text-ink-muted">({t('codeHint')})</span>
          </label>
          <input
            ref={input}
            id={`${id}-code`}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]*"
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="min-h-12 w-40 rounded-xs border border-ink/35 bg-paper px-3.5 font-mono text-[18px] tracking-[0.3em]"
          />
          {error ? (
            <span id={`${id}-error`} role="alert" className="text-[13px] text-error">
              {error}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="neutral" onClick={onClose} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button
            type="submit"
            variant={mode === 'disable' ? 'danger' : 'primary'}
            loading={busy}
            loadingLabel={mode === 'setup' ? t('confirming') : t('disabling')}
          >
            {mode === 'setup' ? t('confirm') : t('disable')}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
