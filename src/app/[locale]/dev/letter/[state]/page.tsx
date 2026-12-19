import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DevLetter, type DevLetterState } from '@/components/recipient/dev-letter';
import { sampleLetter } from '@/features/recipient/sample';
import { resolveLocaleParam } from '@/i18n/params';
import { areDevRoutesEnabled } from '@/lib/env';

// Evaluated per request so ENABLE_DEV_ROUTES is read at runtime.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Letter states',
  robots: { index: false, follow: false },
};

const STATES: readonly DevLetterState[] = [
  'notFound',
  'revoked',
  'expired',
  'unavailable',
  'notYet',
  'question',
  'password',
  'open',
];

/** A moment some hours from this request (the fixture's reveal time). */
function opensIn(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString();
}

/** /dev/letter/[state]: each recipient state, from the sample letter (development fixture). */
export default async function DevLetterPage({
  params,
}: {
  params: Promise<{ locale: string; state: string }>;
}) {
  const locale = await resolveLocaleParam(params);
  const { state } = await params;
  if (!areDevRoutesEnabled() || !STATES.includes(state as DevLetterState)) notFound();
  return (
    <main id="main" className="h-dvh">
      <DevLetter
        state={state as DevLetterState}
        letter={await sampleLetter(locale)}
        opensAt={opensIn(2 * 24 + 5)}
      />
    </main>
  );
}
