'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { baseMime } from '@/features/media/rules';
import { useStudio } from '../studio-provider';
import { formatLength, isPrepareError, prepareTimed } from './prepare-media';
import { useUploader } from './use-uploader';

const TRANSCRIPT_MAX = 5000;
const RECORDER_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

/** Decorative bars, filled up to the playback position. */
const BARS = [
  8, 16, 24, 12, 20, 10, 26, 14, 8, 22, 12, 20, 8, 24, 14, 10, 18, 6, 22, 12, 16, 8, 20, 10, 14, 6,
  18, 8, 12,
];

type Phase =
  | { name: 'idle' }
  | { name: 'recording'; seconds: number }
  | { name: 'uploading'; progress: number }
  | { name: 'error'; message: string };

/**
 * S04's voice note: record in the browser (MediaRecorder) or choose a file,
 * listen back, record again (the new one replaces the old once it has
 * uploaded), and add a transcript for those who cannot listen.
 */
export function VoiceCard({ maxSeconds }: { maxSeconds: number }) {
  const t = useTranslations('studio.media');
  const tErrors = useTranslations('studio.errors');
  const { draft, persistence, setMedia, readOnly } = useStudio();
  const upload = useUploader();
  const voice = draft.media.find((m) => m.type === 'audio' && m.status === 'ready') ?? null;

  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(0);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(
    () => () => {
      if (tick.current) clearInterval(tick.current);
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  const send = async (file: File, knownSeconds?: number) => {
    const prepared = await prepareTimed(file, 'audio', maxSeconds, knownSeconds);
    if (isPrepareError(prepared)) {
      const message =
        prepared.code === 'tooBig'
          ? t('errors.tooBig', { size: prepared.sizeMb, max: prepared.maxMb })
          : prepared.code === 'tooLong'
            ? t('errors.tooLong', {
                length: formatLength(prepared.seconds),
                max: formatLength(maxSeconds),
              })
            : t('errors.type');
      setPhase({ name: 'error', message });
      return;
    }
    setPhase({ name: 'uploading', progress: 0 });
    const result = await upload('audio', prepared, (f) =>
      setPhase({ name: 'uploading', progress: Math.round(f * 100) }),
    );
    if (result.ok) setPhase({ name: 'idle' });
    else
      setPhase({
        name: 'error',
        message: result.code === 'failed' ? t('errors.failed') : tErrors(result.code),
      });
  };

  const startRecording = async () => {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPhase({ name: 'error', message: t('voice.unsupported') });
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setPhase({ name: 'error', message: t('voice.micDenied') });
      return;
    }
    const mimeType = RECORDER_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    const started = Date.now();
    rec.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (tick.current) clearInterval(tick.current);
      const seconds = Math.min(maxSeconds, (Date.now() - started) / 1000);
      const type = baseMime(rec.mimeType || mimeType || 'audio/webm');
      const extension = type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'weba';
      const file = new File(chunks, `voice.${extension}`, { type });
      void send(file, seconds);
    };
    recorder.current = rec;
    rec.start(1000);
    setPhase({ name: 'recording', seconds: 0 });
    tick.current = setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      setPhase({ name: 'recording', seconds });
      if (seconds >= maxSeconds && rec.state === 'recording') rec.stop();
    }, 250);
  };

  const stopRecording = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  };

  const saveTranscript = (text: string) => {
    if (!voice) return;
    const value = text.trim().slice(0, TRANSCRIPT_MAX) || null;
    if (value === voice.transcript) return;
    setMedia((list) => list.map((m) => (m.id === voice.id ? { ...m, transcript: value } : m)));
    void persistence.updateMedia(voice.id, { transcript: value ?? '' });
  };

  const length = voice?.durationSeconds ?? null;
  const linkButton =
    'min-h-11 cursor-pointer border-0 bg-transparent p-0 font-sans text-[13px] disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <section
      aria-labelledby="voice-title"
      className="flex flex-col gap-3 border border-ink/18 bg-paper p-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="voice-title" className="m-0 font-sans text-[14px] font-medium">
          {t('voice.title')}
        </h2>
        <span className="text-[12px] text-ink-muted">
          {voice && length !== null
            ? t('voice.length', { max: formatLength(maxSeconds), length: formatLength(length) })
            : t('voice.none', { max: formatLength(maxSeconds) })}
        </span>
      </div>

      {phase.name === 'recording' ? (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={stopRecording}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-error"
            aria-label={t('voice.stop')}
          >
            <span aria-hidden className="size-3.5 bg-ivory" />
          </button>
          <span role="status" className="text-[14px] text-error">
            {t('voice.recording', { length: formatLength(phase.seconds) })}
          </span>
        </div>
      ) : phase.name === 'uploading' ? (
        <div role="status" className="flex flex-col gap-2">
          <span className="text-[12px] text-ink-soft">
            {t('uploading', { percent: phase.progress })}
          </span>
          <div className="h-[3px] bg-ink/12">
            <div className="h-full bg-burgundy" style={{ width: `${phase.progress}%` }} />
          </div>
        </div>
      ) : voice ? (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!voice.url}
            aria-label={playing ? t('voice.pause') : t('voice.play')}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-burgundy disabled:opacity-50"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              {playing ? (
                <path d="M3 2 H6 V12 H3 Z M8 2 H11 V12 H8 Z" fill="#F5F0E7" />
              ) : (
                <path d="M3 1.5 L12 7 L3 12.5 Z" fill="#F5F0E7" />
              )}
            </svg>
          </button>
          <svg viewBox="0 0 200 32" width="100%" height="32" aria-hidden className="flex-1">
            {BARS.map((h, i) => (
              <rect
                key={i}
                x={i * 7}
                y={16 - h / 2}
                width="3"
                height={h}
                fill={i / BARS.length < played ? '#642B3B' : 'rgb(41 37 34 / 0.25)'}
              />
            ))}
          </svg>
          {voice.url ? (
            <audio
              ref={audioRef}
              src={voice.url}
              preload="none"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => {
                setPlaying(false);
                setPlayed(0);
              }}
              onTimeUpdate={(e) => {
                const a = e.currentTarget;
                if (a.duration && Number.isFinite(a.duration))
                  setPlayed(a.currentTime / a.duration);
              }}
            />
          ) : null}
        </div>
      ) : null}

      {phase.name === 'error' ? (
        <p role="alert" className="m-0 text-[13px] leading-[1.45] text-error">
          {phase.message}
        </p>
      ) : null}

      {!readOnly && phase.name !== 'recording' && phase.name !== 'uploading' ? (
        <div className="flex flex-wrap gap-x-4">
          <button
            type="button"
            onClick={() => void startRecording()}
            className={`${linkButton} text-burgundy`}
          >
            {voice ? t('voice.rerecord') : t('voice.record')}
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={`${linkButton} text-ink-muted`}
          >
            {t('voice.upload')}
          </button>
          {voice ? (
            <button
              type="button"
              aria-expanded={transcriptOpen}
              aria-controls="voice-transcript"
              onClick={() => setTranscriptOpen((o) => !o)}
              className={`${linkButton} text-ink-muted`}
            >
              {voice.transcript ? t('voice.editTranscript') : t('voice.addTranscript')}
            </button>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept="audio/mpeg,audio/mp4,audio/aac,audio/webm,audio/ogg,.mp3,.m4a,.aac,.ogg,.weba"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void send(file);
            }}
          />
        </div>
      ) : null}

      {voice && transcriptOpen ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="voice-transcript" className="text-[13px] font-medium">
            {t('voice.transcriptLabel')}
          </label>
          <textarea
            id="voice-transcript"
            defaultValue={voice.transcript ?? ''}
            maxLength={TRANSCRIPT_MAX}
            rows={4}
            disabled={readOnly}
            onBlur={(e) => saveTranscript(e.target.value)}
            aria-describedby="voice-transcript-hint"
            className="rounded-xs border border-ink/35 bg-ivory p-3 font-sans text-[15px] text-ink"
          />
          <span id="voice-transcript-hint" className="text-[12px] text-ink-muted">
            {t('voice.transcriptHint')}
          </span>
        </div>
      ) : null}
    </section>
  );
}
