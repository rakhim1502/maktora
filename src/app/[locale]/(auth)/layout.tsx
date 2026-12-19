import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/wordmark';
import { Envelope } from '@/components/envelope';
import { LanguageSwitcher } from '@/components/navigation/language-switcher';
import { routes } from '@/config/routes';
import { ClientMessages } from '@/i18n/client-messages';
import { Link } from '@/i18n/navigation';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';

/**
 * Account screens (A7) — design-reference/Auth.dc.html.
 *
 * Desktop: the burgundy stationery panel on the left, the form on the right.
 * Below desktop the two columns stack with the form first (E5: the form
 * comes before the decoration), under a slim bar with the wordmark and the
 * language switcher, so the form is on the first screen of a phone.
 */
export default async function AuthLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: LocaleParams;
}) {
  const locale = await resolveLocaleParam(params);
  const tBrand = await getTranslations({ locale, namespace: 'brand' });
  const t = await getTranslations({ locale, namespace: 'auth' });

  const homeLink = (
    <Link
      href={routes.home}
      aria-label={tBrand('homeLabel')}
      className="inline-flex min-h-11 items-center text-ivory no-underline hover:text-ivory"
    >
      <Wordmark tone="dark" withDiamond={false} className="text-[30px]" />
    </Link>
  );

  return (
    <ClientMessages group="auth">
      <div className="flex min-h-dvh flex-col desktop:flex-row">
        <div className="on-dark flex items-center justify-between gap-4 bg-burgundy grain gutter py-3 text-ivory desktop:hidden">
          {homeLink}
          <LanguageSwitcher onDark />
        </div>

        <main
          id="main"
          tabIndex={-1}
          className="flex min-w-0 flex-1 items-center justify-center px-[clamp(20px,5vw,72px)] py-[clamp(40px,6vw,56px)] focus:outline-none desktop:order-2"
        >
          <div className="flex w-full max-w-[420px] flex-col gap-7">{children}</div>
        </main>

        <aside className="on-dark flex flex-col justify-between gap-12 bg-burgundy grain px-[clamp(20px,5vw,72px)] py-12 text-ivory desktop:order-1 desktop:w-[clamp(420px,40vw,600px)] desktop:shrink-0">
          <div className="hidden items-center justify-between gap-4 desktop:flex">
            {homeLink}
            <LanguageSwitcher onDark />
          </div>
          <div className="flex flex-col items-start gap-10">
            <div className="w-[min(420px,100%)] drop-shadow-[0_26px_30px_rgb(0_0_0/0.35)] tablet:-rotate-4">
              <Envelope paper="#F1EADF" liner="#642B3B" sealColor="#B49A70" label={null} />
            </div>
            <p className="m-0 max-w-[440px] font-serif text-[clamp(28px,2.6vw,34px)] leading-[1.2] italic">
              {tBrand('tagline')}
            </p>
          </div>
          <p className="m-0 text-small text-ivory/75">{t('footnote')}</p>
        </aside>
      </div>
    </ClientMessages>
  );
}
