import type { AspectType } from '../calc/types';

export interface AspectMeta {
  key: AspectType;
  nameIt: string;
  symbol: string;
  angle: number;
  defaultOrb: number;   // degrees
  major: boolean;
  cssColor: string;     // for line rendering
}

export const ASPECTS: readonly AspectMeta[] = [
  { key: 'conjunction',     nameIt: 'Congiunzione',     symbol: '☌', angle: 0,   defaultOrb: 8, major: true,  cssColor: 'var(--amata-tn-aspect-neutral, #6b5d4f)' },
  { key: 'opposition',      nameIt: 'Opposizione',      symbol: '☍', angle: 180, defaultOrb: 8, major: true,  cssColor: 'var(--amata-tn-aspect-hard, #b85042)' },
  { key: 'trine',           nameIt: 'Trigono',          symbol: '△', angle: 120, defaultOrb: 7, major: true,  cssColor: 'var(--amata-tn-aspect-soft, #4a7c59)' },
  { key: 'square',          nameIt: 'Quadrato',         symbol: '□', angle: 90,  defaultOrb: 7, major: true,  cssColor: 'var(--amata-tn-aspect-hard, #b85042)' },
  { key: 'sextile',         nameIt: 'Sestile',          symbol: '✱', angle: 60,  defaultOrb: 5, major: true,  cssColor: 'var(--amata-tn-aspect-soft, #4a7c59)' },
  // 0.7.3 (2026-11-27, approval 598): these two were swapped. Quincunx = bar over an inverted V
  // (the shape of U+26BB ⚻), semisextile = V on a bar (U+26BA ⚺). Same two code points as before,
  // so the bundled symbol font still covers them.
  { key: 'quincunx',        nameIt: 'Quinconce',        symbol: '⊼', angle: 150, defaultOrb: 3, major: false, cssColor: 'var(--amata-tn-aspect-minor, #a8956c)' },
  { key: 'semisextile',     nameIt: 'Semisestile',      symbol: '⊻', angle: 30,  defaultOrb: 2, major: false, cssColor: 'var(--amata-tn-aspect-minor, #a8956c)' },
  { key: 'semisquare',      nameIt: 'Semiquadrato',     symbol: '∠', angle: 45,  defaultOrb: 2, major: false, cssColor: 'var(--amata-tn-aspect-minor, #a8956c)' },
  { key: 'sesquiquadrate',  nameIt: 'Sesquiquadrato',   symbol: '⦨', angle: 135, defaultOrb: 2, major: false, cssColor: 'var(--amata-tn-aspect-minor, #a8956c)' },
] as const;

export function aspectMeta(key: AspectType): AspectMeta {
  return ASPECTS.find((a) => a.key === key)!;
}
