import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { SentView } from '@/components/studio/sent/sent-view';
import { ButtonLink } from '@/components/ui/button-link';
import { dative } from '@/features/letters/names';
import type { DeliveryOutcome } from '@/features/letters/server/delivery';
import { loadSealedLetter } from '@/features/letters/server/sealed';
import { studioPath } from '@/features/letters/steps';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam } from '@/i18n/params';
import { requireUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';

type Params = Promise<{ locale: string; letterId: string }>;
const OUTCOMES: readonly DeliveryOutcome[] = ['link', 'emailNow', 'emailLater', 'emailFailed'];

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const { letterId } = await params;
  const t = await getTranslations({ locale, namespace: 'studio.sent' });
  return pageMetadata({
    locale,
    path: `/create/${letterId}/sent`,
    title: t('metaTitle'),
    noIndex: true,
  });
}

/** S10 · Muhrlandi: the link, sharing and the printable card for a sealed letter. */
export default async function SentPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{ delivery?: string | string[] }>;
}) {
  const locale = await resolveLocaleParam(params);
  const { letterId } = await params;
  await requireUser(locale, getPathname({ href: `/create/${letterId}/sent`, locale }));
  const t = await getTranslations({ locale, namespace: 'studio' });

  const letter = await loadSealedLetter(letterId, locale);
  if (!letter) notFound();
  if (letter.status === 'draft') {
    return (
      <main
        id="main"
        className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-ivory grain px-6 text-center"
      >
        <p className="m-0 font-serif text-[32px]">{t('sent.notSealed')}</p>
        <ButtonLink href={studioPath(letterId, 'review')} size="lg">
          {t('sent.backToReview')}
        </ButtonLink>
      </main>
    );
  }

  const query = await searchParams;
  const delivery = OUTCOMES.find((o) => o === query.delivery) ?? null;
  const to = locale === 'uz' ? dative(letter.recipientName) : letter.recipientName;
  const opensAt = letter.opensAt ? new Date(letter.opensAt) : null;

  return (
    <SentView
      delivery={delivery}
      letter={{
        recipientName: letter.recipientName,
        to,
        addressee: t('addressee', { to }),
        url: letter.url,
        opensAt: letter.opensAt,
        // Rendered per request: the server's clock decides "scheduled".
        // eslint-disable-next-line react-hooks/purity
        scheduled: opensAt !== null && opensAt.getTime() > Date.now(),
        timeZone: letter.timeZone,
        theme: letter.theme,
      }}
    />
  );
}
