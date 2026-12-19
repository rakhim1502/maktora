import type { Metadata } from 'next';
import {
  LettersListPage,
  listMetadata,
  type ListSearchParams,
} from '@/components/dashboard/list-page';
import type { LocaleParams } from '@/i18n/params';

export function generateMetadata({ params }: { params: LocaleParams }): Promise<Metadata> {
  return listMetadata(params, 'opened');
}

/** Letters · "Ochilgan". */
export default function OpenedLettersPage({
  params,
  searchParams,
}: {
  params: LocaleParams;
  searchParams: ListSearchParams;
}) {
  return <LettersListPage tab="opened" params={params} searchParams={searchParams} />;
}
