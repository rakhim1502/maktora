import { useTranslations } from 'next-intl';

/** First focusable element on every page; jumps past the header to <main id="main">. */
export function SkipLink() {
  const t = useTranslations('a11y');
  return (
    <a
      href="#main"
      className="sr-only z-50 bg-ink px-4 text-[14px] text-ivory focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:inline-flex focus:min-h-11 focus:items-center"
    >
      {t('skipToContent')}
    </a>
  );
}
