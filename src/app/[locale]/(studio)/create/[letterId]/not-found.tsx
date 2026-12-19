import { getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/button-link';
import { routes } from '@/config/routes';

/** A letter that does not exist, or belongs to someone else (RLS hides both alike). */
export default async function LetterNotFound() {
  const t = await getTranslations('studio.notFound');
  return (
    <main
      id="main"
      className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-ivory grain px-6 text-center"
    >
      <h1 className="m-0 font-serif text-[40px] leading-none font-normal">{t('title')}</h1>
      <p className="m-0 max-w-[420px] text-[16px] text-ink-muted">{t('body')}</p>
      <ButtonLink href={routes.dashboard} size="lg">
        {t('back')}
      </ButtonLink>
    </main>
  );
}
