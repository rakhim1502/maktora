import { Cormorant_Garamond, DM_Sans, Pinyon_Script } from 'next/font/google';

/**
 * E1 typography, self-hosted by next/font (no runtime request to Google).
 * latin-ext covers Uzbek Latin and names from other languages; the Uzbek
 * apostrophes ‘ ’ (U+2018/2019) and ʻ (U+02BB) are in the latin subset.
 */

/** Everything read with feeling: headings, letters, numerals. */
export const cormorant = Cormorant_Garamond({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--font-cormorant',
  display: 'swap',
});

/** Every control: buttons, fields, labels, navigation. Variable weight + optical size. */
export const dmSans = DM_Sans({
  subsets: ['latin', 'latin-ext'],
  axes: ['opsz'],
  variable: '--font-dm-sans',
  display: 'swap',
});

/** Signatures only, never below 30px. */
export const pinyon = Pinyon_Script({
  subsets: ['latin', 'latin-ext'],
  weight: '400',
  variable: '--font-pinyon',
  display: 'swap',
});

export const fontVariables = `${cormorant.variable} ${dmSans.variable} ${pinyon.variable}`;
