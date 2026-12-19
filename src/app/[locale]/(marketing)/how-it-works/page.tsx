import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  ChapterOpen,
  ChapterSeal,
  ChapterSend,
  ChapterWrap,
  ChapterWrite,
  HowItWorksClosing,
  HowItWorksHeader,
} from '@/components/marketing/how-it-works';
import { routes } from '@/config/routes';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { pageMetadata } from '@/lib/seo/page-metadata';

export async function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'howItWorks' });
  return pageMetadata({
    locale,
    path: routes.howItWorks,
    title: t('metaTitle'),
    description: t('metaDescription'),
  });
}

/** How it works (A2). */
export default async function HowItWorksPage({ params }: { params: LocaleParams }) {
  await resolveLocaleParam(params);
  return (
    <>
      <HowItWorksHeader />
      <ChapterWrite />
      <ChapterWrap />
      <ChapterSeal />
      <ChapterSend />
      <ChapterOpen />
      <HowItWorksClosing />
    </>
  );
}
