/**
 * Couple compatibility (synastry) for the amatagioviale.it prototype.
 *
 * NO SECOND ENGINE: every position comes from Amata's own Tema Natale engine
 * (frontend\src\calc, the code that runs live on
 * /calcola-tema-natale-gratis/ and /calcola-ascendente-gratis/): calculateChart() for a
 * known birth time, and the same engine instance, ephemeris and flags (Moshier + speed)
 * for the day-long ranges used when the time is unknown.
 *
 * Everything here runs in the visitor's browser. Nothing is stored or sent.
 */
import { calculateChart, getEngine } from '../calc/engine';
import { resolveLocalTime } from '../calc/timezone';
import type { BirthData, Chart } from '../calc/types';
import { SIGNS, signFromLongitude, signDegreeFromLongitude, signMeta } from '../data/signs';
import type { ScoreRules } from './score';

export type SynBody = 'sun' | 'moon' | 'mercury' | 'venus' | 'mars' | 'asc';
export type MajorAspect = 'conjunction' | 'opposition' | 'trine' | 'square' | 'sextile';

export const SYN_BODIES: readonly SynBody[] = ['sun', 'moon', 'mercury', 'venus', 'mars', 'asc'];
export const ASPECT_ANGLE: Record<MajorAspect, number> = {
  conjunction: 0, opposition: 180, trine: 120, square: 90, sextile: 60,
};

/** regole.json: orbs and weights, editable without touching code */
export interface Rules {
  orbite: Record<MajorAspect, number>;
  bonusLuminari: number;
  pesi: Record<SynBody, number>;
  fasce: { moltoStretto: number; stretto: number };
  /** 0.8.4: the couple score (see ./score) */
  punteggio: ScoreRules;
}

/** A day-long arc: where a body starts at 00:00 local and how far it moves by 23:59. */
export interface Arc { start: number; span: number }

export interface PersonChart {
  name: string;
  birth: BirthData;
  timeUnknown: boolean;
  /** exact longitudes; the Moon and Ascendant are ABSENT when the time is unknown */
  lon: Partial<Record<SynBody, number>>;
  /** time unknown: the Moon's and the Sun's arcs over the birth day */
  arcs: Partial<Record<'sun' | 'moon', Arc>>;
  chart: Chart;
}

export interface SynAspect {
  a: SynBody;            // body of person 1
  b: SynBody;            // body of person 2
  type: MajorAspect;
  orb: number;           // degrees (time unknown: the smallest orb reachable during the day)
  limit: number;         // the orb allowed for this pair
  /** true when the Moon of a person with no birth time is involved: possible, not certain */
  uncertain: boolean;
  strength: number;      // ordering only, see rankAspects()
}

const norm360 = (d: number): number => ((d % 360) + 360) % 360;
const sep = (x: number, y: number): number => {
  const d = Math.abs(norm360(x - y));
  return d > 180 ? 360 - d : d;
};

/** Compute one person's chart with her engine. */
export async function computePerson(name: string, birth: BirthData): Promise<PersonChart> {
  const chart = await calculateChart(birth);
  const pos = (k: string): number => chart.positions.find((p) => p.body === k)!.longitude;
  const timeUnknown = birth.timeUnknown === true;
  const lon: Partial<Record<SynBody, number>> = {
    sun: pos('sun'), mercury: pos('mercury'), venus: pos('venus'), mars: pos('mars'),
  };
  const arcs: PersonChart['arcs'] = {};
  if (timeUnknown) {
    // Sun, Mercury, Venus, Mars are taken at local noon (they move at most ~2 degrees a day).
    // The Moon moves 12-15 degrees a day, so it is kept as the arc it travels that day.
    arcs.moon = await dayArc(birth, 1);
    arcs.sun = await dayArc(birth, 0);
  } else {
    lon.moon = pos('moon');
    lon.asc = pos('asc');
  }
  return { name, birth, timeUnknown, lon, arcs, chart };
}

/** Longitude at 00:00 and 23:59 local time on the birth day (same engine, same flags). */
async function dayArc(b: BirthData, seId: number): Promise<Arc> {
  const swe = await getEngine();
  const flags = swe.SEFLG_MOSEPH | swe.SEFLG_SPEED;
  const at = (h: number, m: number): number => {
    let off = b.tzOffset;
    if (b.tz) {
      const r = resolveLocalTime(b.tz, b.year, b.month, b.day, h, m);
      off = r.kind === 'gap' ? r.offsetAfter : r.offsetHours;
    }
    const jd = swe.julday(b.year, b.month, b.day, h + m / 60 - off);
    return swe.calc_ut(jd, seId, flags)[0]!;
  };
  const start = norm360(at(0, 0));
  const end = norm360(at(23, 59));
  return { start, span: norm360(end - start) };
}

/** Sample points along a body's possible positions (one point when exact). */
function samples(p: PersonChart, body: SynBody): number[] | null {
  const exact = p.lon[body];
  if (exact !== undefined) return [exact];
  if (body === 'moon' && p.arcs.moon) {
    const { start, span } = p.arcs.moon;
    const n = Math.max(2, Math.ceil(span / 0.25));
    return Array.from({ length: n + 1 }, (_, i) => norm360(start + (span * i) / n));
  }
  return null; // Ascendant with no time: not computed at all
}

/** All cross aspects (person 1 body x person 2 body), one per pair: the tightest that fits. */
export function synastryAspects(p1: PersonChart, p2: PersonChart, rules: Rules): SynAspect[] {
  const out: SynAspect[] = [];
  for (const a of SYN_BODIES) {
    const sa = samples(p1, a);
    if (!sa) continue;
    for (const b of SYN_BODIES) {
      const sb = samples(p2, b);
      if (!sb) continue;
      const lum = a === 'sun' || a === 'moon' || b === 'sun' || b === 'moon';
      let best: SynAspect | null = null;
      for (const type of Object.keys(ASPECT_ANGLE) as MajorAspect[]) {
        const limit = rules.orbite[type] + (lum ? rules.bonusLuminari : 0);
        let orb = Infinity;
        for (const x of sa) for (const y of sb) orb = Math.min(orb, Math.abs(sep(x, y) - ASPECT_ANGLE[type]));
        if (orb <= limit && (!best || orb < best.orb)) {
          best = { a, b, type, orb, limit, uncertain: sa.length > 1 || sb.length > 1, strength: 0 };
        }
      }
      if (best) out.push(best);
    }
  }
  return rankAspects(out, rules);
}

/**
 * Ordering, shown to the visitor in plain words ("Come ordiniamo gli aspetti"; the couple score is ./score):
 * strength = (weight of the two bodies) x (how tight the orb is, 1 at exact, 0 at the limit).
 * Weights live in regole.json. Uncertain aspects (Moon with no birth time) are listed apart
 * and never ranked against the certain ones.
 */
export function rankAspects(list: SynAspect[], rules: Rules): SynAspect[] {
  for (const x of list) {
    x.strength = (rules.pesi[x.a] + rules.pesi[x.b]) * (1 - x.orb / x.limit);
  }
  return list.sort((p, q) => Number(p.uncertain) - Number(q.uncertain) || q.strength - p.strength);
}

/** Sign distance 0..6 along the wheel: 0 same sign, 2 sextile, 3 square, 4 trine, 6 opposite. */
export function signDistance(s1: number, s2: number): number {
  const d = Math.abs(s1 - s2) % 12;
  return Math.min(d, 12 - d);
}

/** Did the Sun change sign during the birth day? (only matters when the time is unknown) */
export function sunSignAmbiguous(p: PersonChart): boolean {
  const arc = p.arcs.sun;
  if (!arc) return false;
  return signFromLongitude(arc.start) !== signFromLongitude(arc.start + arc.span);
}

/** Time unknown and the Sun changes sign that day: the two signs and the local time of the
 * ingress ("HH:MM"), found by bisection on the same engine and flags. */
export async function sunIngress(p: PersonChart): Promise<{ before: number; after: number; time: string } | null> {
  if (!sunSignAmbiguous(p)) return null;
  const b = p.birth;
  const swe = await getEngine();
  const flags = swe.SEFLG_MOSEPH | swe.SEFLG_SPEED;
  const lonAt = (minute: number): number => {
    const h = Math.floor(minute / 60), m = minute % 60;
    let off = b.tzOffset;
    if (b.tz) {
      const r = resolveLocalTime(b.tz, b.year, b.month, b.day, h, m);
      off = r.kind === 'gap' ? r.offsetAfter : r.offsetHours;
    }
    return norm360(swe.calc_ut(swe.julday(b.year, b.month, b.day, h + m / 60 - off), 0, flags)[0]!);
  };
  const first = signIndex(lonAt(0));
  let lo = 0, hi = 1439;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (signIndex(lonAt(mid)) === first) lo = mid; else hi = mid;
  }
  const time = `${String(Math.floor(hi / 60)).padStart(2, '0')}:${String(hi % 60).padStart(2, '0')}`;
  return { before: first, after: signIndex(lonAt(1439)), time };
}

export function signIndex(lon: number): number {
  return Math.floor(norm360(lon) / 30);
}

/** "12°34′ Toro" */
export function fmtLon(lon: number): string {
  const d = signDegreeFromLongitude(lon);
  let deg = Math.floor(d);
  let min = Math.round((d - deg) * 60);
  if (min === 60) { deg += 1; min = 0; }
  return `${deg}°${String(min).padStart(2, '0')}′ ${signMeta(signFromLongitude(lon)).nameIt}`;
}

/** "1°12′" */
export function fmtOrb(orb: number): string {
  let deg = Math.floor(orb);
  let min = Math.round((orb - deg) * 60);
  if (min === 60) { deg += 1; min = 0; }
  return `${deg}°${String(min).padStart(2, '0')}′`;
}

export { SIGNS, signMeta, signFromLongitude };
