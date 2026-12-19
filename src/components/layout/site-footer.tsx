import { useTranslations } from 'next-intl';
import { Wordmark } from '@/components/brand/wordmark';
import { LanguageSwitcher } from '@/components/navigation/language-switcher';
import { routes } from '@/config/routes';
import { Link } from '@/i18n/navigation';
import { getContactEmail } from '@/lib/env';

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: Array<{ href: string; label: string }>;
}) {
  return (
    <nav aria-label={title} className="flex flex-col gap-1.5 text-[14px]">
      <span className="text-[11px] tracking-label-wide text-gold-soft uppercase">{title}</span>
      <ul className="m-0 flex list-none flex-col p-0">
        {links.map((link) => (
          <li key={link.href + link.label}>
            <Link
              href={link.href}
              className="inline-flex min-h-11 items-center link-underline text-ivory hover:text-ivory"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Site footer — design-reference/SiteFooter.dc.html. Ink ground, grain, three link columns. */
export function SiteFooter() {
  const t = useTranslations('footer');
  const tBrand = useTranslations('brand');

  return (
    <footer className="on-dark bg-ink grain gutter pt-[88px] pb-10 text-ivory">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-[72px]">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-12">
          <div className="flex min-w-0 flex-col gap-5 tablet:col-span-2">
            <Link
              href={routes.home}
              aria-label={tBrand('homeLabel')}
              className="self-start no-underline"
            >
              <Wordmark tone="dark" withDiamond={false} className="text-[34px]" />
            </Link>
            <p className="m-0 max-w-[380px] font-serif text-[24px] leading-[1.35] text-ivory/85 italic">
              {tBrand('tagline')}
            </p>
          </div>
          <FooterColumn
            title={t('atelier')}
            links={[
              { href: routes.templates, label: t('collection') },
              { href: routes.howItWorks, label: t('howItWorks') },
              { href: routes.pricing, label: t('pricing') },
            ]}
          />
          <FooterColumn
            title={t('help')}
            links={[
              { href: routes.faq, label: t('faq') },
              { href: routes.privacy, label: t('privacy') },
              // The contact band on the FAQ page exists only when an inbox is configured.
              ...(getContactEmail() ? [{ href: routes.contact, label: t('contact') }] : []),
            ]}
          />
          <FooterColumn
            title={t('account')}
            links={[
              { href: routes.login, label: t('signIn') },
              { href: routes.dashboard, label: t('archive') },
              { href: routes.create, label: t('write') },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ivory/20 pt-6 text-[12px] text-ivory/72">
          <span>{t('copyright')}</span>
          <span>{t('promise')}</span>
          <LanguageSwitcher onDark />
        </div>
      </div>
    </footer>
  );
}
