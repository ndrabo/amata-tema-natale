import type { AsteroidKey, BodyKey } from '../calc/types';

export interface BodyMeta {
  key: BodyKey;
  nameIt: string;
  symbol: string;     // unicode glyph fallback
  order: number;      // display order
  category: 'luminary' | 'personal' | 'social' | 'transpersonal' | 'point' | 'angle' | 'asteroid';
  seId: number | null; // Swiss Ephemeris constant (null = derived/angle)
}

export const BODIES: readonly BodyMeta[] = [
  { key: 'sun',             nameIt: 'Sole',           symbol: '☉', order: 0,  category: 'luminary',     seId: 0 },
  { key: 'moon',            nameIt: 'Luna',           symbol: '☽', order: 1,  category: 'luminary',     seId: 1 },
  { key: 'mercury',         nameIt: 'Mercurio',       symbol: '☿', order: 2,  category: 'personal',     seId: 2 },
  { key: 'venus',           nameIt: 'Venere',         symbol: '♀', order: 3,  category: 'personal',     seId: 3 },
  { key: 'mars',            nameIt: 'Marte',          symbol: '♂', order: 4,  category: 'personal',     seId: 4 },
  { key: 'jupiter',         nameIt: 'Giove',          symbol: '♃', order: 5,  category: 'social',       seId: 5 },
  { key: 'saturn',          nameIt: 'Saturno',        symbol: '♄', order: 6,  category: 'social',       seId: 6 },
  { key: 'uranus',          nameIt: 'Urano',          symbol: '♅', order: 7,  category: 'transpersonal',seId: 7 },
  { key: 'neptune',         nameIt: 'Nettuno',        symbol: '♆', order: 8,  category: 'transpersonal',seId: 8 },
  { key: 'pluto',           nameIt: 'Plutone',        symbol: '♇', order: 9,  category: 'transpersonal',seId: 9 },
  { key: 'chiron',          nameIt: 'Chirone',        symbol: '⚷', order: 10, category: 'point',        seId: 15 },
  { key: 'mean_lilith',     nameIt: 'Lilith',         symbol: '⚸', order: 11, category: 'point',        seId: 12 },
  { key: 'north_node',      nameIt: 'Nodo Nord',      symbol: '☊', order: 12, category: 'point',        seId: 11 },
  { key: 'south_node',      nameIt: 'Nodo Sud',       symbol: '☋', order: 13, category: 'point',        seId: null },
  { key: 'part_of_fortune', nameIt: 'Parte di Fortuna', symbol: '⊗', order: 14, category: 'point',      seId: null },
  { key: 'vertex',          nameIt: 'Vertex',         symbol: 'Vx',     order: 15, category: 'point',        seId: null },
  { key: 'asc',             nameIt: 'Ascendente',     symbol: 'AC',     order: 16, category: 'angle',        seId: null },
  { key: 'mc',              nameIt: 'Medio Cielo',    symbol: 'MC',     order: 17, category: 'angle',        seId: null },
  { key: 'dc',              nameIt: 'Discendente',    symbol: 'DC',     order: 18, category: 'angle',        seId: null },
  { key: 'ic',              nameIt: 'Fondo Cielo',    symbol: 'IC',     order: 19, category: 'angle',        seId: null },
] as const;

/**
 * 0.7.0 — the asteroids (Amata, point 4; owner 2026-11-23; Icaro added in 0.7.2, 2026-11-24). Kept OUT of BODIES, so
 * the engine's planet loop, the distribution and the fixed-star conjunctions are untouched.
 *
 * seId: Ceres-Vesta are Swiss Ephemeris' own SE_CERES..SE_VESTA (17-20, in the bundled
 * seas_18.se1); the others SE_AST_OFFSET (10000) + the asteroid's number, each in its own
 * file (assets/ephe). Cupido is asteroid 763, NOT the Uranian/Hamburg point.
 *
 * symbol: a Unicode glyph only where a BUNDLED font really carries it (checked in the cmap).
 * 0.7.0 round 2 (owner): the plugin ships a subset of Noto Sans Symbols, which has Ceres-Vesta
 * (U+26B3-26B6) - they get their real symbols; the bundled Noto Sans Symbols 2 has Hygiea U+2BDA,
 * Astraea U+2BD9 and Eris U+2BF0 (ERIS FORM ONE, the ")|(" shape - round 3, owner: form two, the
 * circle over a downward arrow, read like Venus at phone size). Neither font has a glyph for Eros, Psyche, Amor, Sappho or Cupido (asteroid
 * 763; U+2BE0 is the Uranian Cupido, a different body) or Icarus (0.7.2: no Unicode code point
 * exists, and no shipped font has an unencoded Icarus glyph either - cmap and glyph names checked):
 * they keep a two-letter code in the "Vx" style (Poppins). `code: true` marks those.
 *
 * 0.7.2 (Amata, owner 2026-11-24): Icaro (1566) joins after Eris, the last in Amata's list.
 * An Apollo asteroid (e = 0.83, perihelion 0.19 AU): it can move several degrees a day near a
 * close Earth approach and turns retrograde fast - nothing here assumes slow motion (the R
 * comes from the speed Swiss Ephemeris returns for that moment).
 */
export interface AsteroidMeta extends BodyMeta {
  key: AsteroidKey;
  /** the asteroid's number in the MPC catalogue */
  number: number;
  /** the ephemeris file under assets/ephe/ (null: in the bundled seas_18.se1) */
  file: string | null;
  /** true: `symbol` is a text code, drawn in Poppins like "Vx" */
  code: boolean;
}

export const ASTEROIDS: readonly AsteroidMeta[] = [
  { key: 'ceres',   nameIt: 'Cerere',  symbol: '⚳', code: false,  number: 1,      file: null,                  order: 20, category: 'asteroid', seId: 17 },
  { key: 'pallas',  nameIt: 'Pallade', symbol: '⚴', code: false,  number: 2,      file: null,                  order: 21, category: 'asteroid', seId: 18 },
  { key: 'juno',    nameIt: 'Giunone', symbol: '⚵', code: false,  number: 3,      file: null,                  order: 22, category: 'asteroid', seId: 19 },
  { key: 'vesta',   nameIt: 'Vesta',   symbol: '⚶', code: false,  number: 4,      file: null,                  order: 23, category: 'asteroid', seId: 20 },
  { key: 'eros',    nameIt: 'Eros',    symbol: 'Er', code: true,  number: 433,    file: 'ast0/se00433s.se1',   order: 24, category: 'asteroid', seId: 10433 },
  { key: 'psyche',  nameIt: 'Psiche',  symbol: 'Ps', code: true,  number: 16,     file: 'ast0/se00016s.se1',   order: 25, category: 'asteroid', seId: 10016 },
  { key: 'amor',    nameIt: 'Amor',    symbol: 'Am', code: true,  number: 1221,   file: 'ast1/se01221s.se1',   order: 26, category: 'asteroid', seId: 11221 },
  { key: 'sappho',  nameIt: 'Saffo',   symbol: 'Sa', code: true,  number: 80,     file: 'ast0/se00080s.se1',   order: 27, category: 'asteroid', seId: 10080 },
  { key: 'cupido',  nameIt: 'Cupido',  symbol: 'Cu', code: true,  number: 763,    file: 'ast0/se00763s.se1',   order: 28, category: 'asteroid', seId: 10763 },
  { key: 'hygiea',  nameIt: 'Igea',    symbol: '⯚', code: false, number: 10,     file: 'ast0/se00010s.se1',   order: 29, category: 'asteroid', seId: 10010 },
  { key: 'astraea', nameIt: 'Astrea',  symbol: '⯙', code: false, number: 5,      file: 'ast0/se00005s.se1',   order: 30, category: 'asteroid', seId: 10005 },
  { key: 'eris',    nameIt: 'Eris',    symbol: '⯰', code: false, number: 136199, file: 'ast136/s136199s.se1', order: 31, category: 'asteroid', seId: 146199 },
  { key: 'icarus',  nameIt: 'Icaro',   symbol: 'Ic', code: true,  number: 1566,   file: 'ast1/se01566s.se1',   order: 32, category: 'asteroid', seId: 11566 },
] as const;

export function isAsteroid(key: BodyKey): boolean {
  return ASTEROIDS.some((a) => a.key === key);
}

export function bodyMeta(key: BodyKey): BodyMeta {
  return BODIES.find((b) => b.key === key) ?? ASTEROIDS.find((a) => a.key === key)!;
}

export const ASPECTABLE_BODIES: readonly BodyKey[] = BODIES
  .filter((b) => b.category !== 'angle' || b.key === 'asc' || b.key === 'mc')
  .map((b) => b.key);
