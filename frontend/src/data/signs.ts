import type { SignKey } from '../calc/types';

export interface SignMeta {
  key: SignKey;
  index: number;          // 0-11, starts at Aries
  startLongitude: number; // sign boundary
  nameIt: string;
  symbol: string;         // unicode glyph fallback
  element: 'fire' | 'earth' | 'air' | 'water';
  modality: 'cardinal' | 'fixed' | 'mutable';
  rulingPlanet: string;
}

export const SIGNS: readonly SignMeta[] = [
  { key: 'aries',       index: 0,  startLongitude: 0,   nameIt: 'Ariete',      symbol: '♈', element: 'fire',  modality: 'cardinal', rulingPlanet: 'Marte' },
  { key: 'taurus',      index: 1,  startLongitude: 30,  nameIt: 'Toro',        symbol: '♉', element: 'earth', modality: 'fixed',    rulingPlanet: 'Venere' },
  { key: 'gemini',      index: 2,  startLongitude: 60,  nameIt: 'Gemelli',     symbol: '♊', element: 'air',   modality: 'mutable',  rulingPlanet: 'Mercurio' },
  { key: 'cancer',      index: 3,  startLongitude: 90,  nameIt: 'Cancro',      symbol: '♋', element: 'water', modality: 'cardinal', rulingPlanet: 'Luna' },
  { key: 'leo',         index: 4,  startLongitude: 120, nameIt: 'Leone',       symbol: '♌', element: 'fire',  modality: 'fixed',    rulingPlanet: 'Sole' },
  { key: 'virgo',       index: 5,  startLongitude: 150, nameIt: 'Vergine',     symbol: '♍', element: 'earth', modality: 'mutable',  rulingPlanet: 'Mercurio' },
  { key: 'libra',       index: 6,  startLongitude: 180, nameIt: 'Bilancia',    symbol: '♎', element: 'air',   modality: 'cardinal', rulingPlanet: 'Venere' },
  { key: 'scorpio',     index: 7,  startLongitude: 210, nameIt: 'Scorpione',   symbol: '♏', element: 'water', modality: 'fixed',    rulingPlanet: 'Plutone' },
  { key: 'sagittarius', index: 8,  startLongitude: 240, nameIt: 'Sagittario',  symbol: '♐', element: 'fire',  modality: 'mutable',  rulingPlanet: 'Giove' },
  { key: 'capricorn',   index: 9,  startLongitude: 270, nameIt: 'Capricorno',  symbol: '♑', element: 'earth', modality: 'cardinal', rulingPlanet: 'Saturno' },
  { key: 'aquarius',    index: 10, startLongitude: 300, nameIt: 'Acquario',    symbol: '♒', element: 'air',   modality: 'fixed',    rulingPlanet: 'Urano' },
  { key: 'pisces',      index: 11, startLongitude: 330, nameIt: 'Pesci',       symbol: '♓', element: 'water', modality: 'mutable',  rulingPlanet: 'Nettuno' },
] as const;

export function signFromLongitude(longitude: number): SignKey {
  const normalized = ((longitude % 360) + 360) % 360;
  return SIGNS[Math.floor(normalized / 30)]!.key;
}

export function signDegreeFromLongitude(longitude: number): number {
  const normalized = ((longitude % 360) + 360) % 360;
  return normalized % 30;
}

export function signMeta(key: SignKey): SignMeta {
  return SIGNS.find((s) => s.key === key)!;
}
