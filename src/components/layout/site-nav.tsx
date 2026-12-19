import { useTranslations } from 'next-intl';
import { Wordmark } from '@/components/brand/wordmark';
import { LanguageSwitcher } from '@/components/navigation/language-switcher';
import { NavLinks } from '@/components/navigation/nav-links';
import { ButtonLink } from '@/components/ui/button-link';
import { routes } from '@/config/routes';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

/**
 * Site header — design-reference/SiteNav.dc.html.
 *
 * 88px tall, max 1280, wraps instead of collapsing: on phones the links drop
 * under the logo (E5 "Menyu logotip ostiga tushadi"). No hamburger menu, as
 * designed. On tablet the actions stay beside the logo and the links form the
 * second row; from desktop everything shares one row. The language switcher
 * sits with the account actions.
 */
export function SiteNav({ transparent = true }: { transparent?: boolean }) {
  const t = useTranslations('nav');
  const tBrand = useTranslations('brand');

  return (
    <header className={cn('border-b border-ink/14', transparent ? 'bg-transparent' : 'bg-ivory')}>
      <div className="mx-auto flex min-h-[88px] max-w-[1280px] flex-wrap items-center justify-between gap-x-8 gap-y-3.5 gutter py-3.5">
        <Link
          href={routes.home}
          aria-label={tBrand('homeLabel')}
          className="inline-flex min-h-11 items-center no-underline"
        >
          <Wordmark className="text-[30px]" />
        </Link>

        <nav
          aria-label={t('label')}
          className="w-full tablet:order-3 desktop:order-none desktop:w-auto"
        >
          <NavLinks
            items={[
              { href: routes.templates, label: t('collection') },
              { href: routes.howItWorks, label: t('howItWorks') },
              { href: routes.pricing, label: t('pricing') },
              { href: routes.faq, label: t('faq') },
            ]}
          />
        </nav>

        <div className="flex items-center gap-[22px]">
          <LanguageSwitcher className="-mr-2" />
          <Link
            href={routes.login}
            className="inline-flex min-h-11 items-center link-underline text-[14px] text-ink hover:text-ink"
          >
            {t('signIn')}
          </Link>
          <ButtonLink href={routes.create} size="sm">
            {t('write')}
          </ButtonLink>
        </div>
      </div>
    </header>
  );
}
