'use client';

import { motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { formatLength } from '@/components/studio/media/prepare-media';
import { cn } from '@/lib/utils/cn';
import { useCeremony, useRecipientNames } from './ceremony-context';
import { useMedia } from './media';
import { Eyebrow, primaryAction, Screen } from './screen';
import { useCeremonyServices } from './services';

/** The outlined "go on" action at the foot of the night screens (C7). */
function OnwardButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[52px] w-full cursor-pointer items-center justify-center rounded-xs border border-ivory/40 bg-transparent px-4 font-sans text-[15px] text-ivory transition-colors hover:bg-ivory/10"
    >
      {label}
    </button>
  );
}

function MediaFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('recipient.common');
  return (
    <div className="flex flex-col items-start gap-2 text-[13px] text-ivory/85">
      <span role="alert">{t('mediaFailed')}</span>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 cursor-pointer border-0 bg-transparent px-0 font-sans text-[13px] text-ivory underline underline-offset-4"
      >
        {t('retry')}
      </button>
    </div>
  );
}

// ── C7 · Photos ──────────────────────────────────────────────────────────────

export function GalleryScreen() {
  const t = useTranslations('recipient');
  const { letter, next, stages, stage } = useCeremony();
  const services = useCeremonyServices();
  const names = useRecipientNames(letter);
  const { urls, status, request, refresh } = useMedia();
  const photos = letter.media.filter((m) => m.type === 'photo');
  const [index, setIndex] = useState(0);
  const [errored, setErrored] = useState<ReadonlySet<string>>(() => new Set());
  const viewed = useRef(new Set<number>());
  const total = photos.length;
  const photo = photos[index];

  useEffect(request, [request]);
  useEffect(() => {
    if (viewed.current.has(index)) return;
    viewed.current.add(index);
    services.event('photo_viewed', { index });
  }, [index, services]);

  const go = (to: number) => setIndex(((to % total) + total) % total);
  const nextStage = stages[stages.indexOf(stage) + 1];
  const onward =
    nextStage && nextStage !== 'signature'
      ? names.sender
        ? t('gallery.onward', { sender: names.sender })
        : t('gallery.onwardNoSender')
      : t('common.continue');
  const url = photo ? urls?.[photo.id] : undefined;

  if (!photo) return null;
  return (
    <Screen ground="ink" className="gap-[18px] px-6 pt-5 pb-7">
      <div className="flex h-11 items-center justify-between">
        <Eyebrow tone="goldSoft">{t('gallery.eyebrow')}</Eyebrow>
        <span aria-live="polite" className="text-[13px] text-ivory/80">
          {t('gallery.position', { n: index + 1, total })}
        </span>
      </div>

      <section
        aria-roledescription="carousel"
        aria-label={
          names.sender ? t('gallery.label', { sender: names.sender }) : t('gallery.labelNoSender')
        }
        className="flex min-h-0 flex-1 flex-col gap-4"
        onKeyDown={(e) => {
          if (total < 2) return;
          if (e.key === 'ArrowLeft') go(index - 1);
          if (e.key === 'ArrowRight') go(index + 1);
        }}
      >
        <motion.figure
          key={photo.id}
          className="m-0 flex min-h-0 flex-1 animate-[c-slide_0.6s_var(--ease-paper)_both] flex-col gap-3.5"
          drag={total > 1 ? 'x' : false}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.2}
          onDragEnd={(_, info) => {
            if (info.offset.x < -60) go(index + 1);
            else if (info.offset.x > 60) go(index - 1);
          }}
          aria-roledescription="slide"
          aria-label={t('gallery.dot', { n: index + 1, total })}
        >
          <div className="relative flex min-h-0 flex-1 items-center justify-center bg-ink-soft">
            {url && !errored.has(photo.id) ? (
              // Private, short-lived links: not passed through the image optimiser.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={url}
                alt={photo.caption || t('gallery.photo', { n: index + 1 })}
                draggable={false}
                decoding="async"
                className="absolute inset-0 h-full w-full object-contain select-none"
                onError={() => {
                  setErrored((s) => new Set(s).add(photo.id));
                }}
              />
            ) : status === 'failed' || errored.has(photo.id) ? (
              <div className="p-4">
                <MediaFailed
                  onRetry={() => {
                    setErrored(new Set());
                    refresh();
                  }}
                />
              </div>
            ) : (
              <span className="text-[12px] text-ivory/70">{t('common.loading')}</span>
            )}
          </div>
          {photo.caption ? (
            <figcaption className="text-center font-script text-[30px] leading-[1.15]">
              {photo.caption}
            </figcaption>
          ) : null}
        </motion.figure>

        {total > 1 ? (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => go(index - 1)}
              aria-label={t('gallery.prev')}
              className="size-12 cursor-pointer rounded-full border border-ivory/30 bg-transparent text-[18px] text-ivory transition-colors hover:bg-ivory/10"
            >
              ←
            </button>
            <div className="flex flex-wrap justify-center gap-0.5">
              {photos.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => go(i)}
                  aria-label={t('gallery.dot', { n: i + 1, total })}
                  aria-current={i === index ? 'true' : undefined}
                  className="flex h-11 w-7 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
                >
                  <span
                    className={cn(
                      'block h-1.5 rounded-full transition-[width] duration-200',
                      i === index ? 'w-[18px] bg-gold-soft' : 'w-1.5 bg-ivory/40',
                    )}
                  />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => go(index + 1)}
              aria-label={t('gallery.next')}
              className="size-12 cursor-pointer rounded-full border border-ivory/30 bg-transparent text-[18px] text-ivory transition-colors hover:bg-ivory/10"
            >
              →
            </button>
          </div>
        ) : null}
      </section>

      <OnwardButton label={onward} onClick={next} />
    </Screen>
  );
}

// ── C8 · Voice and film ──────────────────────────────────────────────────────

/** Bar heights of the design's waveform (R08), as [y, height] in a 40px band. */
const BARS = [
  [15, 10],
  [10, 20],
  [5, 30],
  [12, 16],
  [7, 26],
  [14, 12],
  [3, 34],
  [11, 18],
  [15, 10],
  [6, 28],
  [12, 16],
  [8, 24],
  [14, 12],
  [4, 32],
  [11, 18],
  [16, 8],
  [7, 26],
  [12, 16],
  [9, 22],
  [15, 10],
  [6, 28],
  [13, 14],
  [10, 20],
  [16, 8],
  [8, 24],
  [13, 14],
  [11, 18],
  [15, 10],
] as const;

/** Splits a transcript into sentences, to follow along as it plays. */
function sentences(text: string): string[] {
  return (
    text
      .replace(/\s+/gu, ' ')
      .match(/[^.!?…]+[.!?…]*\s*/gu)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? []
  );
}

export function VoiceScreen() {
  const t = useTranslations('recipient');
  const { letter, next } = useCeremony();
  const services = useCeremonyServices();
  const names = useRecipientNames(letter);
  const { urls, status, request, refresh } = useMedia();
  const voice = letter.media.find((m) => m.type === 'audio');
  const film = letter.media.find((m) => m.type === 'video');
  const audio = useRef<HTMLAudioElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(voice?.durationSeconds ?? 0);
  const [filmOn, setFilmOn] = useState(false);
  const [failed, setFailed] = useState(false);
  const played = useRef({ audio: false, video: false });

  useEffect(request, [request]);

  const lines = voice?.transcript ? sentences(voice.transcript) : [];
  const progress = duration > 0 ? Math.min(1, time / duration) : 0;
  const current = lines.length
    ? Math.min(lines.length - 1, Math.floor(progress * lines.length))
    : -1;

  const toggle = async () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
        if (!played.current.audio) {
          played.current.audio = true;
          services.event('audio_played');
        }
      } catch {
        setFailed(true);
      }
    } else {
      el.pause();
    }
  };

  const watch = async () => {
    setFilmOn(true);
    const el = video.current;
    if (!el) return;
    try {
      await el.play();
      if (!played.current.video) {
        played.current.video = true;
        services.event('video_played');
      }
    } catch {
      // The controls stay available; the recipient can start it themselves.
    }
  };

  const voiceUrl = voice ? urls?.[voice.id] : undefined;
  const filmUrl = film ? urls?.[film.id] : undefined;
  const eyebrow = voice ? t('voice.eyebrow') : t('voice.filmEyebrow');
  const title = voice
    ? names.sender
      ? t('voice.title', { sender: names.sender })
      : t('voice.titleNoSender')
    : names.sender
      ? t('voice.filmTitle', { sender: names.sender })
      : t('voice.filmTitleNoSender');

  return (
    <Screen ground="burgundy" className="gap-[22px] overflow-y-auto px-6 pt-9 pb-7">
      <div className="flex flex-col gap-1.5">
        <Eyebrow tone="goldSoft">{eyebrow}</Eyebrow>
        <h1 className="m-0 font-serif text-[34px] leading-[1.05] font-normal">{title}</h1>
      </div>

      {status === 'failed' || failed ? (
        <MediaFailed
          onRetry={() => {
            setFailed(false);
            refresh();
          }}
        />
      ) : null}

      {voice ? (
        <>
          <div className="flex items-center gap-[18px]">
            <button
              type="button"
              onClick={toggle}
              disabled={!voiceUrl}
              aria-label={playing ? t('voice.pause') : t('voice.play')}
              className="flex size-[72px] flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-ivory transition-[transform,background-color] duration-200 hover:bg-white active:scale-[0.96] disabled:cursor-default disabled:opacity-60"
            >
              <svg width="22" height="22" viewBox="0 0 14 14" aria-hidden>
                {playing ? (
                  <path d="M3 2 H6 V12 H3 Z M8 2 H11 V12 H8 Z" fill="#642B3B" />
                ) : (
                  <path d="M4 1.5 L12.5 7 L4 12.5 Z" fill="#642B3B" />
                )}
              </svg>
            </button>
            <div className="flex flex-1 flex-col gap-2">
              <svg viewBox="0 0 220 40" width="100%" height="40" aria-hidden className="block">
                {BARS.map(([y, h], i) => (
                  <rect
                    key={i}
                    x={i * 8}
                    y={y}
                    width={3}
                    height={h}
                    fill={i / BARS.length < progress ? '#D9C29A' : 'rgb(245 240 231 / 0.35)'}
                    className={cn(
                      playing &&
                        'origin-center animate-[c-breathe_1.1s_ease-in-out_infinite] [transform-box:fill-box]',
                    )}
                    style={playing ? { animationDelay: `${(i % 3) * 0.2}s` } : undefined}
                  />
                ))}
              </svg>
              <div className="flex justify-between text-[12px] text-ivory/80">
                <span>{formatLength(Math.floor(time))}</span>
                <span>{duration ? formatLength(Math.round(duration)) : ''}</span>
              </div>
            </div>
            {voiceUrl ? (
              <audio
                ref={audio}
                src={voiceUrl}
                preload="metadata"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => {
                  setPlaying(false);
                  setTime(0);
                }}
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => {
                  if (Number.isFinite(e.currentTarget.duration))
                    setDuration(e.currentTarget.duration);
                }}
                onError={() => setFailed(true)}
                className="hidden"
              />
            ) : null}
          </div>

          {lines.length ? (
            <div className="flex flex-col gap-2.5 border-y border-ivory/20 py-[18px] font-serif text-[20px] leading-[1.4]">
              <span className="font-sans text-[11px] tracking-[0.16em] text-gold-soft uppercase">
                {t('voice.readAlong')}
              </span>
              {lines.map((line, i) => (
                <span
                  key={i}
                  aria-current={i === current && playing ? 'true' : undefined}
                  className={cn(
                    'transition-colors duration-300',
                    current === -1 || i === current || !playing ? 'text-ivory' : 'text-ivory/55',
                  )}
                >
                  {line}
                </span>
              ))}
            </div>
          ) : null}
        </>
      ) : null}

      {film ? (
        <div className="flex flex-col gap-2.5">
          <div className="relative aspect-video w-full bg-[#4E2130]">
            {filmUrl ? (
              <video
                ref={video}
                src={filmUrl}
                muted
                playsInline
                preload="metadata"
                controls={filmOn}
                aria-label={t('voice.filmLabel')}
                onError={() => setFailed(true)}
                className="absolute inset-0 h-full w-full object-contain"
              />
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-3 text-[13px]">
            <span className="text-ivory/85">{t('voice.film')}</span>
            {!filmOn ? (
              <button
                type="button"
                onClick={watch}
                disabled={!filmUrl}
                className="min-h-11 cursor-pointer rounded-xs border border-ivory/40 bg-transparent px-3.5 font-sans text-[13px] text-ivory disabled:opacity-60"
              >
                {t('voice.watchFilm')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <button type="button" onClick={next} className={cn(primaryAction('ivory'), 'mt-auto w-full')}>
        {t('common.continue')}
      </button>
    </Screen>
  );
}
