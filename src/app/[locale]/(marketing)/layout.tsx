import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteNav } from '@/components/layout/site-nav';
import { ClientMessages } from '@/i18n/client-messages';

export default async function MarketingLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: LocaleParams;
}) {
  await resolveLocaleParam(params);

  return (
    <ClientMessages group="marketing">
      <div className="flex min-h-dvh flex-col overflow-x-clip">
        <SiteNav />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <SiteFooter />
      </div>
    </ClientMessages>
  );
}
