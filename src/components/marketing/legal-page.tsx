import type { ReactNode } from 'react';
import { Eyebrow } from '@/components/marketing/primitives';

/**
 * Layout for legal pages: a single reading column. These are "shells" (plan
 * §5): they state the product's commitments as designed, and say plainly that
 * the full legal text is published before launch.
 */
export function LegalPage({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  children?: ReactNode;
}) {
  return (
    <article className="mx-auto flex max-w-[760px] flex-col gap-8 gutter pt-[clamp(64px,8vw,96px)] pb-[clamp(80px,9vw,112px)]">
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="m-0 font-serif text-[clamp(48px,6vw,80px)] leading-[0.98] font-normal">
        {title}
      </h1>
      <p className="m-0 font-serif text-[clamp(20px,2vw,24px)] leading-[1.45] text-ink-soft italic">
        {lead}
      </p>
      {children}
    </article>
  );
}
