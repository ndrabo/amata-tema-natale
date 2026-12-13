/**
 * Couple score (Tema Natale 0.8.4, the owner's decision 2026-12-09): one headline percentage and three
 * sub-scores, all calculated from the FULL set of contacts between the two charts that ./synastry
 * finds with Amata's engine (Sun, Moon, Mercury, Venus, Mars, Ascendant; five major aspects).
 * Never from the Sun signs alone.
 *
 * Per aspect:   contribution = pair weight x closeness x polarity x certainty
 *   pair weight  pesi[a] + pesi[b]                 (regole.json "pesi", the same weights that order the list)
 *   closeness    1 - orb / allowed orb             (1 at exact, 0 at the orb edge)
 *   polarity     punteggio.polarita[type], unless punteggio.eccezioni["<pair>|<type>"] names the combination
 *                (trine/sextile positive, square/opposition negative, conjunction by planet pair)
 *   certainty    punteggio.fattoreIncerto for a "possibile" aspect (the Moon of someone born at an
 *                unknown time), else 1. With no time the Ascendant is absent, so it adds nothing.
 * Total raw     = the sum over every aspect, each counted once.
 * Sub-score raw = the sum over the aspects whose planet pair is in that group's "coppie", plus every
 *                other aspect multiplied by the group's "resto" (Stabilità uses it for the overall
 *                balance of harmony and tension).
 * Percentage    = minimo + (massimo - minimo) / (1 + e^(-(raw - centro) / scala)), rounded.
 *                A smooth S-curve: it never reaches 0 or 100. centro and scala were set by running
 *                the engine over thousands of random couples (compatibility-tool/score-calibration/).
 *
 * Every number above lives in regole.json ("punteggio"), so Amata can change it without code.
 * Pure functions, no DOM: the calibration script runs this same file in Node.
 */
import type { MajorAspect, SynAspect, SynBody } from './synastry';
import { SYN_BODIES } from './synastry';

export const SCORE_GROUPS = ['attrazione', 'dialogo', 'stabilita'] as const;
export type ScoreGroup = typeof SCORE_GROUPS[number];

export interface Curve { centro: number; scala: number }

export interface ScoreRules {
  polarita: Record<MajorAspect, number>;
  /** "<pair>|<aspect>" e.g. "venus-mars|conjunction": wins over polarita */
  eccezioni: Record<string, number>;
  fattoreIncerto: number;
  limiti: { minimo: number; massimo: number };
  totale: Curve;
  gruppi: Record<ScoreGroup, Curve & { coppie: string[]; resto: number }>;
}

export interface CoupleScore {
  total: number;
  groups: Record<ScoreGroup, number>;
  raw: { total: number } & Record<ScoreGroup, number>;
  /** at least one person has no birth time: the score rests on fewer, less certain contacts */
  lessCertain: boolean;
}

/** Canonical pair key: the two bodies in SYN_BODIES order, e.g. Mars of one + Venus of the other = "venus-mars". */
export function pairKey(a: SynBody, b: SynBody): string {
  const [x, y] = [a, b].sort((p, q) => SYN_BODIES.indexOf(p) - SYN_BODIES.indexOf(q));
  return `${x}-${y}`;
}

/** Every valid pair key (21). */
export const ALL_PAIRS: readonly string[] = (() => {
  const out: string[] = [];
  SYN_BODIES.forEach((a, i) => SYN_BODIES.slice(i).forEach((b) => out.push(pairKey(a, b))));
  return out;
})();

/** One aspect's signed contribution. */
export function contribution(x: SynAspect, pesi: Record<SynBody, number>, r: ScoreRules): number {
  const key = pairKey(x.a, x.b);
  const pol = r.eccezioni[`${key}|${x.type}`] ?? r.polarita[x.type];
  const closeness = Math.max(0, 1 - x.orb / x.limit);
  return (pesi[x.a] + pesi[x.b]) * closeness * pol * (x.uncertain ? r.fattoreIncerto : 1);
}

export function curve(raw: number, c: Curve, lim: ScoreRules['limiti']): number {
  return lim.minimo + (lim.massimo - lim.minimo) / (1 + Math.exp(-(raw - c.centro) / c.scala));
}

export function coupleScore(aspects: SynAspect[], pesi: Record<SynBody, number>, r: ScoreRules, lessCertain: boolean): CoupleScore {
  let total = 0;
  const g = { attrazione: 0, dialogo: 0, stabilita: 0 } as Record<ScoreGroup, number>;
  for (const x of aspects) {
    const c = contribution(x, pesi, r);
    total += c;
    const key = pairKey(x.a, x.b);
    for (const k of SCORE_GROUPS) {
      const grp = r.gruppi[k];
      g[k] += grp.coppie.includes(key) ? c : c * grp.resto;
    }
  }
  const pct = (raw: number, c: Curve): number => Math.round(curve(raw, c, r.limiti));
  return {
    total: pct(total, r.totale),
    groups: { attrazione: pct(g.attrazione, r.gruppi.attrazione), dialogo: pct(g.dialogo, r.gruppi.dialogo), stabilita: pct(g.stabilita, r.gruppi.stabilita) },
    raw: { total, ...g },
    lessCertain,
  };
}

// ------------------------------------------------------------------ regole.json -> ScoreRules (data only)
const ASPECTS: readonly MajorAspect[] = ['conjunction', 'opposition', 'trine', 'square', 'sextile'];

function inRange(v: unknown, lo: number, hi: number, d: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d;
}

/** The shipped defaults (= plugin/assets/compat/regole.json "punteggio"); used for any value that is
 * missing or out of range, so a typo in her file never stops the calculator. */
export const DEFAULT_SCORE_RULES: ScoreRules = {
  polarita: { trine: 1, sextile: 0.8, square: -1, opposition: -0.6, conjunction: 0.5 },
  eccezioni: {
    'sun-moon|conjunction': 1, 'moon-venus|conjunction': 1, 'venus-mars|conjunction': 1, 'sun-venus|conjunction': 1,
    'moon-moon|conjunction': 0.8, 'venus-venus|conjunction': 0.8, 'mercury-mercury|conjunction': 0.8, 'mercury-venus|conjunction': 0.8,
    'moon-asc|conjunction': 0.8, 'venus-asc|conjunction': 0.8,
    'sun-mars|conjunction': 0.2, 'moon-mars|conjunction': 0, 'mars-asc|conjunction': 0.2,
    'mars-mars|conjunction': -0.3, 'mercury-mars|conjunction': -0.2,
    'venus-mars|square': 0.2, 'venus-mars|opposition': 0.4, 'sun-moon|opposition': 0,
  },
  fattoreIncerto: 0.5,
  limiti: { minimo: 3, massimo: 98 },
  totale: { centro: 1, scala: 32 },
  gruppi: {
    attrazione: { coppie: ['venus-mars', 'sun-venus', 'sun-mars', 'moon-venus', 'moon-mars', 'sun-moon', 'venus-venus', 'mars-mars', 'venus-asc', 'mars-asc'], resto: 0, centro: -1, scala: 23 },
    dialogo: { coppie: ['sun-mercury', 'moon-mercury', 'mercury-mercury', 'mercury-venus', 'mercury-mars', 'mercury-asc', 'moon-moon', 'sun-moon', 'moon-venus'], resto: 0, centro: -3, scala: 20 },
    stabilita: { coppie: ['sun-sun', 'sun-moon', 'moon-moon', 'sun-asc', 'moon-asc', 'asc-asc'], resto: 0.25, centro: -1.5, scala: 18.5 },
  },
};

function curveOf(v: unknown, d: Curve): Curve {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { centro: inRange(o.centro, -500, 500, d.centro), scala: inRange(o.scala, 1, 500, d.scala) };
}

export function normaliseScoreRules(j: unknown): ScoreRules {
  const d = DEFAULT_SCORE_RULES;
  const o = (j && typeof j === 'object' && !Array.isArray(j) ? j : {}) as Record<string, any>;
  const pol = {} as Record<MajorAspect, number>;
  for (const a of ASPECTS) pol[a] = inRange(o.polarita?.[a], -2, 2, d.polarita[a]);
  let ecc: Record<string, number> = { ...d.eccezioni };
  if (o.eccezioni && typeof o.eccezioni === 'object' && !Array.isArray(o.eccezioni)) {
    ecc = {};
    for (const [k, v] of Object.entries(o.eccezioni as Record<string, unknown>)) {
      const [pair, asp] = k.split('|');
      if (ALL_PAIRS.includes(pair ?? '') && ASPECTS.includes(asp as MajorAspect) && typeof v === 'number' && Number.isFinite(v) && v >= -2 && v <= 2) ecc[k] = v;
    }
  }
  const lo = inRange(o.limiti?.minimo, 0, 20, d.limiti.minimo);
  const hi = inRange(o.limiti?.massimo, 80, 100, d.limiti.massimo);
  const gruppi = {} as ScoreRules['gruppi'];
  for (const k of SCORE_GROUPS) {
    const src = o.gruppi?.[k];
    const pairs = Array.isArray(src?.coppie) ? (src.coppie as unknown[]).filter((p): p is string => typeof p === 'string' && ALL_PAIRS.includes(p)) : [];
    gruppi[k] = {
      ...curveOf(src, d.gruppi[k]),
      coppie: pairs.length ? pairs : d.gruppi[k].coppie.slice(),
      resto: inRange(src?.resto, 0, 1, d.gruppi[k].resto),
    };
  }
  return {
    polarita: pol,
    eccezioni: ecc,
    fattoreIncerto: inRange(o.fattoreIncerto, 0, 1, d.fattoreIncerto),
    limiti: lo < hi ? { minimo: lo, massimo: hi } : { ...d.limiti },
    totale: curveOf(o.totale, d.totale),
    gruppi,
  };
}
