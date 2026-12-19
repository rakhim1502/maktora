'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState, type CSSProperties } from 'react';
import type { LetterBlock, LetterDoc, LetterText } from '@/features/letters/document';
import { cn } from '@/lib/utils/cn';
import { useMedia } from './media';

/**
 * A letter page, rendered from its stored document. React builds every
 * element; nothing is ever inserted as HTML, so a letter cannot carry markup
 * or script (security by construction, PHASE-0-AUDIT §4.4).
 *
 * With `ink`, blocks appear one after another as in C6 (ease-out with a 2px
 * blur). The wait is capped, so a long letter is never held back for long.
 */

const INK_STEP_S = 0.7;
const INK_MAX_DELAY_S = 4.2;

export function inkDelay(index: number, start = 0.2): CSSProperties {
  return { animationDelay: `${Math.min(start + index * INK_STEP_S, INK_MAX_DELAY_S)}s` };
}

const INK = 'animate-[c-ink_1.2s_ease-out_both]';

function Text({ node }: { node: LetterText }) {
  const bold = node.marks?.some((m) => m.type === 'bold');
  const italic = node.marks?.some((m) => m.type === 'italic');
  if (bold && italic) {
    return (
      <strong className="font-semibold">
        <em>{node.text}</em>
      </strong>
    );
  }
  if (bold) return <strong className="font-semibold">{node.text}</strong>;
  if (italic) return <em>{node.text}</em>;
  return <>{node.text}</>;
}

function InlinePhoto({
  mediaId,
  className,
  style,
}: {
  mediaId: string;
  className?: string;
  style?: CSSProperties;
}) {
  const t = useTranslations('recipient.message');
  const { urls, request, refresh } = useMedia();
  const [failedOnce, setFailedOnce] = useState(false);
  useEffect(request, [request]);
  const url = urls?.[mediaId];

  return (
    <figure className={cn('m-0 my-1', className)} style={style}>
      {url ? (
        // Private, short-lived signed links: served as they are, not through
        // the image optimiser (which would cache private photos by URL).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={t('photo')}
          loading="lazy"
          decoding="async"
          className="block h-auto max-h-[70dvh] w-full bg-rose object-contain"
          onError={() => {
            if (!failedOnce) {
              setFailedOnce(true);
              refresh();
            }
          }}
        />
      ) : (
        <div aria-hidden className="aspect-[4/3] w-full bg-rose/70" />
      )}
    </figure>
  );
}

function Block({ block, index, ink }: { block: LetterBlock; index: number; ink: boolean }) {
  const anim = ink ? INK : undefined;
  const style = ink ? inkDelay(index + 1) : undefined;
  if (block.type === 'pause') {
    return (
      <div
        aria-hidden
        className={cn(
          'mx-10 my-1 h-px origin-center bg-gold',
          ink && 'animate-[c-grow_1.4s_ease-in-out_both]',
        )}
        style={style}
      />
    );
  }
  if (block.type === 'photo') {
    return <InlinePhoto mediaId={block.attrs.mediaId} className={anim} style={style} />;
  }
  if (!block.content?.length) return <p className={cn('m-0 min-h-[1em]', anim)} style={style} />;
  return (
    <p className={cn('m-0', anim)} style={style}>
      {block.content.map((node, i) => (
        <Text key={i} node={node} />
      ))}
    </p>
  );
}

export function LetterPage({
  doc,
  ink,
  startIndex = 0,
}: {
  doc: LetterDoc;
  ink: boolean;
  startIndex?: number;
}) {
  return (
    <>
      {doc.content.map((block, i) => (
        <Block key={i} block={block} index={startIndex + i} ink={ink} />
      ))}
    </>
  );
}

/** "Doim seniki, Amir" → the closing in italic serif, the name in script (C10). */
export function splitSignature(signature: string): { closing: string | null; name: string } {
  const at = signature.lastIndexOf(',');
  if (at <= 0 || at === signature.length - 1) return { closing: null, name: signature.trim() };
  return { closing: signature.slice(0, at + 1).trim(), name: signature.slice(at + 1).trim() };
}
