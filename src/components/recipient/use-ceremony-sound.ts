'use client';

import { useCallback, useRef, useSyncExternalStore } from 'react';

/**
 * The ceremony's quiet sounds (C2 "Ovoz yoniq/o‘chiq"): wax cracking and
 * paper moving. They are synthesised with the Web Audio API from filtered
 * noise, so nothing is downloaded. Off by default ("Ovoz yoqimli, lekin shart
 * emas"); the choice lasts for the visit (sessionStorage).
 */

export type CeremonySound = 'crack' | 'paper';

const KEY = 'maktora:ceremony-sound';
const listeners = new Set<() => void>();

function readSetting(): boolean {
  try {
    return sessionStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function noiseBuffer(context: AudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function play(context: AudioContext, sound: CeremonySound) {
  const now = context.currentTime;
  if (sound === 'crack') {
    // Two short, bright snaps a few milliseconds apart.
    for (const [offset, gainValue] of [
      [0, 0.55],
      [0.045, 0.35],
    ] as const) {
      const source = context.createBufferSource();
      source.buffer = noiseBuffer(context, 0.08);
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2400;
      filter.Q.value = 0.9;
      const gain = context.createGain();
      gain.gain.setValueAtTime(gainValue, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.07);
      source.connect(filter).connect(gain).connect(context.destination);
      source.start(now + offset);
    }
    return;
  }
  // Paper: a soft swish that rises and falls.
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(context, 0.7);
  const filter = context.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(900, now);
  filter.frequency.linearRampToValueAtTime(2600, now + 0.6);
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.12, now + 0.18);
  gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.68);
  source.connect(filter).connect(gain).connect(context.destination);
  source.start(now);
}

export function useCeremonySound() {
  const enabled = useSyncExternalStore(subscribe, readSetting, () => false);
  const contextRef = useRef<AudioContext | null>(null);

  const setEnabled = useCallback((on: boolean) => {
    try {
      sessionStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      // Private mode: the choice simply isn't remembered.
    }
    listeners.forEach((l) => l());
  }, []);

  const playSound = useCallback(
    (sound: CeremonySound) => {
      if (!enabled || typeof window === 'undefined' || !('AudioContext' in window)) return;
      try {
        contextRef.current ??= new AudioContext();
        void contextRef.current.resume();
        play(contextRef.current, sound);
      } catch {
        // Sound is a nicety; failing silently is the right behaviour.
      }
    },
    [enabled],
  );

  return { enabled, setEnabled, play: playSound };
}
