import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * Shared marketing typography (A1–A6). The design repeats the same few
 * styles on every page; these keep them identical.
 */

type Tone = 'light' | 'dark' | 'burgundy';

/** Section label: 12px, 0.18em, uppercase (the pages' "To‘plamdan", "Narxlar"…). */
export function Eyebrow({
  tone = 'light',
  className,
  ...props
}: ComponentProps<'span'> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        'text-[12px] tracking-[0.18em] uppercase',
        tone === 'light' ? 'text-gold-ink' : 'text-gold-soft',
        className,
      )}
      {...props}
    />
  );
}

/**
 * Rich-text renderers for `t.rich()`: `<em>` is the burgundy italic accent
 * (gold on dark grounds, plain italic on burgundy) and `<br></br>` a line break.
 */
export function richText(tone: Tone = 'light') {
  const emClass =
    tone === 'light' ? 'text-burgundy' : tone === 'dark' ? 'text-gold-soft' : undefined;
  return {
    em: (chunks: ReactNode) => <em className={emClass}>{chunks}</em>,
    br: () => <br />,
  };
}

/** Large Roman numeral used by the ritual and the "How it works" chapters. */
export function Numeral({
  size = 'lg',
  tone = 'light',
  children,
}: {
  size?: 'md' | 'lg';
  tone?: 'light' | 'linen' | 'dark';
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'font-serif leading-[0.8]',
        size === 'lg' ? 'text-[clamp(88px,9vw,120px)]' : 'text-[72px] leading-none',
        tone === 'light' && 'text-gold-heading',
        tone === 'linen' && 'text-gold-ink',
        tone === 'dark' && 'text-gold',
      )}
    >
      {children}
    </span>
  );
}
