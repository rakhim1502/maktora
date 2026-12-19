import type { ReactNode } from 'react';
import { cn } from '@/lib/utils/cn';

/**
 * One recipient screen (C1–C10). Designed at 390×844; on larger screens the
 * same column centres at 480px over its own ground (E5). The ground fills the
 * whole viewport so the screen's colour reaches the edges, with paper grain.
 *
 * The screen fills its container's height: the live page gives it the
 * dynamic viewport height, the studio's preview a phone-sized box.
 */

export type ScreenGround =
  | 'ink' // C1, C7, C9 — night
  | 'linen' // C2
  | 'paper' // C3 (#F1EADF, the envelope's own paper)
  | 'rose' // C4, C5
  | 'sheet' // C6, C10 — the letter paper
  | 'burgundy'; // C8

const GROUNDS: Record<ScreenGround, string> = {
  ink: 'on-dark bg-ink text-ivory',
  linen: 'bg-linen text-ink',
  paper: 'bg-[#F1EADF] text-ink',
  rose: 'bg-rose text-ink',
  sheet: 'bg-paper text-ink',
  burgundy: 'on-dark bg-burgundy text-ivory',
};

export function Screen({
  ground,
  children,
  className,
  label,
}: {
  ground: ScreenGround;
  children: ReactNode;
  className?: string;
  /** Accessible name of the screen's region, when it has no heading. */
  label?: string;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        'relative flex h-full w-full justify-center overflow-hidden grain',
        GROUNDS[ground],
      )}
    >
      <div
        className={cn(
          '[container-type:size] relative flex h-full w-full max-w-[480px] flex-col',
          'pt-[max(0px,env(safe-area-inset-top))] pb-[max(0px,env(safe-area-inset-bottom))]',
          className,
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** The design's small uppercase label above titles. */
export function Eyebrow({
  children,
  tone = 'gold',
  className,
}: {
  children: ReactNode;
  tone?: 'gold' | 'goldSoft' | 'muted';
  className?: string;
}) {
  return (
    <span
      className={cn(
        'text-[11px] tracking-[0.22em] uppercase',
        tone === 'gold' && 'text-gold-ink',
        tone === 'goldSoft' && 'text-gold-soft',
        tone === 'muted' && 'text-ink-soft',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Primary action on recipient screens: 52px tall (E3). */
export function primaryAction(tone: 'burgundy' | 'ivory' = 'burgundy'): string {
  return cn(
    'inline-flex min-h-[52px] cursor-pointer items-center justify-center rounded-xs border-0 px-[30px]',
    'font-sans text-[15px] font-medium tracking-[0.03em] no-underline transition-colors duration-200',
    tone === 'burgundy'
      ? 'bg-burgundy text-ivory hover:bg-burgundy-hover hover:text-ivory'
      : 'bg-ivory text-burgundy hover:bg-white hover:text-burgundy',
    'disabled:cursor-default disabled:opacity-60',
  );
}

/** Quiet underlined text action, 44px tall. */
export function quietAction(onDark = false): string {
  return cn(
    'inline-flex min-h-11 cursor-pointer items-center justify-center border-0 bg-transparent px-3.5',
    'font-sans text-[13px] underline underline-offset-4',
    onDark ? 'text-ivory hover:text-white' : 'text-ink hover:text-burgundy',
  );
}
