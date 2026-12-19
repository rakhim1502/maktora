import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { LetterView } from '@/components/recipient/letter-view';
import { SampleCeremony } from '@/components/recipient/sample-ceremony';
import { loadRecipientView } from '@/features/recipient/server/load';
import { SAMPLE_TOKEN, sampleLetter } from '@/features/recipient/sample';
import { resolveLocaleParam } from '@/i18n/params';

type Params = Promise<{ locale: string; token: string }>;

export const dynamic = 'force-dynamic';

/**
 * Neutral on purpose: a link preview in a chat app shows no names, no
 * words and no date, whatever the letter holds.
 */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { token } = await params;
  const locale = await resolveLocaleParam(params);
  const t = await getTranslations({ locale, namespace: 'recipient' });
  const sample = token === SAMPLE_TOKEN;
  const title = sample ? t('sample.title') : t('meta.title');
  const description = sample ? t('sample.description') : t('meta.description');
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false, nocache: true },
    referrer: 'no-referrer',
    openGraph: { title, description, url: undefined },
    alternates: { canonical: null, languages: {} },
  };
}

/** The recipient's letter (C1–C10), decided on the server before anything is sent. */
export default async function LetterPage({ params }: { params: Params }) {
  const { token } = await params;
  const locale = await resolveLocaleParam(params);

  if (token === SAMPLE_TOKEN) {
    const t = await getTranslations({ locale, namespace: 'recipient.sample' });
    return (
      <main id="main" className="h-dvh">
        <SampleCeremony letter={await sampleLetter(locale)} note={t('note')} />
      </main>
    );
  }

  const view = await loadRecipientView(token);
  return (
    <main id="main" className="h-dvh">
      <LetterView token={token} view={view} />
    </main>
  );
}
