'use client';

import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useRef, useState } from 'react';
import { ConfirmDialog, InlineMessage } from '@/components/ui';
import {
  PAGES_MAX,
  PAGE_TEXT_MAX,
  plainText,
  readingMinutes,
  wordCount,
} from '@/features/letters/document';
import { SIGNATURE_MAX } from '@/features/letters/schemas';
import { cityForZone, zoneFallbackName } from '@/features/letters/zones';
import { cn } from '@/lib/utils/cn';
import { formatLetterDate } from '@/lib/utils/letter-date';
import type { LetterEditorApi } from '../editor/letter-editor';
import { useLetterNames } from '../names';
import { useStudioNav } from '../studio-chrome';
import { StepFooter } from '../step-layout';
import { useStudio } from '../studio-provider';
import { useNow } from '../use-now';

function EditorLoading({ label }: { label: string }) {
  return (
    <div className="flex min-h-[420px] flex-1 items-center justify-center border border-ink/14 bg-paper grain text-[14px] text-ink-muted">
      {label}
    </div>
  );
}

// The editor (ProseMirror) is the studio's heaviest piece: loaded on this step only.
const LetterEditor = dynamic(() => import('../editor/letter-editor').then((m) => m.LetterEditor), {
  ssr: false,
  loading: () => <EditorLoading label="…" />,
});

const toolButton =
  'inline-flex h-11 min-w-11 cursor-pointer items-center justify-center rounded-xs border-0 bg-transparent px-3 font-sans text-[13px] text-ink hover:bg-ink/5 aria-pressed:bg-ink/8 disabled:cursor-not-allowed disabled:opacity-50';

/** S03 · Xat: the page itself. */
export function LetterStep() {
  const t = useTranslations('studio.letter');
  const tNav = useTranslations('studio.nav');
  const tCities = useTranslations('studio.cities');
  const tErrors = useTranslations('studio.errors');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const { draft, author, editPage, edit, addPage, removePage, readOnly } = useStudio();
  const { to, sender } = useLetterNames();
  const nav = useStudioNav();
  const now = useNow();

  const [pageId, setPageId] = useState(draft.pages[0]?.id ?? null);
  const [api, setApi] = useState<LetterEditorApi | null>(null);
  const [tooLong, setTooLong] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const signoffRef = useRef<HTMLInputElement>(null);
  const onReady = useCallback((next: LetterEditorApi | null) => setApi(next), []);

  const page = draft.pages.find((p) => p.id === pageId) ?? draft.pages[0] ?? null;
  const pageIndex = page ? draft.pages.indexOf(page) : 0;
  const words = draft.pages.reduce((sum, p) => sum + wordCount(plainText(p.content)), 0);
  const photos = draft.media
    .filter((m) => m.type === 'photo' && m.status === 'ready')
    .map((m, i) => ({ id: m.id, url: m.url, label: m.caption || m.fileName || String(i + 1) }));

  const cityId = cityForZone(author.timeZone);
  const place = cityId ? tCities(cityId) : zoneFallbackName(author.timeZone);
  const date = now ? formatLetterDate(now, locale, author.timeZone) : '';

  const promptKey = draft.occasion && draft.occasion !== 'custom' ? draft.occasion : 'custom';
  const prompts = ([1, 2, 3] as const).map((n) => t(`prompts.${promptKey}.${n}`));
  const defaultSignoff = sender ? t('signoffDefault', { name: sender }) : '';

  const onAddPage = async () => {
    if (draft.pages.length >= PAGES_MAX) {
      setPageError(t('pagesFull', { max: PAGES_MAX }));
      return;
    }
    setBusy(true);
    setPageError(null);
    const result = await addPage();
    setBusy(false);
    if ('ok' in result) setPageError(tErrors(result.code));
    else setPageId(result.id);
  };

  const removingIndex = removing ? draft.pages.findIndex((p) => p.id === removing) : -1;

  return (
    <div className="box-border flex flex-1 flex-col gap-[18px] px-[clamp(20px,3cqi,56px)] pt-8 pb-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="m-0 font-serif text-[36px] leading-none font-normal tablet:text-[44px]">
          {to ? t('title', { to }) : t('titleNoName')}
        </h1>
        <span className="text-[13px] text-ink-muted" aria-live="polite">
          {t('stats', { words, minutes: readingMinutes(words) })}
        </span>
      </div>

      {draft.pages.length > 1 || !readOnly ? (
        <div
          role="group"
          aria-label={t('pagesLabel')}
          className="flex flex-wrap items-center gap-1.5"
        >
          {draft.pages.map((p, i) => (
            <span key={p.id} className="inline-flex items-center">
              <button
                type="button"
                aria-pressed={p.id === page?.id}
                onClick={() => setPageId(p.id)}
                className={cn(
                  'min-h-11 cursor-pointer rounded-xs border px-3.5 font-sans text-[13px]',
                  p.id === page?.id
                    ? 'border-ink bg-ink text-ivory'
                    : 'border-ink/25 bg-transparent text-ink',
                )}
              >
                {t('pageTab', { n: i + 1 })}
              </button>
              {draft.pages.length > 1 && !readOnly ? (
                <button
                  type="button"
                  onClick={() => setRemoving(p.id)}
                  aria-label={t('removePage')}
                  title={t('removePage')}
                  className="ml-0.5 inline-flex size-11 cursor-pointer items-center justify-center border-0 bg-transparent text-[18px] text-ink-muted hover:text-error"
                >
                  ×
                </button>
              ) : null}
            </span>
          ))}
          {!readOnly ? (
            <button
              type="button"
              onClick={onAddPage}
              disabled={busy}
              aria-busy={busy || undefined}
              className="min-h-11 cursor-pointer rounded-xs border border-dashed border-ink/35 bg-transparent px-3.5 font-sans text-[13px] text-ink disabled:opacity-60"
            >
              {t('addPage')}
            </button>
          ) : null}
        </div>
      ) : null}
      {pageError ? <InlineMessage tone="warning">{pageError}</InlineMessage> : null}

      {page ? (
        <LetterEditor
          key={page.id}
          pageKey={page.id}
          content={page.content}
          font={draft.fontStyle}
          readOnly={readOnly}
          photos={photos}
          onReady={onReady}
          onChange={(doc) => {
            setTooLong(false);
            editPage(page.id, doc);
          }}
          onTooLong={() => setTooLong(true)}
          labels={{
            sheet: t('sheetLabel'),
            pause: t('pauseLabel'),
            photoInText: t('photoInText'),
            photoMissing: t('photoMissing'),
            placeholder: prompts[0]!,
          }}
          toolbar={({ bold, italic, editor }) => (
            <div
              role="toolbar"
              aria-label={t('toolbar')}
              className="relative flex flex-wrap items-center gap-1 rounded-xs border border-ink/18 bg-paper p-1"
            >
              <button
                type="button"
                className={cn(toolButton, 'w-11 px-0 text-[15px] font-semibold')}
                aria-label={t('bold')}
                aria-pressed={bold}
                disabled={readOnly || !editor}
                onClick={() => editor?.chain().focus().toggleBold().run()}
              >
                B
              </button>
              <button
                type="button"
                className={cn(toolButton, 'w-11 px-0 font-serif text-[19px] italic')}
                aria-label={t('italic')}
                aria-pressed={italic}
                disabled={readOnly || !editor}
                onClick={() => editor?.chain().focus().toggleItalic().run()}
              >
                I
              </button>
              <span aria-hidden className="mx-1.5 h-[22px] w-px bg-ink/18" />
              <button
                type="button"
                className={toolButton}
                disabled={readOnly || !api}
                onClick={() => api?.insertPause()}
              >
                {t('pause')}
              </button>
              <button
                type="button"
                className={toolButton}
                disabled={readOnly}
                onClick={() => signoffRef.current?.focus()}
              >
                {t('signature')}
              </button>
              <button
                type="button"
                className={toolButton}
                disabled={readOnly || !api}
                aria-expanded={pickerOpen}
                aria-controls="photo-picker"
                onClick={() => setPickerOpen((o) => !o)}
              >
                {t('photoHere')}
              </button>
              <span className="ml-auto flex items-center gap-2">
                <label htmlFor="letter-font" className="text-[12px] text-ink-muted">
                  {t('fontLabel')}
                </label>
                <select
                  id="letter-font"
                  value={draft.fontStyle}
                  disabled={readOnly}
                  onChange={(e) => edit({ fontStyle: e.target.value as 'serif' | 'sans' })}
                  className="h-11 rounded-xs border border-ink/20 bg-ivory px-2.5 font-sans text-[13px] text-ink"
                >
                  <option value="serif">{t('fonts.serif')}</option>
                  <option value="sans">{t('fonts.sans')}</option>
                </select>
              </span>
              {pickerOpen ? (
                <div
                  id="photo-picker"
                  role="group"
                  aria-label={t('photoPicker')}
                  className="absolute top-full left-0 z-10 mt-1 flex max-w-[min(420px,100%)] flex-wrap gap-2 rounded-xs border border-ink/18 bg-paper p-3 shadow-[0_20px_40px_-24px_rgb(41_37_34/0.5)]"
                >
                  {photos.length === 0 ? (
                    <p className="m-0 text-[13px] text-ink-muted">{t('photoPickerEmpty')}</p>
                  ) : (
                    photos.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          api?.insertPhoto(p.id);
                          setPickerOpen(false);
                        }}
                        className="relative size-16 cursor-pointer overflow-hidden border border-ink/20 bg-rose p-0"
                        aria-label={p.label}
                      >
                        {p.url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.url} alt="" className="h-full w-full object-cover" />
                        ) : null}
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          )}
          header={
            <div className="flex justify-between gap-4 text-[11px] tracking-[0.16em] text-gold-ink uppercase">
              <span>{date ? t('placeDate', { place, date }) : ' '}</span>
              <span>{t('page', { n: pageIndex + 1 })}</span>
            </div>
          }
          footer={
            <input
              ref={signoffRef}
              type="text"
              aria-label={t('signoffLabel')}
              value={draft.signature ?? defaultSignoff}
              placeholder={t('signoffPlaceholder')}
              maxLength={SIGNATURE_MAX}
              disabled={readOnly}
              onChange={(e) => edit({ signature: e.target.value || null })}
              className="w-full border-0 border-b border-transparent bg-transparent p-0 font-script text-[32px] text-burgundy outline-none placeholder:text-burgundy/40 focus:border-burgundy/40 tablet:text-[36px]"
            />
          }
        />
      ) : (
        <EditorLoading label={t('editorLoading')} />
      )}
      {tooLong ? (
        <InlineMessage tone="warning">
          {t('tooLong', { max: PAGE_TEXT_MAX.toLocaleString() })}
        </InlineMessage>
      ) : null}

      {!readOnly ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="mr-1.5 text-[12px] tracking-[0.14em] text-gold-ink uppercase">
            {t('promptsLabel')}
          </span>
          {prompts.map((p) => (
            <button
              key={p}
              type="button"
              disabled={!api}
              onClick={() => api?.insertText(p)}
              className="min-h-11 cursor-pointer rounded-xs border border-ink/25 bg-transparent px-3.5 font-serif text-[17px] text-ink italic hover:border-ink/50"
            >
              {p}
            </button>
          ))}
        </div>
      ) : null}

      <StepFooter
        backHref={nav.hrefFor('recipient')}
        next={{ href: nav.hrefFor('media'), label: tNav('next.letter') }}
      />

      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          setBusy(true);
          const ok = await removePage(removing);
          setBusy(false);
          if (ok && removing === page?.id)
            setPageId(draft.pages.find((p) => p.id !== removing)?.id ?? null);
          setRemoving(null);
        }}
        eyebrow={t('pagesLabel')}
        title={t('removePageTitle', { n: removingIndex + 1 })}
        body={t('removePageBody')}
        cancelLabel={tCommon('cancel')}
        confirmLabel={t('removePageConfirm')}
        loading={busy}
        tone="danger"
      />
    </div>
  );
}
