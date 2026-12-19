import type { EnvelopeLook } from '@/features/dashboard/model';

/** The small envelope at the start of a table row (D2–D5): paper and a dot of wax. */
export function EnvelopeSwatch({ look }: { look: EnvelopeLook }) {
  return (
    <span
      aria-hidden
      className="relative h-[27px] w-10 flex-none border border-ink/18"
      style={{ backgroundColor: look.paper }}
    >
      <span
        className="absolute top-[55%] left-1/2 size-[9px] -translate-1/2 rounded-full"
        style={{ backgroundColor: look.seal }}
      />
    </span>
  );
}
