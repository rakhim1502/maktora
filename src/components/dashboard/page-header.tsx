import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/button-link';
import { routes } from '@/config/routes';

/** The heading of a desk page (D2–D8): eyebrow, serif title and, for letters, "Yangi xat". */
export function DeskHeader({
  eyebrow,
  title,
  newLetter = false,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  newLetter?: boolean;
  children?: ReactNode;
}) {
  const t = useTranslations('dashboard');
  return (
    <header className="flex flex-wrap items-end justify-between gap-5">
      <div className="flex min-w-0 flex-col gap-2">
        <span className="text-[12px] tracking-[0.16em] text-gold-ink uppercase">{eyebrow}</span>
        <h1 className="m-0 font-serif text-[clamp(38px,5vw,48px)] leading-none font-normal [overflow-wrap:anywhere]">
          {title}
        </h1>
        {children}
      </div>
      {newLetter ? (
        <ButtonLink href={routes.create} className="min-h-[46px] px-[22px]">
          {t('newLetter')}
        </ButtonLink>
      ) : null}
    </header>
  );
}

/** The page body's frame on the desk (padding and rhythm from the designs). */
export function DeskPage({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-[26px] px-[clamp(20px,3.5vw,56px)] pt-9 pb-10">
      {children}
    </div>
  );
}
