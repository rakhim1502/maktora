import { describe, expect, it } from 'vitest';
import {
  hexToRgb,
  isDarkPaper,
  isHexColor,
  mixChannel,
  normalizeMonogram,
  waxTones,
} from '@/components/envelope/colors';

describe('hexToRgb', () => {
  it('parses 6- and 3-digit hex, with or without #', () => {
    expect(hexToRgb('#642B3B')).toEqual([100, 43, 59]);
    expect(hexToRgb('642b3b')).toEqual([100, 43, 59]);
    expect(hexToRgb('#fff')).toEqual([255, 255, 255]);
  });

  it('rejects invalid colours', () => {
    expect(() => hexToRgb('burgundy')).toThrow();
    expect(isHexColor('#12345')).toBe(false);
    expect(isHexColor('#B49A70')).toBe(true);
  });
});

describe('waxTones (ported from WaxSeal.dc.html mix())', () => {
  it('matches the design formula for deep burgundy', () => {
    // Design: mix(t, w) = round(c + (t - c) * w) per channel.
    const expected = (target: number, weight: number) =>
      '#' +
      [100, 43, 59]
        .map((c) =>
          Math.round(c + (target - c) * weight)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('');
    const tones = waxTones('#642B3B');
    expect(tones.base).toBe('#642B3B');
    expect(tones.light).toBe(expected(255, 0.32));
    expect(tones.hi).toBe(expected(255, 0.5));
    expect(tones.dark).toBe(expected(0, 0.38));
  });

  it('mixes toward white and black', () => {
    expect(mixChannel([0, 0, 0], 255, 1)).toBe('#ffffff');
    expect(mixChannel([255, 255, 255], 0, 1)).toBe('#000000');
    expect(mixChannel([100, 100, 100], 255, 0)).toBe('#646464');
  });
});

describe('isDarkPaper', () => {
  it('treats the design’s dark papers as dark', () => {
    for (const paper of ['#2F2A27', '#292522', '#3A2A2E']) expect(isDarkPaper(paper)).toBe(true);
  });

  it('treats the design’s light papers as light', () => {
    for (const paper of ['#F1EADF', '#E7E0D5', '#E8D6D0', '#F7F4EE', '#EFE3DC', '#DCC7C1']) {
      expect(isDarkPaper(paper)).toBe(false);
    }
  });
});

describe('normalizeMonogram', () => {
  it('defaults to "M"', () => {
    expect(normalizeMonogram(undefined)).toBe('M');
    expect(normalizeMonogram('   ')).toBe('M');
  });

  it('keeps at most two characters', () => {
    expect(normalizeMonogram('L')).toBe('L');
    expect(normalizeMonogram('AL')).toBe('AL');
    expect(normalizeMonogram('Amir')).toBe('Am');
  });

  it('never splits a multi-byte character', () => {
    // Astral-plane letters are two UTF-16 units each; a naive slice(0, 2) would
    // return just the first letter. We must keep two whole characters.
    expect(normalizeMonogram('𝒜𝒷𝒸')).toBe('𝒜𝒷');
    expect(normalizeMonogram('Ғу')).toBe('Ғу');
  });
});
