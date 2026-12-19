import type { Metadata } from 'next';
import {
  LettersListPage,
  listMetadata,
  type ListSearchParams,
} from '@/components/dashboard/list-page';
import type { LocaleParams } from '@/i18n/params';

export function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  return listMetadata(params, 'scheduled');
}

/** Letters · "Rejalashtirilgan". */
export default function ScheduledLettersPage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: ListSearchParams;
}) {
  return <LettersListPage tab="scheduled" params={params} searchParams={searchParams} />;
}
