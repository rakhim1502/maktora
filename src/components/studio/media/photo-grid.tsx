'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, type DragEvent } from 'react';
import type { StudioMedia } from '@/features/letters/model';
import { MEDIA_RULES, MB } from '@/features/media/rules';
import { cn } from '@/lib/utils/cn';
import { useStudio } from '../studio-provider';
import { isPrepareError, preparePhoto, type PrepareError } from './prepare-media';
import { useUploader } from './use-uploader';

/** A photo on its way: still on this device, not yet in the draft. */
interface LocalUpload {
  key: string;
  file: File;
  name: string;
  phase: 'preparing' | 'uploading' | 'error';
  progress: number;
  error?: PrepareError | { code: 'failed' | 'rejected' | 'limit' | 'other'; message?: string };
}

const CAPTION_MAX = 280;
let nextKey = 0;

/**
 * S04's photographs: the drop zone, the tiles with their captions, upload
 * progress and per-file errors, and reordering by drag or by buttons
 * (keyboard and touch), announced to screen readers.
 */
export function PhotoGrid({ maxPhotos }: { maxPhotos: number }) {
  const t = useTranslations('studio.media');
  const tErrors = useTranslations('studio.errors');
  const { draft, persistence, setMedia, readOnly } = useStudio();
  const upload = useUploader();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const [dropActive, setDropActive] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [limitNote, setLimitNote] = useState(false);

  const photos = draft.media
    .filter((m) => m.type === 'photo')
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const counted = photos.filter((p) => p.status !== 'failed').length;

  const patch = (key: string, change: Partial<LocalUpload>) =>
    setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...change } : u)));

  const run = async (item: LocalUpload, compress = false) => {
    patch(item.key, { phase: 'preparing', progress: 0, error: undefined });
    const prepared = await preparePhoto(item.file, { compress });
    if (isPrepareError(prepared)) {
      patch(item.key, { phase: 'error', error: prepared });
      return;
    }
    patch(item.key, { phase: 'uploading' });
    const result = await upload('photo', prepared, (fraction) =>
      patch(item.key, { progress: Math.round(fraction * 100) }),
    );
    if (result.ok) {
      setUploads((list) => list.filter((u) => u.key !== item.key));
      return;
    }
    const code = result.code;
    patch(item.key, {
      phase: 'error',
      error:
        code === 'failed'
          ? { code: 'failed' }
          : code === 'uploadRejected'
            ? { code: 'rejected' }
            : code === 'limit'
              ? { code: 'limit' }
              : { code: 'other', message: tErrors(code) },
    });
  };

  const addFiles = (files: FileList | File[]) => {
    if (readOnly) return;
    const room = Math.max(
      0,
      maxPhotos - counted - uploads.filter((u) => u.phase !== 'error').length,
    );
    const list = [...files];
    setLimitNote(list.length > room);
    const items = list.slice(0, room).map<LocalUpload>((file) => ({
      key: `u${nextKey++}`,
      file,
      name: file.name,
      phase: 'preparing',
      progress: 0,
    }));
    setUploads((current) => [...current, ...items]);
    // One at a time: phones on slow connections finish each photo in turn.
    void items.reduce<Promise<void>>(
      (chain, item) => chain.then(() => run(item)),
      Promise.resolve(),
    );
  };

  const errorText = (error: NonNullable<LocalUpload['error']>) => {
    switch (error.code) {
      case 'tooBig':
        return t('errors.tooBig', { size: error.sizeMb, max: error.maxMb });
      case 'type':
        return t('errors.type');
      case 'heic':
        return t('errors.heic');
      case 'unreadable':
        return t('errors.unreadable');
      case 'failed':
        return t('errors.failed');
      case 'rejected':
        return t('errors.rejected');
      case 'limit':
        return t('errors.limit', { max: maxPhotos });
      case 'tooLong':
        return t('errors.unreadable');
      case 'other':
        return error.message ?? t('errors.failed');
    }
  };

  const reorder = (ordered: StudioMedia[], movedId: string) => {
    const withOrder = ordered.map((p, i) => ({ ...p, sortOrder: i }));
    setMedia((list) => [...list.filter((m) => m.type !== 'photo'), ...withOrder]);
    const position = withOrder.findIndex((p) => p.id === movedId) + 1;
    setAnnouncement(t('moved', { n: photos.findIndex((p) => p.id === movedId) + 1, position }));
    void persistence.reorderMedia(
      draft.id,
      withOrder.map((p) => p.id),
    );
  };

  const move = (id: string, delta: number) => {
    const from = photos.findIndex((p) => p.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= photos.length) return;
    const next = [...photos];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    reorder(next, id);
  };

  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const next = photos.filter((p) => p.id !== dragId);
    const at = next.findIndex((p) => p.id === targetId);
    next.splice(
      at < 0 ? next.length : at,
      0,
      photos.find((p) => p.id === dragId)!,
    );
    reorder(next, dragId);
    setDragId(null);
  };

  const remove = async (id: string) => {
    setMedia((list) => list.filter((m) => m.id !== id));
    await persistence.deleteMedia(draft.id, id);
  };

  const saveCaption = (id: string, caption: string) => {
    const value = caption.replace(/\s+/gu, ' ').trim().slice(0, CAPTION_MAX) || null;
    setMedia((list) => list.map((m) => (m.id === id ? { ...m, caption: value } : m)));
    void persistence.updateMedia(id, { caption: value ?? '' });
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDropActive(false);
    if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) addFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={readOnly || counted >= maxPhotos}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDropActive(true);
          }
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={onDrop}
        className={cn(
          'flex min-h-[72px] cursor-pointer items-center justify-center gap-4 rounded-xs border border-dashed border-gold-heading bg-transparent px-4 py-3 text-left font-sans text-ink',
          'hover:bg-paper/60 disabled:cursor-not-allowed disabled:opacity-60',
          dropActive && 'border-burgundy bg-paper',
        )}
      >
        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden className="shrink-0">
          <path
            d="M13 18 V5 M7.5 10.5 L13 5 L18.5 10.5 M4 19 V22 H22 V19"
            fill="none"
            stroke="#642B3B"
            strokeWidth="1.5"
          />
        </svg>
        <span className="flex flex-col gap-0.5">
          <span className="text-[15px] font-medium">
            {dropActive ? t('dropActive') : t('drop')}
          </span>
          <span className="text-[12px] text-ink-muted">
            {t('dropHint', { max: MEDIA_RULES.photo.maxBytes / MB })}
          </span>
        </span>
      </button>
      {limitNote ? (
        <p role="alert" className="m-0 text-[13px] text-warning">
          {t('errors.limit', { max: maxPhotos })}
        </p>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {photos.length || uploads.length ? (
        <ul
          aria-label={t('photosLabel')}
          className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(140px,100%),1fr))] gap-3.5 p-0"
        >
          {photos.map((photo, i) => (
            <li
              key={photo.id}
              draggable={!readOnly && photo.status === 'ready'}
              onDragStart={(e) => {
                setDragId(photo.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (dragId) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                dropOn(photo.id);
              }}
              onDragEnd={() => setDragId(null)}
              className={cn('flex flex-col gap-1.5', dragId === photo.id && 'opacity-50')}
            >
              <figure className="m-0 flex flex-col gap-1.5">
                {photo.status === 'failed' ? (
                  <div
                    role="alert"
                    className="box-border flex aspect-square flex-col justify-between border border-error bg-error-wash p-2.5"
                  >
                    <span className="text-[12px] leading-[1.4] text-error">
                      {t('errors.failed')}
                    </span>
                  </div>
                ) : (
                  <div
                    className="relative box-border flex aspect-square items-end overflow-hidden bg-rose p-2 text-[11px] text-ink-soft"
                    {...(photo.status === 'pending' ? { role: 'status' } : {})}
                  >
                    {photo.url ? (
                      // Short-lived signed URL from private storage.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photo.url}
                        alt={photo.caption || t('photoN', { n: i + 1 })}
                        className="absolute inset-0 h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <span>
                        {photo.status === 'pending' ? t('preparing') : t('photoN', { n: i + 1 })}
                      </span>
                    )}
                  </div>
                )}
                <figcaption>
                  {photo.status === 'ready' ? (
                    <input
                      type="text"
                      defaultValue={photo.caption ?? ''}
                      placeholder={t('addCaption')}
                      aria-label={t('captionLabel', { n: i + 1 })}
                      maxLength={CAPTION_MAX}
                      disabled={readOnly}
                      onBlur={(e) => {
                        if ((e.target.value.trim() || null) !== photo.caption)
                          saveCaption(photo.id, e.target.value);
                      }}
                      className="min-h-9 w-full border-0 border-b border-transparent bg-transparent p-0 font-sans text-[12px] text-ink-soft placeholder:text-ink-muted focus:border-burgundy/40 focus:outline-none"
                    />
                  ) : (
                    <span className="text-[12px] text-ink-muted">{photo.fileName}</span>
                  )}
                </figcaption>
              </figure>
              {!readOnly ? (
                <div className="flex items-center gap-0.5">
                  {photo.status === 'ready' ? (
                    <>
                      <button
                        type="button"
                        aria-label={t('moveEarlier', { n: i + 1 })}
                        disabled={i === 0}
                        onClick={() => move(photo.id, -1)}
                        className="size-11 cursor-pointer border-0 bg-transparent text-[16px] text-ink disabled:opacity-30"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        aria-label={t('moveLater', { n: i + 1 })}
                        disabled={i === photos.length - 1}
                        onClick={() => move(photo.id, 1)}
                        className="size-11 cursor-pointer border-0 bg-transparent text-[16px] text-ink disabled:opacity-30"
                      >
                        →
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    aria-label={t('removeLabel', { n: i + 1 })}
                    onClick={() => void remove(photo.id)}
                    className="ml-auto min-h-11 cursor-pointer border-0 bg-transparent px-1 font-sans text-[12px] text-ink-muted underline underline-offset-4 hover:text-error"
                  >
                    {t('remove')}
                  </button>
                </div>
              ) : null}
            </li>
          ))}
          {uploads.map((u) => (
            <li key={u.key} className="flex flex-col gap-1.5">
              <figure className="m-0 flex flex-col gap-1.5">
                {u.phase === 'error' && u.error ? (
                  <div
                    role="alert"
                    className="box-border flex aspect-square flex-col justify-between gap-2 border border-error bg-error-wash p-2.5"
                  >
                    <span className="text-[12px] leading-[1.4] text-error">
                      {errorText(u.error)}
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {u.error.code === 'tooBig' ? (
                        <button
                          type="button"
                          onClick={() => void run(u, true)}
                          className="min-h-11 cursor-pointer rounded-xs border border-error bg-transparent px-2.5 font-sans text-[12px] text-error"
                        >
                          {t('compressRetry')}
                        </button>
                      ) : u.error.code === 'failed' || u.error.code === 'other' ? (
                        <button
                          type="button"
                          onClick={() => void run(u)}
                          className="min-h-11 cursor-pointer rounded-xs border border-error bg-transparent px-2.5 font-sans text-[12px] text-error"
                        >
                          {t('retry')}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setUploads((list) => list.filter((x) => x.key !== u.key))}
                        className="min-h-11 cursor-pointer border-0 bg-transparent px-1 font-sans text-[12px] text-error underline underline-offset-4"
                      >
                        {t('dismiss')}
                      </button>
                    </span>
                  </div>
                ) : (
                  <div
                    role="status"
                    aria-label={t('uploadingLabel', { name: u.name, percent: u.progress })}
                    className="box-border flex aspect-square flex-col justify-end gap-2 border border-ink/14 bg-panel p-2.5"
                  >
                    <span className="text-[11px] text-ink-soft">
                      {u.phase === 'preparing'
                        ? t('preparing')
                        : t('uploading', { percent: u.progress })}
                    </span>
                    <div className="h-[3px] bg-ink/12">
                      <div
                        className="h-full bg-burgundy transition-[width] duration-200"
                        style={{ width: `${u.phase === 'preparing' ? 4 : u.progress}%` }}
                      />
                    </div>
                  </div>
                )}
                <figcaption className="truncate text-[12px] text-ink-muted">{u.name}</figcaption>
              </figure>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
