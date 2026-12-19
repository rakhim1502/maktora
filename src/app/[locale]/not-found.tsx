import { useTranslations } from 'next-intl';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteNav } from '@/components/layout/site-nav';
import { Envelope } from '@/components/envelope';
import { QuietLink } from '@/components/ui/quiet-link';
import { routes } from '@/config/routes';

/**
 * Localized 404. Minimal for Phase 1; the full error-state set (in the
 * recipient tone of E4, "gently, when things go wrong") arrives in Phase 2.
 */
export default function NotFound() {
  const t = useTranslations('notFound');
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteNav />
      <main
        id="main"
        className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col items-center justify-center gap-6 gutter py-24 text-center"
      >
        <div className="w-40">
          <Envelope showSeal={false} label={null} />
        </div>
        <span className="eyebrow">404</span>
        <h1 className="m-0 font-serif text-[clamp(40px,5vw,64px)] leading-none font-normal text-balance">
          {t('title')}
        </h1>
        <p className="m-0 max-w-[46ch] text-[17px] leading-[1.7] text-ink-muted">{t('body')}</p>
        <QuietLink href={routes.home} arrow>
          {t('home')}
        </QuietLink>
      </main>
      <SiteFooter />
    </div>
  );
}
