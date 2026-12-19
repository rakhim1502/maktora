'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState, type FormEvent } from 'react';
import { REACTION_MESSAGE_MAX, REACTIONS, type ReactionKey } from '@/features/recipient/model';
import type { Locale } from '@/i18n/routing';
import { formatLetterDate } from '@/lib/utils/letter-date';
import { cn } from '@/lib/utils/cn';
import { useCeremony, useRecipientNames } from './ceremony-context';
import { splitSignature } from './letter-doc';
import { primaryAction, quietAction, Screen } from './screen';
import { useCeremonyServices } from './services';

type SendState = 'idle' | 'sending' | 'sent' | 'error' | 'rateLimited';

// ── C10 · Signature and reply ────────────────────────────────────────────────

export function SignatureScreen() {
  const t = useTranslations('recipient');
  const locale = useLocale() as Locale;
  const { letter, go } = useCeremony();
  const services = useCeremonyServices();
  const names = useRecipientNames(letter);
  const [reaction, setReaction] = useState<ReactionKey | null>(null);
  const [message, setMessage] = useState('');
  const [state, setState] = useState<SendState>('idle');
  const [pickError, setPickError] = useState(false);
  const firstChip = useRef<HTMLButtonElement>(null);
  const ids = useId();

  const signature = splitSignature(letter.signature ?? names.sender);
  const sealed = formatLetterDate(new Date(letter.sealedAt), locale, letter.timeZone);
  const opened = formatLetterDate(
    letter.firstOpenedAt ? new Date(letter.firstOpenedAt) : new Date(),
    locale,
    letter.timeZone,
    { time: true },
  );
  const canReply = services.mode === 'live' && !services.isOwner;
  const left = REACTION_MESSAGE_MAX - message.length;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reaction) {
      setPickError(true);
      firstChip.current?.focus();
      return;
    }
    if (!canReply || state === 'sending') return;
    setState('sending');
    const result = await services.react({ reaction, message: message.trim() });
    setState(result === 'ok' ? 'sent' : result === 'rateLimited' ? 'rateLimited' : 'error');
  };

  return (
    <Screen ground="sheet" className="gap-[22px] overflow-y-auto px-6 pt-11 pb-7">
      <div className="flex flex-col gap-1">
        {signature.closing ? (
          <span className="font-serif text-[26px] leading-[1.2] italic">{signature.closing}</span>
        ) : null}
        {signature.name ? (
          <span
            className={cn(
              'block animate-[c-sign_1.8s_0.4s_var(--ease-paper)_both] leading-[1.1] [overflow-wrap:anywhere] text-burgundy',
              letter.signatureStyle === 'serif'
                ? 'font-serif text-[clamp(40px,14cqw,58px)] italic'
                : 'font-script text-[clamp(52px,19cqw,76px)]',
            )}
          >
            {signature.name}
          </span>
        ) : null}
        <span className="text-[12px] text-ink-muted">
          {t('signature.sealedOpened', { sealed, opened })}
        </span>
      </div>

      {state === 'sent' && reaction ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xs border border-success bg-success-wash p-5"
        >
          <span className="font-serif text-[26px] leading-none text-success">
            {t('signature.sentTitle')}
          </span>
          <span className="text-[14px] text-ink-soft">
            {names.sender
              ? t('signature.sentBody', {
                  reaction: t(`signature.reactions.${reaction}`),
                  sender: names.sender,
                })
              : t('signature.sentBodyNoSender', { reaction: t(`signature.reactions.${reaction}`) })}
          </span>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
            <legend className="mb-3 p-0 font-serif text-[28px] leading-[1.15]">
              {names.toSender
                ? t('signature.legend', { to: names.toSender })
                : t('signature.legendNoSender')}
            </legend>
            <div
              className="flex flex-wrap gap-2"
              aria-describedby={pickError ? `${ids}-pick` : undefined}
            >
              {REACTIONS.map((key, i) => (
                <button
                  key={key}
                  ref={i === 0 ? firstChip : undefined}
                  type="button"
                  aria-pressed={reaction === key}
                  onClick={() => {
                    setReaction(key);
                    setPickError(false);
                  }}
                  className={cn(
                    'min-h-11 cursor-pointer rounded-full border px-4 font-sans text-[14px] transition-colors duration-200',
                    reaction === key
                      ? 'border-burgundy bg-burgundy text-ivory'
                      : 'border-ink/25 bg-transparent text-ink hover:border-ink/50',
                  )}
                >
                  {t(`signature.reactions.${key}`)}
                </button>
              ))}
            </div>
            {pickError ? (
              <span id={`${ids}-pick`} role="alert" className="text-[13px] text-error">
                {t('signature.pick')}
              </span>
            ) : null}
          </fieldset>

          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] text-ink-soft">
              {t('signature.replyLabel')}{' '}
              <span className="text-ink-muted">{t('signature.optional')}</span>
            </span>
            <textarea
              value={message}
              maxLength={REACTION_MESSAGE_MAX}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('signature.replyPlaceholder')}
              aria-describedby={`${ids}-left`}
              className="min-h-24 resize-y rounded-xs border border-ink/20 bg-ivory px-3.5 py-3 font-serif text-[19px] leading-[1.35] text-ink placeholder:text-ink-muted"
            />
            <span
              id={`${ids}-left`}
              className="self-end text-[12px] text-ink-muted"
              aria-live="polite"
            >
              {left <= 100 ? t('signature.messageLeft', { count: left }) : ''}
            </span>
          </label>

          {state === 'error' || state === 'rateLimited' ? (
            <span role="alert" className="text-[13px] text-error">
              {state === 'error' ? t('signature.error') : t('signature.rateLimited')}
            </span>
          ) : null}

          {canReply ? (
            <button
              type="submit"
              disabled={state === 'sending'}
              className={cn(primaryAction(), 'w-full')}
            >
              {state === 'sending'
                ? t('signature.sending')
                : names.toSender
                  ? t('signature.send', { to: names.toSender })
                  : t('signature.sendNoSender')}
            </button>
          ) : (
            <p className="m-0 rounded-xs bg-linen px-4 py-3 text-[13px] text-ink-soft">
              {services.isOwner
                ? t('signature.ownerNote')
                : (services.previewNote ?? t('signature.previewNote'))}
            </p>
          )}
        </form>
      )}

      <p className="m-0 text-[12px] leading-[1.5] text-ink-muted">
        {t(`signature.sees.${letter.senderSees}`, {
          sender: names.sender || t('signature.someone'),
        })}
      </p>

      <button
        type="button"
        onClick={() => go('envelope')}
        className={cn(quietAction(), 'self-center')}
      >
        {t('signature.reopen')}
      </button>
    </Screen>
  );
}
