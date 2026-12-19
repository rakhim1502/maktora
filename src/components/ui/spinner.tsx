import { cn } from '@/lib/utils/cn';

/** 14px ring spinner from E2. Decorative: pair it with a text label. */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-[14px] shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent',
        className,
      )}
    />
  );
}
