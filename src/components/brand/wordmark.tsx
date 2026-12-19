import { cn } from '@/lib/utils/cn';

export interface WordmarkProps {
  /** `light` for ivory backgrounds (nav), `dark` for ink backgrounds (footer). */
  tone?: 'light' | 'dark';
  /** The antique-gold diamond after the name (nav: yes, footer: no — as drawn). */
  withDiamond?: boolean;
  className?: string;
}

/**
 * Maktora wordmark (approved 2026-12-16): "Mak" + italic "tora" + a 6px gold
 * diamond, in Cormorant. Same construction as the design's SiteNav/SiteFooter.
 *
 * Purely visual: the enclosing link supplies the accessible name.
 */
export function Wordmark({ tone = 'light', withDiamond = true, className }: WordmarkProps) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex items-baseline gap-0.5 font-serif leading-none tracking-[-0.01em]',
        tone === 'light' ? 'text-ink' : 'text-ivory',
        className,
      )}
    >
      Mak
      <em className={tone === 'light' ? 'text-burgundy' : 'text-gold-soft'}>tora</em>
      {withDiamond ? <span className="ml-1.5 size-1.5 rotate-45 self-center bg-gold" /> : null}
    </span>
  );
}
