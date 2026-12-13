import type { AsteroidKey, BodyKey, Chart } from '../calc/types';
import { ASTEROIDS } from './planets';
import { isSafeUrl, type LinkRule } from './links';

/**
 * 0.8.9 (task 3786) — Amata's conjunction readings: an asteroid or a fixed star "congiunta a" one of the four
 * angles or the ten planets. Each reading is a link-table rule with `c` (the target) and either `p` (the
 * asteroid) or `f` (the star). A reading is shown only when the chart really has that conjunction.
 */

/**
 * The orb of an asteroid reading, in degrees of ecliptic longitude.
 *
 * Every one of her twelve asteroid articles states the criterion in the same words: the conjunction counts
 * "entro circa un grado di longitudine". owner fixed it at 1° on 2026-12-11. It is NOT the 3° of
 * `chart.asteroidAspects` (the aspects table), which is why contacts are measured here from the positions.
 * The fixed stars use the engine's own conjunctions, already cut at FIXED_STAR_ASPECT_ORB (also 1°).
 */
export const ASTEROID_PASSAGE_ORB = 1;

/** What a reading can be about, in the order her articles list them. */
export const CONJUNCTION_TARGETS = [
  'asc', 'dc', 'mc', 'ic',
  'sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto',
] as const;
export type ConjunctionTarget = (typeof CONJUNCTION_TARGETS)[number];

const ANGLES: ReadonlySet<string> = new Set(['asc', 'dc', 'mc', 'ic']);
const TARGET_SET: ReadonlySet<string> = new Set(CONJUNCTION_TARGETS);

export function isConjunctionTarget(key: string): key is ConjunctionTarget {
  return TARGET_SET.has(key);
}

export function isAngle(key: string): boolean {
  return ANGLES.has(key);
}

/**
 * A target whose place depends on the birth time: the four angles, and the Moon (about 13° a day, so a noon
 * chart's Moon can sit several degrees from the real one). With no birth time these get no conjunction reading
 * (owner, 2026-12-12). The Moon itself, its card and its sign reading are not touched by this.
 */
export function isTimeDependentTarget(key: string): boolean {
  return ANGLES.has(key) || key === 'moon';
}

/** One conjunction of the chart that has a reading behind it. */
export interface ConjunctionContact {
  kind: 'asteroid' | 'star';
  /** the asteroid key, or the star's Swiss Ephemeris name */
  who: string;
  target: ConjunctionTarget;
  /** degrees, 0 … 1 */
  orb: number;
  /** the reading: her article at the heading's anchor */
  url: string;
  /** the heading of the reading ("Cerere congiunta all’Ascendente") */
  label: string;
}

/** A rule is a conjunction rule when it names a target. links.ts keeps them out of the sign/house slots. */
export function isConjunctionRule(rule: LinkRule): boolean {
  return typeof rule.c === 'string' && rule.c !== '';
}

/**
 * The reading for "<who> congiunta a <target>": the FIRST matching rule in table order, so a row she adds by
 * hand before the seeded ones wins. Unsafe or empty urls never match.
 */
export function resolveConjunction(
  rules: readonly LinkRule[],
  who: { asteroid: string } | { star: string },
  target: ConjunctionTarget,
): { url: string; label: string } | null {
  for (const rule of rules) {
    if (!rule || rule.c !== target || typeof rule.u !== 'string' || !rule.u || !isSafeUrl(rule.u)) continue;
    if ('asteroid' in who) {
      if (rule.f || rule.p !== who.asteroid) continue;
    } else if (rule.p || rule.f !== who.star) {
      continue;
    }
    return { url: rule.u, label: rule.l || 'Approfondisci' };
  }
  return null;
}

function norm360(x: number): number {
  const r = x % 360;
  return r < 0 ? r + 360 : r;
}

/** The smaller arc between two longitudes, 0 … 180. */
export function separation(a: number, b: number): number {
  const d = norm360(a - b);
  return d > 180 ? 360 - d : d;
}

/** The longitude of each target in this chart: the planets and AC/MC from the positions, DC = AC + 180°, IC = MC + 180°. */
export function targetLongitudes(chart: Chart): Map<ConjunctionTarget, number> {
  const out = new Map<ConjunctionTarget, number>();
  const at = (body: BodyKey): number | undefined => chart.positions.find((p) => p.body === body)?.longitude;
  for (const t of CONJUNCTION_TARGETS) {
    let lon: number | undefined;
    if (t === 'dc') {
      const asc = at('asc');
      lon = asc === undefined ? undefined : norm360(asc + 180);
    } else if (t === 'ic') {
      const mc = at('mc');
      lon = mc === undefined ? undefined : norm360(mc + 180);
    } else {
      lon = at(t);
    }
    if (typeof lon === 'number' && Number.isFinite(lon)) out.set(t, lon);
  }
  return out;
}

export interface ContactOptions {
  /** the birth time is not known: the angles and the Moon are not certain (the chart stands at noon), so no reading for them */
  timeUnknown?: boolean;
}

/**
 * Asteroid readings of this chart: each asteroid (in the calculator's order) within ASTEROID_PASSAGE_ORB of a
 * target that has a reading; inside one asteroid, the closest first. An asteroid with no position (outside its
 * ephemeris file, or the file did not load) has no contacts. Icarus has no readings, so it never shows.
 */
export function asteroidContacts(chart: Chart, rules: readonly LinkRule[], opts: ContactOptions = {}): ConjunctionContact[] {
  if (!rules.some(isConjunctionRule)) return [];
  const targets = targetLongitudes(chart);
  const out: ConjunctionContact[] = [];
  for (const meta of ASTEROIDS) {
    const ast = (chart.asteroids ?? []).find((a) => a.body === meta.key);
    const lon = ast?.position?.longitude;
    if (typeof lon !== 'number' || !Number.isFinite(lon)) continue;
    const mine: ConjunctionContact[] = [];
    for (const [target, tlon] of targets) {
      if (opts.timeUnknown && isTimeDependentTarget(target)) continue;
      const orb = separation(lon, tlon);
      if (orb > ASTEROID_PASSAGE_ORB) continue;
      const reading = resolveConjunction(rules, { asteroid: meta.key as AsteroidKey }, target);
      if (!reading) continue;
      mine.push({ kind: 'asteroid', who: meta.key, target, orb, url: reading.url, label: reading.label });
    }
    mine.sort((a, b) => a.orb - b.orb);
    out.push(...mine);
  }
  return out;
}

/**
 * Fixed-star readings of this chart: the engine's star conjunctions (≤ 1°, already closest first) whose target
 * is one of the fourteen and that have a reading. Conjunctions to Chirone, Lilith or the Node stay in the table
 * only; so would any non-conjunction aspect, should the engine ever list one.
 */
export function starContacts(chart: Chart, rules: readonly LinkRule[], opts: ContactOptions = {}): ConjunctionContact[] {
  if (!rules.some(isConjunctionRule)) return [];
  const out: ConjunctionContact[] = [];
  const list = [...(chart.fixedStarAspects ?? [])].sort((a, b) => a.orb - b.orb);
  for (const a of list) {
    if (a.type !== 'conjunction' || !isConjunctionTarget(a.body)) continue;
    if (!(a.orb <= ASTEROID_PASSAGE_ORB)) continue;
    if (opts.timeUnknown && isTimeDependentTarget(a.body)) continue;
    const reading = resolveConjunction(rules, { star: a.star }, a.body);
    if (!reading) continue;
    out.push({ kind: 'star', who: a.star, target: a.body, orb: a.orb, url: reading.url, label: reading.label });
  }
  return out;
}

/** Both, asteroids first, then stars: the order of the cards and of the printed passages. */
export function conjunctionContacts(chart: Chart, rules: readonly LinkRule[], opts: ContactOptions = {}): ConjunctionContact[] {
  return [...asteroidContacts(chart, rules, opts), ...starContacts(chart, rules, opts)];
}

/** 0.8.9: a fixed star's article, from the page's localised data (no request on page view). */
export interface StarArticle {
  url: string;
  title: string;
}

/**
 * The star → article map the plugin localised (`AmataTemaNatale.stars`, { "<Swiss Ephemeris name>": { u, t } }).
 * Only http(s) or site-relative urls are kept; anything else, or no map at all, is simply no link.
 */
export function readStarArticles(): Map<string, StarArticle> {
  const out = new Map<string, StarArticle>();
  const g = (globalThis as Record<string, any>).AmataTemaNatale;
  const raw = g && g.stars;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [name, v] of Object.entries(raw as Record<string, any>)) {
    if (!v || typeof v.u !== 'string' || !v.u || !isSafeUrl(v.u)) continue;
    out.set(name, { url: v.u, title: typeof v.t === 'string' ? v.t : '' });
  }
  return out;
}

/**
 * "0° 32′" — the orb rounded to the minute, as the star table prints it. One exception (QA L5, 0.8.9): a contact
 * the cards show is within 1°, and 0° 59′ 30″ or more would round to "1° 00′", which reads as "exactly 1°" (or
 * outside the rule). It reads "0° 59′" instead, so a shown card never says 1° 00′.
 */
export function formatOrb(orb: number): string {
  let minutes = Math.round(orb * 60);
  if (orb <= ASTEROID_PASSAGE_ORB && minutes >= 60) minutes = 59;
  return `${Math.floor(minutes / 60)}° ${String(minutes % 60).padStart(2, '0')}′`;
}
