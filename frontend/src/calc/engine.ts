import SwissEph from 'swisseph-wasm';
import type {
  Aspect,
  AspectType,
  BirthData,
  BodyKey,
  Chart,
  FixedStarAspect,
  FixedStarPosition,
  HouseCusp,
  HouseSystem,
  Position,
  AsteroidPosition,
  TransitSet,
} from './types';
import { FIXED_STARS, FIXED_STAR_ASPECT_ORB } from '../data/fixed-stars';

/** Local override — the package's published .d.ts claims `houses()` returns
 * `number`, but the actual implementation returns `{cusps, ascmc}` as
 * Float64Arrays. */
interface HousesResult {
  cusps: Float64Array;
  ascmc: Float64Array;
  fellBack: boolean;
}
import { BODIES, bodyMeta } from '../data/planets';
import { signFromLongitude, signDegreeFromLongitude } from '../data/signs';
import {
  assignHouse,
  computePartOfFortune,
  isDayBirthFromSunHouse,
} from './derived';
import { computeAspects, orderAspectsByPlanet } from './aspects';
import { ASPECTS } from '../data/aspects';
import { fixstarUt, housesUt } from './swe-safe';
import { computeAsteroids } from './asteroids';
import { resolveLocalTime } from './timezone';

const HOUSE_SYSTEM_CHAR: Record<HouseSystem, string> = {
  placidus: 'P',
  koch: 'K',
  equal: 'E',
  whole_sign: 'W',
  campanus: 'C',
  regiomontanus: 'R',
};

let _swePromise: Promise<SwissEph> | null = null;

/** Lazy singleton — first call loads the WASM, subsequent calls reuse it.
 * Exported (0.6.0) so the ascendant calculator shares the one engine instance. */
export async function getEngine(): Promise<SwissEph> {
  if (!_swePromise) {
    _swePromise = (async () => {
      const swe = new SwissEph();
      await swe.initSwissEph();
      return swe;
    })();
  }
  return _swePromise;
}

export interface ChartOptions {
  /** 0.7.0: also compute the twelve asteroids (the full chart asks; the ascendant
   * calculator does not, so it fetches no asteroid file) */
  asteroids?: boolean;
}

/** Public entry — compute a full natal chart from birth data. */
export async function calculateChart(birth: BirthData, options: ChartOptions = {}): Promise<Chart> {
  const swe = await getEngine();

  // Local time → UT decimal hour
  const localDecimalHour = birth.hour + birth.minute / 60;
  const utDecimalHour = localDecimalHour - birth.tzOffset;
  const jd = swe.julday(birth.year, birth.month, birth.day, utDecimalHour);

  const flags = swe.SEFLG_MOSEPH | swe.SEFLG_SPEED;

  // 1. House cusps + angles (ascendant, MC, vertex come from here)
  const houseSystemChar = HOUSE_SYSTEM_CHAR[birth.houseSystem] ?? 'P';
  // housesUt, not swe.houses(): the wrapper's houses() passes the system letter as a
  // string pointer and every system silently came back as Placidus (see swe-safe.ts).
  const houseResult: HousesResult = housesUt(swe, jd, birth.lat, birth.lng, houseSystemChar);
  // cusps is 1-indexed (cusps[0] is unused), 1..12 are the house cusps
  const cusps12: number[] = [];
  for (let i = 1; i <= 12; i++) cusps12.push(houseResult.cusps[i] as number);

  const ascLongitude = houseResult.ascmc[0] as number;
  const mcLongitude = houseResult.ascmc[1] as number;
  const vertexLongitude = houseResult.ascmc[3] as number;

  // Rate of change of the angles (°/day), for the applying/separating arrows on
  // aspects to AC, MC and Vertex (0.5.1, QA F7). The angles turn about 360°
  // a day, so treating them as fixed got almost every one of those arrows wrong.
  // Central difference over ±1 minute of time.
  const dt = 1 / 1440;
  const before = housesUt(swe, jd - dt, birth.lat, birth.lng, houseSystemChar);
  const after = housesUt(swe, jd + dt, birth.lat, birth.lng, houseSystemChar);
  const rate = (i: number): number => signedDelta(before.ascmc[i]!, after.ascmc[i]!) / (2 * dt);
  const ascSpeed = rate(0);
  const mcSpeed = rate(1);
  const vertexSpeed = rate(3);

  // 2. Planet & point positions from WASM
  const rawPositions = new Map<BodyKey, RawPosition>();

  for (const meta of BODIES) {
    if (meta.seId === null) continue;
    const raw = swe.calc_ut(jd, meta.seId, flags);
    let speed = raw[3]!;
    if (meta.key === 'north_node') {
      // The Moshier true node's own speed figure is off by up to 0.009°/day, and
      // its positions jitter at the scale of seconds — either can flip the arrow of
      // a node aspect to a slow planet (0.5.1, F7 audit). Take the rate from the
      // positions over ±1 hour, where they are smooth (within 0.002°/day of the
      // Swiss-Ephemeris-file node rate on the probe).
      const d = 1 / 24;
      speed = signedDelta(swe.calc_ut(jd - d, meta.seId, flags)[0]!, swe.calc_ut(jd + d, meta.seId, flags)[0]!) / (2 * d);
    }
    rawPositions.set(meta.key, {
      longitude: raw[0]!,
      latitude: raw[1]!,
      speed,
    });
  }

  // 3. Build positions array with house assignments
  const positions: Position[] = [];

  for (const [body, raw] of rawPositions) {
    positions.push(makePosition(body, raw, cusps12));
  }

  // Angles as virtual "bodies"
  positions.push(angleAsPosition('asc', ascLongitude, 1, ascSpeed));
  positions.push(angleAsPosition('mc', mcLongitude, 10, mcSpeed));
  positions.push(angleAsPosition('vertex', vertexLongitude, assignHouse(vertexLongitude, cusps12), vertexSpeed));

  // 0.5.0 (Amata, points 7-8): the South Node is no longer computed at all. It is
  // by definition the North Node + 180°, so it only ever added a duplicate row to
  // the positions table and a meaningless "Nodo Nord opposizione Nodo Sud" aspect.

  // Part of Fortune
  const sun = positions.find((p) => p.body === 'sun')!;
  const moon = positions.find((p) => p.body === 'moon')!;
  const isDayBirth = isDayBirthFromSunHouse(sun.house);
  const pofLongitude = isDayBirth
    ? ascLongitude + moon.longitude - sun.longitude
    : ascLongitude + sun.longitude - moon.longitude;
  const partOfFortune = computePartOfFortune(
    ascLongitude,
    sun.longitude,
    moon.longitude,
    isDayBirth,
    assignHouse(pofLongitude, cusps12),
  );
  // Its rate of change follows from the same formula (which is NOT changed here —
  // the day/night choice is an open decision): only used for the aspect arrows.
  partOfFortune.speed = isDayBirth
    ? ascSpeed + moon.speed - sun.speed
    : ascSpeed + sun.speed - moon.speed;
  positions.push(partOfFortune);

  // 4. House cusps as typed objects
  const houses: HouseCusp[] = cusps12.map((lon, i) => ({
    house: i + 1,
    longitude: lon,
    sign: signFromLongitude(lon),
    signDegree: signDegreeFromLongitude(lon),
  }));

  // 5. Aspects (major only by default — minor optional later), listed grouped by
  // planet in astro-seek order (Amata, point 9) rather than by orb.
  const aspects = orderAspectsByPlanet(computeAspects(positions, { includeMinor: false }));

  // 6. Fixed stars + tight aspects (orb ≤ 1°) to planets and 4 cardinal points
  const fixedStars = computeFixedStars(swe, jd);
  const fixedStarAspects = computeFixedStarAspects(
    fixedStars,
    positions,
    ascLongitude,
    mcLongitude,
  );

  positions.sort((a, b) => bodyMeta(a.body).order - bodyMeta(b.body).order);

  // 7. 0.7.0: the asteroids (table always; wheel behind a switch) and their aspects to the
  // natal planets, points and angles — table only, like Chiron's (no line on the wheel).
  // Asteroid-to-asteroid pairs are not listed.
  const asteroids: AsteroidPosition[] = [];
  if (options.asteroids) {
    for (const a of await computeAsteroids(swe, jd)) {
      asteroids.push(a.raw
        ? { body: a.meta.key, position: makePosition(a.meta.key, a.raw, cusps12) }
        : { body: a.meta.key, position: null, unavailable: a.unavailable ?? 'range' });
    }
  }
  const asteroidAspects = asteroidAspectsFor(positions, asteroids);

  return {
    birth,
    julianDay: jd,
    positions,
    houses,
    aspects,
    fixedStars,
    fixedStarAspects,
    isDayBirth,
    // Placidus / Koch cannot be computed inside the polar circles: Swiss Ephemeris
    // then returns Porphyry cusps. The UI says so instead of silently showing them
    // under the requested system's name (0.5.1, QA F6).
    housesFellBack: houseResult.fellBack,
    asteroids,
    asteroidAspects,
    computedAt: Date.now(),
  };
}

/** 0.7.0 round 2 (owner): asteroid orbs — 3° for the major aspects (conjunction, opposition, trine,
 * square, sextile), 1° for the minor ones (quincunx, semisextile, semisquare, sesquiquadrate). */
export const ASTEROID_ORB_MAJOR = 3;
export const ASTEROID_ORB_MINOR = 1;

/** Aspects between each available asteroid and the natal positions (planets, points, AC, MC), the
 * asteroid always body1; grouped by asteroid in its order, inside a group in planet order. Orbs:
 * ASTEROID_ORB_MAJOR / _MINOR — so, unlike the natal list (major aspects only), the asteroid block
 * also lists the four minor aspects within 1°. Asteroid-to-asteroid pairs are not listed.
 * Exported for the test suite. */
export function asteroidAspectsFor(positions: readonly Position[], asteroids: readonly AsteroidPosition[]): Aspect[] {
  const astro = asteroids.map((a) => a.position).filter((p): p is Position => p !== null);
  if (!astro.length) return [];
  const keys = new Set(astro.map((p) => p.body));
  const orbOverrides: Record<string, number> = {};
  for (const a of ASPECTS) orbOverrides[a.key] = a.major ? ASTEROID_ORB_MAJOR : ASTEROID_ORB_MINOR;
  const all = computeAspects([...positions, ...astro], { includeMinor: true, orbOverrides });
  const rank = (b: BodyKey): number => bodyMeta(b).order;
  return all
    .filter((a) => keys.has(a.body1) !== keys.has(a.body2))
    .map((a) => (keys.has(a.body1) ? a : { ...a, body1: a.body2, body2: a.body1 }))
    .sort((a, b) => rank(a.body1) - rank(b.body1) || rank(a.body2) - rank(b.body2));
}

/** The ten planets whose transits ring the wheel (owner 2026-11-23: Sole-Plutone). */
const TRANSIT_BODIES: readonly BodyKey[] = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];

/** "YYYY-MM-DD" of an instant, on the visitor's own calendar. */
export function localDateString(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 0.7.0 — the transits for the natal `chart` (Amata, point 3).
 *  - `{ now: true }` (the default view): the visitor's current moment, Date.now();
 *  - `{ date: 'YYYY-MM-DD' }` (a picked day): NOON local time at the chart's place (its IANA
 *    zone; a birth without one falls back to the birth's own UTC offset), the usual
 *    convention for a day's transits, so the day reads the same wherever the visitor is.
 * Same ephemeris and flags as the natal planets; houses are the NATAL houses.
 */
export async function calculateTransits(chart: Chart, when: { now: true; at?: number } | { date: string }): Promise<TransitSet> {
  const swe = await getEngine();
  let at: number;
  let date: string;
  const isNow = 'now' in when;
  if ('now' in when) {
    at = when.at ?? Date.now();
    date = localDateString(at);
  } else {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(when.date);
    if (!m) throw new RangeError(`calculateTransits: bad date "${when.date}"`);
    const [y, mo, d] = [+m[1]!, +m[2]!, +m[3]!];
    let offset = chart.birth.tzOffset;
    if (chart.birth.tz) {
      const r = resolveLocalTime(chart.birth.tz, y, mo, d, 12, 0);
      offset = r.kind === 'gap' ? r.offsetAfter : r.offsetHours;
    }
    at = Date.UTC(y, mo - 1, d, 12, 0, 0) - offset * 3600_000;
    date = when.date;
  }
  const jd = at / 86400000 + 2440587.5;
  const cusps12 = chart.houses.map((h) => h.longitude);
  const flags = swe.SEFLG_MOSEPH | swe.SEFLG_SPEED;
  const positions = TRANSIT_BODIES.map((body) => {
    const raw = swe.calc_ut(jd, bodyMeta(body).seId!, flags);
    return makePosition(body, { longitude: raw[0]!, latitude: raw[1]!, speed: raw[3]! }, cusps12);
  });
  return { julianDay: jd, at, now: isNow, date, positions };
}

/** Shortest signed difference b − a, in (−180°, 180°]. */
function signedDelta(a: number, b: number): number {
  let d = norm360(b - a);
  if (d > 180) d -= 360;
  return d;
}

function computeFixedStars(swe: SwissEph, jd: number): FixedStarPosition[] {
  // Name buffer: the swisseph-wasm wrapper allocates only `star.length + 1` bytes
  // for the input/output star-name buffer, and Swiss Ephemeris writes back the full
  // "Name,BayerDesignation" string. The 0.4 workaround — pad each name to 64 chars,
  // SwissEph strips the spaces before searching — is kept unchanged inside
  // fixstarUt(), which also gives the name a 512-byte buffer of its own.
  //
  // 0.5.0: fixstarUt() instead of the wrapper's fixstar_ut(). The wrapper returned a
  // view over memory it had already freed; the allocator's free-list pointers
  // overwrote the longitude, and the first star of every chart (Aldebaran) came back
  // at 0° Aries. "Copy out immediately" was too late — the free happens inside the
  // wrapper, before it returns. All 34 stars re-tested after the change.
  //
  // 0.5.0 (Amata, point 12): SEFLG_NONUT dropped. calc_ut returns the planets in the
  // true equinox of date (nutation included), so stars computed WITHOUT nutation sat
  // in a different frame — every star was off by the nutation in longitude (−17.2″
  // for June 1983). Same flags as the planets now, apart from the ephemeris source.
  const flags = swe.SEFLG_SWIEPH;
  const out: FixedStarPosition[] = [];

  for (const meta of FIXED_STARS) {
    let raw: { longitude: number; latitude: number } | null = null;
    try {
      raw = fixstarUt(swe, meta.name, jd, flags);
    } catch {
      continue;
    }
    if (!raw) continue;
    const latitude = raw.latitude;
    if (raw.longitude === 0 && latitude === 0) continue;

    const longitude = norm360(raw.longitude);
    out.push({
      name: meta.name,
      nameIt: meta.nameIt,
      category: meta.category,
      note: meta.note,
      longitude,
      latitude,
      sign: signFromLongitude(longitude),
      signDegree: signDegreeFromLongitude(longitude),
    });
  }
  return out;
}

// Per specifica di Amata (2026-07-21): per le Stelle Fisse teniamo SOLO le
// congiunzioni — nella tradizione astrologica gli altri aspetti alle stelle
// fisse non sono considerati significativi.
const STAR_ASPECT_ANGLES: ReadonlyArray<{ type: AspectType; angle: number }> = [
  { type: 'conjunction', angle: 0 },
];

function computeFixedStarAspects(
  stars: readonly FixedStarPosition[],
  positions: readonly Position[],
  ascLongitude: number,
  mcLongitude: number,
): FixedStarAspect[] {
  // Targets: every planet + 4 cardinal points (AC, MC, DC, IC).
  // Skip derived points (PoF, Vertex, South Node — South Node is opposition of NN by definition).
  const skip = new Set<BodyKey>(['part_of_fortune', 'vertex', 'south_node']);
  const targets: Array<{ body: BodyKey; longitude: number }> = [];
  for (const p of positions) {
    if (skip.has(p.body)) continue;
    if (p.body === 'asc' || p.body === 'mc') continue; // added below explicitly so DC/IC join them
    targets.push({ body: p.body, longitude: p.longitude });
  }
  targets.push({ body: 'asc', longitude: ascLongitude });
  targets.push({ body: 'mc',  longitude: mcLongitude });
  targets.push({ body: 'dc',  longitude: norm360(ascLongitude + 180) });
  targets.push({ body: 'ic',  longitude: norm360(mcLongitude + 180) });

  const out: FixedStarAspect[] = [];
  for (const star of stars) {
    for (const target of targets) {
      const separation = angularDistance(star.longitude, target.longitude);
      // Pick the tightest aspect for this star/target pair (rare for >1 to be within 1°)
      for (const aspect of STAR_ASPECT_ANGLES) {
        const orb = Math.abs(separation - aspect.angle);
        if (orb <= FIXED_STAR_ASPECT_ORB) {
          out.push({
            star: star.name,
            body: target.body,
            type: aspect.type,
            exactAngle: aspect.angle,
            actualAngle: separation,
            orb,
          });
          break; // one aspect per star/target pair
        }
      }
    }
  }

  out.sort((a, b) => a.orb - b.orb);
  return out;
}

function angularDistance(a: number, b: number): number {
  const d = Math.abs(norm360(a - b));
  return d > 180 ? 360 - d : d;
}

interface RawPosition {
  longitude: number;
  latitude: number;
  speed: number;
}

function makePosition(body: BodyKey, raw: RawPosition, cusps12: number[]): Position {
  const longitude = norm360(raw.longitude);
  return {
    body,
    longitude,
    latitude: raw.latitude,
    speed: raw.speed,
    retrograde: raw.speed < 0,
    sign: signFromLongitude(longitude),
    signDegree: signDegreeFromLongitude(longitude),
    house: assignHouse(longitude, cusps12),
  };
}

function angleAsPosition(body: BodyKey, longitude: number, house: number, speed = 0): Position {
  const lon = norm360(longitude);
  return {
    body,
    longitude: lon,
    latitude: 0,
    speed,
    retrograde: false, // an angle is never "retrograde"; speed only feeds the aspect arrows
    sign: signFromLongitude(lon),
    signDegree: signDegreeFromLongitude(lon),
    house,
  };
}

function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}
