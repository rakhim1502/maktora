'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { buttonClasses } from '@/components/ui/button-styles';
import { InlineMessage } from '@/components/ui/inline-message';
import { routes } from '@/config/routes';
import { signInWithMiniAppAction } from '@/features/auth/server/telegram-actions';
import { Link } from '@/i18n/navigation';

/**
 * Signs the person in from inside Telegram, then goes on.
 *
 * Telegram puts the signed launch data in the address's fragment
 * (#tgWebAppData=…), which never reaches a server log. It is read here, sent
 * once to the server action (which checks Telegram's signature), and removed
 * from the address. No Telegram script is loaded: the few calls the page
 * makes to Telegram (ready, expand, colours) go through the same channels
 * Telegram's own script uses.
 */

type State = 'opening' | 'notInTelegram' | 'web' | 'failed' | 'rateLimited' | 'disabled';

// The page's paper colour, for Telegram's header and background.
const IVORY = '#f5f0e7';

type TelegramWindow = Window & {
  TelegramWebviewProxy?: { postEvent: (type: string, data: string) => void };
  external?: { notify?: (message: string) => void };
};

/** One event to the Telegram app (mobile webview, desktop, or Telegram Web's frame). */
function postEvent(type: string, data: Record<string, unknown> = {}) {
  try {
    const w = window as TelegramWindow;
    if (w.TelegramWebviewProxy?.postEvent) {
      w.TelegramWebviewProxy.postEvent(type, JSON.stringify(data));
    } else if (typeof w.external?.notify === 'function') {
      w.external.notify(JSON.stringify({ eventType: type, eventData: data }));
    } else if (window.parent !== window) {
      window.parent.postMessage(
        JSON.stringify({ eventType: type, eventData: data }),
        'https://web.telegram.org',
      );
    }
  } catch {
    // Outside Telegram there is nobody to tell.
  }
}

function launchData(): { initData: string | null; framed: boolean } {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const initData = fragment.get('tgWebAppData');
  let framed = false;
  try {
    framed = window.self !== window.top;
  } catch {
    framed = true;
  }
  return { initData, framed };
}

export function MiniAppLauncher({
  next,
  enabled,
  siteUrl,
}: {
  next?: string;
  enabled: boolean;
  siteUrl: string;
}) {
  const t = useTranslations('miniApp');
  const [state, setState] = useState<State>('opening');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const { initData, framed } = launchData();
    postEvent('web_app_set_header_color', { color: IVORY });
    postEvent('web_app_set_background_color', { color: IVORY });
    postEvent('web_app_ready');
    postEvent('web_app_expand');
    // The signed data must not stay in the address or the history.
    if (initData) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }

    /* eslint-disable react-hooks/set-state-in-effect -- the launch data exists only in the browser */
    if (!enabled) return setState('disabled');
    if (framed) return setState('web');
    if (!initData) return setState('notInTelegram');
    /* eslint-enable react-hooks/set-state-in-effect */

    void signInWithMiniAppAction(initData, next)
      .then((result) => {
        if (result.ok) {
          // A full navigation, so the new session cookie is used everywhere.
          window.location.replace(result.next);
          return;
        }
        setState(result.code === 'rateLimited' ? 'rateLimited' : 'failed');
      })
      .catch(() => setState('failed'));
  }, [enabled, next]);

  if (state === 'opening') {
    return (
      <p role="status" className="m-0 text-[16px] text-ink-soft">
        {t('opening')}
      </p>
    );
  }

  if (state === 'web') {
    return (
      <div className="flex max-w-[420px] flex-col items-center gap-5">
        <h2 className="m-0 font-serif text-[28px] font-normal">{t('webTitle')}</h2>
        <p className="m-0 text-[15px] leading-[1.6] text-ink-soft">{t('web')}</p>
        <a
          href={siteUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClasses({ variant: 'primary', size: 'md', className: 'min-h-12' })}
        >
          {t('openInBrowser')}
        </a>
      </div>
    );
  }

  if (state === 'notInTelegram' || state === 'disabled') {
    return (
      <div className="flex max-w-[420px] flex-col items-center gap-5">
        <p className="m-0 text-[15px] leading-[1.6] text-ink-soft">{t('notInTelegram')}</p>
        <Link
          href={routes.dashboard}
          className={buttonClasses({ variant: 'secondary', size: 'md', className: 'min-h-12' })}
        >
          {t('toDashboard')}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex max-w-[420px] flex-col items-center gap-5">
      <h2 className="m-0 font-serif text-[28px] font-normal">{t('failedTitle')}</h2>
      <InlineMessage tone="warning">
        {state === 'rateLimited' ? t('rateLimited') : t('failed')}
      </InlineMessage>
      <Link
        href={next ? { pathname: routes.loginTelegram, query: { next } } : routes.loginTelegram}
        className={buttonClasses({ variant: 'secondary', size: 'md', className: 'min-h-12' })}
      >
        {t('tryPhone')}
      </Link>
    </div>
  );
}
