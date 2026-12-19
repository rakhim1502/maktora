import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { StepView } from '@/components/studio/steps/step-view';
import { isStudioStep } from '@/features/letters/steps';
import { getPathname } from '@/i18n/navigation';
import { resolveLocaleParam } from '@/i18n/params';
import { requireUser } from '@/lib/auth/session';
import { pageMetadata } from '@/lib/seo/page-metadata';

type Params = Promise<{ locale: string; letterId: string; step: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await resolveLocaleParam(params);
  const { letterId, step } = await params;
  const t = await getTranslations({ locale, namespace: 'studio' });
  const label = isStudioStep(step) ? t(`steps.${step}`) : t('metaTitle');
  return pageMetadata({ locale, path: `/create/${letterId}/${step}`, title: label, noIndex: true });
}

/** S01–S09. The layout holds the draft; each page still checks the session itself. */
export default async function StudioStepPage({ params }: { params: Params }) {
  const locale = await resolveLocaleParam(params);
  const { letterId, step } = await params;
  if (!isStudioStep(step)) notFound();
  await requireUser(locale, getPathname({ href: `/create/${letterId}/${step}`, locale }));
  return <StepView step={step} />;
}
