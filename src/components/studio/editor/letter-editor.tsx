'use client';

import Bold from '@tiptap/extension-bold';
import Document from '@tiptap/extension-document';
import Italic from '@tiptap/extension-italic';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import { Extension, Node, mergeAttributes } from '@tiptap/core';
import { Placeholder, UndoRedo } from '@tiptap/extensions';
import { Plugin } from '@tiptap/pm/state';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  PAGE_TEXT_MAX,
  letterDocSchema,
  type LetterBlock,
  type LetterDoc,
} from '@/features/letters/document';
import { cn } from '@/lib/utils/cn';

/**
 * The letter's page (S03): a ProseMirror editor (Tiptap) limited to what a
 * letter needs: paragraphs, bold and italic, a pause between thoughts, and a
 * photo placed in the text. It reads and writes the stored LetterDoc shape
 * directly; anything else (pasted headings, links, images) is reduced to
 * plain paragraphs by the schema.
 */

export interface EditorPhoto {
  id: string;
  url: string | null;
  label: string;
}

export interface LetterEditorApi {
  insertText: (text: string) => void;
  insertPause: () => void;
  insertPhoto: (mediaId: string) => void;
  focus: () => void;
}

export interface LetterEditorLabels {
  sheet: string;
  pause: string;
  photoInText: string;
  photoMissing: string;
  placeholder: string;
}

const Pause = Node.create<{ label: string }>({
  name: 'pause',
  group: 'block',
  atom: true,
  selectable: true,
  addOptions: () => ({ label: '' }),
  parseHTML: () => [{ tag: 'hr[data-pause]' }],
  renderHTML({ HTMLAttributes }) {
    return [
      'hr',
      mergeAttributes(HTMLAttributes, {
        'data-pause': '',
        'aria-label': this.options.label,
        class: 'letter-pause',
      }),
    ];
  },
});

const Photo = Node.create<{
  lookup: () => (id: string) => EditorPhoto | null;
  missing: string;
  label: string;
}>({
  name: 'photo',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addOptions: () => ({ lookup: () => () => null, missing: '', label: '' }),
  addAttributes: () => ({
    mediaId: {
      default: null,
      parseHTML: (el) => el.getAttribute('data-media-id'),
      renderHTML: (attrs) => ({ 'data-media-id': attrs.mediaId }),
    },
  }),
  parseHTML: () => [{ tag: 'figure[data-media-id]' }],
  renderHTML: ({ HTMLAttributes }) => [
    'figure',
    mergeAttributes(HTMLAttributes, { class: 'letter-photo' }),
  ],
  addNodeView() {
    return ({ node }) => {
      const figure = document.createElement('figure');
      figure.className = 'letter-photo';
      figure.contentEditable = 'false';
      const photo = this.options.lookup()(node.attrs.mediaId as string);
      if (photo?.url) {
        const img = document.createElement('img');
        img.src = photo.url;
        img.alt = `${this.options.label}: ${photo.label}`;
        img.loading = 'lazy';
        figure.append(img);
      } else {
        const missing = document.createElement('span');
        missing.textContent = photo ? photo.label : this.options.missing;
        figure.append(missing);
      }
      return { dom: figure };
    };
  },
});

/** Refuses edits that would take the page past PAGE_TEXT_MAX (the server's limit). */
const PageLimit = Extension.create<{ onBlocked: () => void }>({
  name: 'pageLimit',
  addOptions: () => ({ onBlocked: () => {} }),
  addProseMirrorPlugins() {
    const options = this.options;
    const length = (doc: import('@tiptap/pm/model').Node) =>
      doc.textBetween(0, doc.content.size, '\n\n', '').trim().length;
    return [
      new Plugin({
        filterTransaction(tr) {
          if (!tr.docChanged) return true;
          const after = length(tr.doc);
          if (after <= PAGE_TEXT_MAX || after <= length(tr.before)) return true;
          options.onBlocked();
          return false;
        },
      }),
    ];
  },
});

/** Editor JSON → LetterDoc, dropping attributes the stored shape does not have. */
function toLetterDoc(json: unknown): LetterDoc | null {
  const raw = json as {
    content?: { type: string; content?: unknown[]; attrs?: { mediaId?: unknown } }[];
  };
  const content = (raw.content ?? []).flatMap((block): LetterBlock[] => {
    if (block.type === 'pause') return [{ type: 'pause' }];
    if (block.type === 'photo') {
      return typeof block.attrs?.mediaId === 'string'
        ? [{ type: 'photo', attrs: { mediaId: block.attrs.mediaId } }]
        : [];
    }
    const texts = (
      (block.content ?? []) as { type: string; text?: string; marks?: { type: string }[] }[]
    )
      .filter((t) => t.type === 'text' && t.text)
      .map((t) => {
        const marks = (t.marks ?? [])
          .map((m) => m.type)
          .filter((m): m is 'bold' | 'italic' => m === 'bold' || m === 'italic')
          .map((type) => ({ type }));
        return marks.length
          ? { type: 'text' as const, text: t.text!, marks }
          : { type: 'text' as const, text: t.text! };
      });
    return [texts.length ? { type: 'paragraph', content: texts } : { type: 'paragraph' }];
  });
  // A page that is only one empty paragraph is stored as empty.
  const only = content.length === 1 ? content[0]! : null;
  const trimmed = only?.type === 'paragraph' && !only.content?.length ? [] : content;
  const parsed = letterDocSchema.safeParse({ type: 'doc', content: trimmed });
  return parsed.success ? parsed.data : null;
}

export function LetterEditor({
  pageKey,
  content,
  onChange,
  onTooLong,
  photos,
  font,
  readOnly,
  labels,
  onReady,
  toolbar,
  header,
  footer,
}: {
  /** Changing it loads another page into the editor. */
  pageKey: string;
  content: LetterDoc;
  onChange: (doc: LetterDoc) => void;
  onTooLong: () => void;
  photos: EditorPhoto[];
  font: 'serif' | 'sans';
  readOnly: boolean;
  labels: LetterEditorLabels;
  onReady: (api: LetterEditorApi | null) => void;
  toolbar: (state: { bold: boolean; italic: boolean; editor: Editor | null }) => ReactNode;
  header: ReactNode;
  footer: ReactNode;
}) {
  // The editor is built once per page; it reaches the latest props through refs.
  const bridge = useRef({ photos, onChange, onTooLong });
  /** The last page this editor reported, to tell its own edits from outside changes. */
  const emitted = useRef(JSON.stringify(content));
  useEffect(() => {
    bridge.current = { photos, onChange, onTooLong };
  });

  /* eslint-disable react-hooks/refs -- these callbacks run on editor events (typing, rendering a photo), never during React's render */
  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: !readOnly,
      extensions: [
        Document,
        Paragraph,
        Text,
        Bold,
        Italic,
        UndoRedo,
        Placeholder.configure({ placeholder: labels.placeholder }),
        Pause.configure({ label: labels.pause }),
        Photo.configure({
          lookup: () => (id) => bridge.current.photos.find((p) => p.id === id) ?? null,
          missing: labels.photoMissing,
          label: labels.photoInText,
        }),
        PageLimit.configure({ onBlocked: () => bridge.current.onTooLong() }),
      ],
      content: content.content.length ? content : { type: 'doc', content: [{ type: 'paragraph' }] },
      editorProps: {
        attributes: {
          'aria-label': labels.sheet,
          'aria-multiline': 'true',
          role: 'textbox',
          class: 'letter-prose',
        },
      },
      onUpdate: ({ editor: e }) => {
        const doc = toLetterDoc(e.getJSON());
        if (!doc) return;
        emitted.current = JSON.stringify(doc);
        bridge.current.onChange(doc);
      },
    },
    // A new page is a new document (its own undo history).
    [pageKey],
  );
  /* eslint-enable react-hooks/refs */

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  // A change that did not come from typing here (words restored from this
  // device after a refresh) replaces what the editor shows.
  useEffect(() => {
    if (!editor) return;
    const next = JSON.stringify(content);
    if (next === emitted.current) return;
    emitted.current = next;
    editor.commands.setContent(
      content.content.length ? content : { type: 'doc', content: [{ type: 'paragraph' }] },
      {
        emitUpdate: false,
      },
    );
  }, [editor, content]);

  useEffect(() => {
    if (!editor) {
      onReady(null);
      return;
    }
    onReady({
      insertText: (text) => editor.chain().focus('end').insertContent(text).run(),
      insertPause: () => editor.chain().focus().insertContent({ type: 'pause' }).run(),
      insertPhoto: (mediaId) =>
        editor.chain().focus().insertContent({ type: 'photo', attrs: { mediaId } }).run(),
      focus: () => editor.commands.focus(),
    });
    return () => onReady(null);
  }, [editor, onReady]);

  const marks = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold') ?? false,
      italic: e?.isActive('italic') ?? false,
    }),
  }) ?? { bold: false, italic: false };

  return (
    <>
      {toolbar({ ...marks, editor })}
      <div
        className={cn(
          'flex min-h-[360px] flex-1 flex-col gap-4 border border-ink/14 bg-paper grain px-[clamp(20px,4cqi,64px)] py-10 shadow-[0_30px_50px_-36px_rgb(41_37_34/0.5)]',
          font === 'sans' ? 'letter-sans' : 'letter-serif',
        )}
      >
        {header}
        <EditorContent editor={editor} className="flex min-h-60 flex-1 flex-col" />
        {footer}
      </div>
    </>
  );
}
