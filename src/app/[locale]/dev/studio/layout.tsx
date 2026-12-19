import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { DemoStudio } from '@/components/studio/demo-studio';
import { resolveLocaleParam, type LocaleParams } from '@/i18n/params';
import { areDevRoutesEnabled } from '@/lib/env';

// Evaluated per request so ENABLE_DEV_ROUTES is read at runtime.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Studio demo', robots: { index: false, follow: false } };

export default async function DemoStudioLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: LocaleParams;
}) {
  await resolveLocaleParam(params);
  if (!areDevRoutesEnabled()) notFound();
  return <DemoStudio>{children}</DemoStudio>;
}
