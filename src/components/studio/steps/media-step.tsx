'use client';

import { useTranslations } from 'next-intl';
import { FilmCard } from '../media/film-card';
import { PhotoGrid } from '../media/photo-grid';
import { VoiceCard } from '../media/voice-card';
import { useStudioNav } from '../studio-chrome';
import { StepFooter } from '../step-layout';
import { useStudio } from '../studio-provider';

/** Used only while entitlements cannot be read (the server still decides). */
const FALLBACK = { photosPerLetter: 20, voiceNoteSeconds: 120, film: false };

/** S04 · Suratlar va ovoz. */
export function MediaStep() {
  const t = useTranslations('studio');
  const { draft, limits } = useStudio();
  const nav = useStudioNav();
  const maxPhotos = limits?.photosPerLetter ?? FALLBACK.photosPerLetter;
  const count = draft.media.filter((m) => m.type === 'photo' && m.status !== 'failed').length;

  return (
    <div className="box-border flex flex-1 flex-col gap-3.5 px-[clamp(20px,3cqi,56px)] pt-6 pb-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="m-0 font-serif text-[36px] leading-none font-normal tablet:text-[44px]">
          {t('media.title')}
        </h1>
        <span className="text-[13px] text-ink-muted">
          {t('media.photoCount', { count, max: maxPhotos })}
        </span>
      </div>
      <PhotoGrid maxPhotos={maxPhotos} />
      <div className="mt-1 grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-3.5">
        <VoiceCard maxSeconds={limits?.voiceNoteSeconds ?? FALLBACK.voiceNoteSeconds} />
        <FilmCard included={limits?.film ?? FALLBACK.film} />
      </div>
      <StepFooter
        backHref={nav.hrefFor('letter')}
        next={{ href: nav.hrefFor('theme'), label: t('nav.next.media') }}
      />
    </div>
  );
}
