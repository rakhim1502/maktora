'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { InlineMessage } from '@/components/ui/inline-message';
import type { NotifyChannel, TelegramSettings } from '@/features/profiles/settings';
import { cn } from '@/lib/utils/cn';
import { useSettingsServices } from './services';

type Notice = { tone: 'success' | 'warning' | 'error'; text: string };

/**
 * D7 · Telegram: link or unlink it, choose where notifications go, and check
 * that the bot can write. The account page shows it (inside its section)
 * when Telegram sign-in is configured, or when Telegram is already linked.
 */
export function TelegramControls({
  telegram,
  hasEmail,
  channel,
  onChannel,
  initialNotice,
}: {
  telegram: TelegramSettings;
  /** The account has a real email (needed to unlink, and to choose email). */
  hasEmail: boolean;
  channel: NotifyChannel;
  onChannel: (channel: NotifyChannel) => void;
  /** The result of returning from Telegram (?telegram=linked|taken|failed). */
  initialNotice: 'linked' | 'taken' | 'failed' | null;
}) {
  const t = useTranslations('settings.account.telegram');
  const tErrors = useTranslations('settings.errors');
  const services = useSettingsServices();
  const ids = useId();
  const [pending, setPending] = useState<'link' | 'unlink' | 'test' | null>(null);
  const [notice, setNotice] = useState<Notice | null>(
    initialNotice
      ? {
          tone: initialNotice === 'linked' ? 'success' : 'error',
          text: t(`result.${initialNotice}`),
        }
      : null,
  );
  const [blocked, setBlocked] = useState(!telegram.messagesAllowed);

  const errorText = (code: string) =>
    code === 'needsEmail'
      ? t('unlinkNeedsEmail')
      : code === 'rateLimited' || code === 'sessionExpired' || code === 'unavailable'
        ? tErrors(code)
        : tErrors('generic');

  const link = async () => {
    setPending('link');
    setNotice(null);
    // On success the browser leaves for Telegram and this never returns.
    const result = await services.linkTelegram().catch(() => null);
    setPending(null);
    if (!result || !result.ok) setNotice({ tone: 'error', text: errorText(result?.code ?? '') });
  };

  const unlink = async () => {
    setPending('unlink');
    setNotice(null);
    const result = await services.unlinkTelegram();
    setPending(null);
    if (result.ok) {
      setNotice({ tone: 'success', text: t('unlinked') });
      services.refresh();
    } else setNotice({ tone: 'error', text: errorText(result.code) });
  };

  const test = async () => {
    setPending('test');
    setNotice(null);
    const result = await services.testTelegram();
    setPending(null);
    if (result.ok) {
      setBlocked(false);
      setNotice({ tone: 'success', text: t('testSent') });
    } else if (result.code === 'blocked') {
      setBlocked(true);
    } else setNotice({ tone: 'error', text: errorText(result.code) });
  };

  return (
    <>
      {notice ? <InlineMessage tone={notice.tone}>{notice.text}</InlineMessage> : null}

      {!telegram.linked ? (
        <div className="flex flex-col gap-3">
          <p className="m-0 max-w-[52ch] text-[15px] leading-[1.55]">{t('notLinked')}</p>
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            loading={pending === 'link'}
            disabled={pending !== null}
            onClick={() => void link()}
          >
            {t('link')}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[15px]">
              {telegram.name ? t('linked', { name: telegram.name }) : t('linkedNoName')}
            </span>
            <Button
              variant="secondary"
              size="sm"
              loading={pending === 'unlink'}
              disabled={pending !== null || !hasEmail}
              aria-describedby={hasEmail ? undefined : `${ids}-unlink`}
              onClick={() => void unlink()}
            >
              {t('unlink')}
            </Button>
          </div>
          {!hasEmail ? (
            <p id={`${ids}-unlink`} className="m-0 text-[12px] leading-[1.5] text-ink-muted">
              {t('unlinkNeedsEmail')}
            </p>
          ) : null}

          {hasEmail ? (
            <div className="flex flex-col gap-2.5">
              <span id={`${ids}-channel`} className="text-[13px] text-ink-soft">
                {t('channel')}
              </span>
              <div
                role="radiogroup"
                aria-labelledby={`${ids}-channel`}
                className="flex flex-wrap gap-3"
              >
                {(['telegram', 'email'] as const).map((option) => {
                  const checked = channel === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => !checked && onChannel(option)}
                      className={cn(
                        'min-h-11 min-w-[130px] cursor-pointer rounded-xs border px-[18px] text-left text-[15px]',
                        checked ? 'border-burgundy bg-paper' : 'border-ink/25 bg-transparent',
                      )}
                    >
                      {option === 'telegram' ? t('channelTelegram') : t('channelEmail')}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="m-0 text-[14px] leading-[1.55] text-ink-muted">
              {t('channelOnlyTelegram')}
            </p>
          )}

          {blocked ? <InlineMessage tone="warning">{t('blocked')}</InlineMessage> : null}
          <div className="flex flex-wrap gap-3">
            {blocked && telegram.botUrl ? (
              <a
                href={telegram.botUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-[14px] text-burgundy underline underline-offset-4"
              >
                {t('openBot')}
              </a>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              loading={pending === 'test'}
              disabled={pending !== null}
              onClick={() => void test()}
            >
              {t('test')}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
