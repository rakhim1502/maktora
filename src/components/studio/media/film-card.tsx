'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { MEDIA_RULES } from '@/features/media/rules';
import { useStudio } from '../studio-provider';
import { formatLength, isPrepareError, prepareTimed } from './prepare-media';
import { useUploader } from './use-uploader';

type Phase =
  { name: 'idle' } | { name: 'uploading'; progress: number } | { name: 'error'; message: string };

/** S04's short film: up to 60 seconds, plays after the photos, muted until tapped. */
export function FilmCard({ included }: { included: boolean }) {
  const t = useTranslations('studio.media');
  const tErrors = useTranslations('studio.errors');
  const { draft, readOnly } = useStudio();
  const upload = useUploader();
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const film = draft.media.find((m) => m.type === 'video' && m.status === 'ready') ?? null;
  const maxSeconds = MEDIA_RULES.video.maxSeconds;

  const send = async (file: File) => {
    const prepared = await prepareTimed(file, 'video', maxSeconds);
    if (isPrepareError(prepared)) {
      setPhase({
        name: 'error',
        message:
          prepared.code === 'tooBig'
            ? t('errors.tooBig', { size: prepared.sizeMb, max: prepared.maxMb })
            : prepared.code === 'tooLong'
              ? t('errors.tooLong', {
                  length: formatLength(prepared.seconds),
                  max: formatLength(maxSeconds),
                })
              : t('errors.type'),
      });
      return;
    }
    setPhase({ name: 'uploading', progress: 0 });
    const result = await upload('video', prepared, (f) =>
      setPhase({ name: 'uploading', progress: Math.round(f * 100) }),
    );
    if (result.ok) setPhase({ name: 'idle' });
    else
      setPhase({
        name: 'error',
        message: result.code === 'failed' ? t('errors.failed') : tErrors(result.code),
      });
  };

  return (
    <section
      aria-labelledby="film-title"
      className={
        film
          ? 'flex flex-col gap-2 border border-ink/18 bg-paper p-4'
          : 'flex flex-col justify-center gap-2 border border-dashed border-ink/30 p-4'
      }
    >
      <h2 id="film-title" className="m-0 font-sans text-[14px] font-medium">
        {t('film.title')}
      </h2>
      {film?.url ? (
        <video
          src={film.url}
          controls
          muted
          playsInline
          preload="metadata"
          className="aspect-video w-full bg-ink object-contain"
        />
      ) : (
        <span className="text-[13px] leading-normal text-ink-muted">{t('film.hint')}</span>
      )}
      {!included ? (
        <span className="text-[13px] leading-normal text-gold-ink">{t('film.notIncluded')}</span>
      ) : null}
      {phase.name === 'uploading' ? (
        <div role="status" className="flex flex-col gap-2">
          <span className="text-[12px] text-ink-soft">
            {t('uploading', { percent: phase.progress })}
          </span>
          <div className="h-[3px] bg-ink/12">
            <div className="h-full bg-burgundy" style={{ width: `${phase.progress}%` }} />
          </div>
        </div>
      ) : null}
      {phase.name === 'error' ? (
        <p role="alert" className="m-0 text-[13px] leading-[1.45] text-error">
          {phase.message}
        </p>
      ) : null}
      {!readOnly && included && phase.name !== 'uploading' ? (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="min-h-11 cursor-pointer self-start rounded-xs border border-ink/35 bg-transparent px-3.5 font-sans text-[13px] text-ink hover:border-ink/60"
        >
          {film ? t('film.replace') : t('film.choose')}
        </button>
      ) : null}
      <input
        ref={fileRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void send(file);
        }}
      />
    </section>
  );
}
