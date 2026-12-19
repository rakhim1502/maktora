import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge must know our custom font-size tokens, otherwise it treats
 * `text-label` (a size) and `text-ink` (a colour) as conflicting and drops one.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['label', 'small', 'ui', 'letter', 'h2', 'h1', 'display'],
      shadow: ['lift', 'dialog', 'toast'],
      radius: ['xs', 'pill', 'full'],
      ease: ['paper', 'fold'],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
