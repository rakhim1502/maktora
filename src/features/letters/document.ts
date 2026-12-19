import { z } from 'zod';

/**
 * The letter's text: a deliberately tiny document format (the studio editor's
 * JSON, restricted). Paragraphs of text with bold and italic, a "pause" (S03
 * "+ To‘xtam", a breath between thoughts) and a photo placed in the text
 * ("Shu yerga surat"). Nothing else is accepted, and it is rendered by React
 * components, never as HTML — so a letter cannot carry markup or scripts.
 */

/** Characters of text on one page of a letter. */
export const PAGE_TEXT_MAX = 10_000;
/** Pages ("1-sahifa") per letter. */
export const PAGES_MAX = 10;
/** Paragraphs, pauses and photos on one page. */
const BLOCKS_MAX = 600;

// Type aliases (not interfaces) so documents are assignable to the database's Json type.
export type LetterText = {
  type: 'text';
  text: string;
  marks?: { type: 'bold' | 'italic' }[];
};

export type LetterBlock =
  | { type: 'paragraph'; content?: LetterText[] }
  | { type: 'pause' }
  | { type: 'photo'; attrs: { mediaId: string } };

export type LetterDoc = {
  type: 'doc';
  content: LetterBlock[];
};

const markSchema = z.object({ type: z.enum(['bold', 'italic']) }).strict();

const textSchema = z
  .object({
    type: z.literal('text'),
    text: z.string().min(1).max(PAGE_TEXT_MAX),
    marks: z.array(markSchema).max(2).optional(),
  })
  .strict();

const paragraphSchema = z
  .object({
    type: z.literal('paragraph'),
    content: z.array(textSchema).max(2_000).optional(),
  })
  .strict();

const pauseSchema = z.object({ type: z.literal('pause') }).strict();

const photoSchema = z
  .object({
    type: z.literal('photo'),
    attrs: z.object({ mediaId: z.uuid() }).strict(),
  })
  .strict();

const blockSchema = z.discriminatedUnion('type', [paragraphSchema, pauseSchema, photoSchema]);

export const letterDocSchema: z.ZodType<LetterDoc> = z
  .object({
    type: z.literal('doc'),
    content: z.array(blockSchema).max(BLOCKS_MAX),
  })
  .strict()
  .refine((doc) => plainText(doc).length <= PAGE_TEXT_MAX, { message: 'pageTooLong' });

export const EMPTY_DOC: LetterDoc = { type: 'doc', content: [] };

/** Parses stored or submitted content; anything invalid becomes an empty page. */
export function parseLetterDoc(value: unknown): LetterDoc {
  const parsed = letterDocSchema.safeParse(value);
  return parsed.success ? parsed.data : EMPTY_DOC;
}

/** The page's words, paragraphs separated by blank lines. */
export function plainText(doc: Pick<LetterDoc, 'content'>): string {
  return doc.content
    .filter((block) => block.type === 'paragraph')
    .map((block) => (block.content ?? []).map((t) => t.text).join(''))
    .join('\n\n')
    .trim();
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/u).length : 0;
}

/** Reading time at an unhurried 200 words a minute, at least one minute. */
export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 200));
}

export function isEmptyDoc(doc: Pick<LetterDoc, 'content'>): boolean {
  return plainText(doc).length === 0;
}

/** A page from plain text: one paragraph per line break. */
export function docFromText(text: string): LetterDoc {
  return {
    type: 'doc',
    content: text
      .split(/\n+/u)
      .map((line) =>
        line
          ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
          : { type: 'paragraph' },
      ),
  };
}

/** Media ids of the photos placed in the text. */
export function photoIds(doc: Pick<LetterDoc, 'content'>): string[] {
  return doc.content.flatMap((block) => (block.type === 'photo' ? [block.attrs.mediaId] : []));
}

/** The opening of the letter, for previews ("excerpt" in LivePreview). */
export function excerpt(doc: Pick<LetterDoc, 'content'>, max = 260): string {
  const text = plainText(doc);
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}
