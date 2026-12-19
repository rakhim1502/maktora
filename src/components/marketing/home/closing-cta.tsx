import { useTranslations } from 'next-intl';
import { WaxSeal } from '@/components/envelope';
import { richText } from '@/components/marketing/primitives';
import { ButtonLink } from '@/components/ui/button-link';
import { routes } from '@/config/routes';

/** A1 §7 — the closing invitation under a single wax seal. */
export function ClosingCta() {
  const t = useTranslations('home');

  return (
    <section className="flex flex-col items-center gap-9 border-t border-ink/14 bg-linen gutter py-[clamp(88px,10vw,128px)] text-center">
      <div className="w-[92px]">
        <WaxSeal />
      </div>
      <h2 className="m-0 max-w-[860px] font-serif text-[clamp(42px,5vw,76px)] leading-[1.02] font-normal text-balance">
        {t.rich('closingTitle', richText())}
      </h2>
      <ButtonLink href={routes.create} size="lg" className="px-[34px]">
        {t('closingCta')}
      </ButtonLink>
      <p className="m-0 text-small text-ink-muted">{t('closingNote')}</p>
    </section>
  );
}
