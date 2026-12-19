import { StatusBadge, type LetterStatusTone } from '@/components/ui/status-badge';
import type { LetterListItem, LetterState } from '@/features/dashboard/model';
import { useLetterWords } from './format';

const TONES: Record<LetterState, LetterStatusTone> = {
  draft: 'draft',
  scheduled: 'scheduled',
  delivered: 'delivered',
  opened: 'opened',
  revoked: 'closed',
  expired: 'closed',
};

type Item = Pick<
  LetterListItem,
  'state' | 'currentStep' | 'scheduledAt' | 'revealTimeZone' | 'firstOpenedAt' | 'replied'
>;

/** The status line of a letter, in full (tables) or short (shelf). */
export function useStatusText() {
  const words = useLetterWords();
  const { t } = words;
  return (item: Item, now: Date, timeZone: string, short = false): string => {
    switch (item.state) {
      case 'draft':
        return t('status.draft', { step: item.currentStep });
      case 'scheduled': {
        const date = words.shortDate(item.scheduledAt!, item.revealTimeZone, now, !short);
        return short ? t('status.scheduledShort', { date }) : t('status.scheduled', { date });
      }
      case 'opened':
        if (item.replied) return t('status.openedReplied');
        if (short || !item.firstOpenedAt) return t('status.openedShort');
        return t('status.opened', { ago: words.ago(item.firstOpenedAt, now, timeZone) });
      case 'delivered':
        return short ? t('status.deliveredShort') : t('status.delivered');
      case 'revoked':
        return t('status.revoked');
      case 'expired':
        return t('status.expired');
    }
  };
}

export function LetterStatus({
  item,
  now,
  timeZone,
  className,
}: {
  item: Item;
  now: Date;
  timeZone: string;
  className?: string;
}) {
  const text = useStatusText();
  return (
    <StatusBadge tone={TONES[item.state]} className={className}>
      {text(item, now, timeZone)}
    </StatusBadge>
  );
}
