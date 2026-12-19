import { Envelope } from '@/components/envelope';
import { templateRoute } from '@/config/routes';
import type { TemplateTheme } from '@/features/templates/catalog';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';

export interface TemplateCardProps {
  slug: string;
  theme: TemplateTheme;
  name: string;
  /** Occasion line, e.g. "Yubiley · To‘y". */
  tags?: string;
  /** Tier label shown at the end of the tags line (collection only). */
  tier?: string;
  note?: string;
  /** Home page cards also tilt 1° on hover. */
  tilt?: boolean;
  nameSize?: 'md' | 'lg';
  className?: string;
}

/**
 * A template as a stationery object: the envelope drawn from the template's
 * own theme, then its occasions, name and a line of description
 * (A1 "To‘plamdan", A3 grid, A4 "Bunga mos keladi").
 *
 * The whole card is one link named by the template; the envelope drawing is
 * decorative so screen readers hear the name once.
 */
export function TemplateCard({
  slug,
  theme,
  name,
  tags,
  tier,
  note,
  tilt = false,
  nameSize = 'lg',
  className,
}: TemplateCardProps) {
  return (
    <Link
      href={templateRoute(slug)}
      className={cn(
        'group flex flex-col gap-4 text-ink no-underline hover:text-ink',
        'transition-transform duration-500 ease-paper hover:-translate-y-1.5',
        tilt && 'hover:-rotate-1',
        className,
      )}
    >
      <Envelope
        paper={theme.paper}
        liner={theme.liner}
        sealColor={theme.seal}
        monogram={theme.monogram}
        label={null}
      />
      {tags || tier ? (
        <span className="flex justify-between gap-3 text-label tracking-label text-gold-ink uppercase">
          {tags ? <span>{tags}</span> : null}
          {tier ? <span>{tier}</span> : null}
        </span>
      ) : null}
      <span
        data-template-name
        className={cn(
          'font-serif leading-none',
          nameSize === 'lg' ? '-mt-1.5 text-[30px]' : 'text-[28px]',
        )}
      >
        {name}
      </span>
      {note ? <span className="text-[14px] leading-[1.55] text-ink-muted">{note}</span> : null}
    </Link>
  );
}
