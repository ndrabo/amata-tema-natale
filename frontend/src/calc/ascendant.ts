import { calculateChart, getEngine } from './engine';
import { resolveLocalTime } from './timezone';
import type { BirthData, BodyKey, Position, SignKey } from './types';
import { signDegreeFromLongitude, signFromLongitude } from '../data/signs';

/**
 * Ascendant mode (0.6.0): the Ascendant, the Moon and the Sun, and the planet(s) that
 * rule the Ascendant's sign with their sign and house.
 *
 * It is the full natal chart's own calculation (calculateChart, Placidus houses — the
 * full chart's default), so the two calculators can never disagree about a birth: same
 * engine, same flags, same time handling, same numbers to the last digit. The
 * Ascendant does not depend on the house system (proved for all six systems in the
 * test suite); only the rulers' HOUSES do, and they follow the full chart's default.
 */

/** Ruling planets: the modern ruler, and for the three signs that have one, the
 * classical ruler too (Amata's copy names both, modern first). */
export const RULERS: Readonly<Record<SignKey, { modern: BodyKey; classical?: BodyKey }>> = {
  aries: { modern: 'mars' },
  taurus: { modern: 'venus' },
  gemini: { modern: 'mercury' },
  cancer: { modern: 'moon' },
  leo: { modern: 'sun' },
  virgo: { modern: 'mercury' },
  libra: { modern: 'venus' },
  scorpio: { modern: 'pluto', classical: 'mars' },
  sagittarius: { modern: 'jupiter' },
  capricorn: { modern: 'saturn' },
  aquarius: { modern: 'uranus', classical: 'saturn' },
  pisces: { modern: 'neptune', classical: 'jupiter' },
};

/** Beyond this latitude part of the zodiac never rises (90° − the obliquity). */
export const POLAR_LATITUDE = 66.56;

export type AscendantBody = 'asc' | 'dsc' | 'sun' | 'moon';

export interface SignPoint {
  body: AscendantBody;
  /** ecliptic longitude 0–360 */
  longitude: number;
  sign: SignKey;
  /** 0–30 within the sign */
  signDegree: number;
}

export interface RulerPlacement {
  body: BodyKey;
  role: 'only' | 'modern' | 'classical';
  sign: SignKey;
  house: number;
}

export interface AscendantResult {
  birth: BirthData;
  julianDay: number;
  asc: SignPoint;
  /** the Descendant: the Ascendant + 180° (the seventh house cusp) */
  dsc: SignPoint;
  moon: SignPoint;
  sun: SignPoint;
  rulers: RulerPlacement[];
  /** MC, for the accuracy harness only (not shown) */
  mcLongitude: number;
  /** Placidus could not be computed (polar circles): the rulers' houses are Porphyry */
  housesFellBack: boolean;
  /** birthplace beyond the polar circles */
  polar: boolean;
  computedAt: number;
}

/** Julian day (UT) of a birth, exactly as calculateChart() derives it. */
export function julianDayUt(swe: { julday(y: number, m: number, d: number, h: number): number }, birth: BirthData): number {
  const localDecimalHour = birth.hour + birth.minute / 60;
  const utDecimalHour = localDecimalHour - birth.tzOffset;
  return swe.julday(birth.year, birth.month, birth.day, utDecimalHour);
}

export async function calculateAscendant(birth: BirthData): Promise<AscendantResult> {
  const chart = await calculateChart({ ...birth, houseSystem: 'placidus' });
  const get = (b: BodyKey): Position => {
    const p = chart.positions.find((x) => x.body === b);
    if (!p) throw new Error(`missing ${b}`);
    return p;
  };
  const point = (body: 'asc' | 'sun' | 'moon'): SignPoint => {
    const p = get(body);
    return { body, longitude: p.longitude, sign: p.sign, signDegree: p.signDegree };
  };
  const asc = point('asc');
  const dscLon = norm360(asc.longitude + 180);
  const dsc: SignPoint = { body: 'dsc', longitude: dscLon, sign: signFromLongitude(dscLon), signDegree: signDegreeFromLongitude(dscLon) };
  const r = RULERS[asc.sign];
  const rulerOf = (body: BodyKey, role: RulerPlacement['role']): RulerPlacement => {
    const p = get(body);
    return { body, role, sign: p.sign, house: p.house };
  };
  const rulers = r.classical
    ? [rulerOf(r.modern, 'modern'), rulerOf(r.classical, 'classical')]
    : [rulerOf(r.modern, 'only')];
  return {
    birth,
    julianDay: chart.julianDay,
    asc,
    dsc,
    moon: point('moon'),
    sun: point('sun'),
    rulers,
    mcLongitude: get('mc').longitude,
    housesFellBack: chart.housesFellBack,
    polar: Math.abs(birth.lat) >= POLAR_LATITUDE,
    computedAt: Date.now(),
  };
}

const SIGN_KEYS: SignKey[] = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio',
  'sagittarius', 'capricorn', 'aquarius', 'pisces'];

/**
 * Border notice (Amata's copy, Part B): the Ascendant within 1° of the start or the
 * end of its sign. The result prints whole degrees ("a 0°", "a 29°", as astrologers
 * count them: the degree begun), so the notice shows exactly when the printed degree
 * is 0° or 29°. Returns the neighbouring sign.
 */
export function edgeSign(p: SignPoint): { sign: SignKey; side: 'start' | 'end' } | null {
  const deg = wholeDegree(p.signDegree);
  const index = Math.floor(norm360(p.longitude) / 30) % 12;
  if (deg === 0) return { sign: SIGN_KEYS[(index + 11) % 12]!, side: 'start' };
  if (deg === 29) return { sign: SIGN_KEYS[(index + 1) % 12]!, side: 'end' };
  return null;
}

/** The degree begun, 0–29 ("14° 51′" → 14). */
export function wholeDegree(signDegree: number): number {
  return Math.min(29, Math.max(0, Math.floor(signDegree + 1e-9)));
}

/** Sun or Moon over a whole local day: one sign, or the two it passed between. */
export interface DayPoint {
  body: 'sun' | 'moon';
  /** in the order the body passed through them (1 or 2) */
  signs: SignKey[];
}

export interface NoTimeResult {
  birth: BirthData;
  moon: DayPoint;
  sun: DayPoint;
  computedAt: number;
}

/**
 * The birth time is unknown (Amata's copy, Part B): no Ascendant, no Descendant, no
 * ruler — only the Moon and the zodiac sign, each judged over the WHOLE local day, from
 * the first to the last minute that existed on that date in that time zone (a clock
 * change at midnight included). The Sun and the Moon always move forward, so a body
 * whose sign differs at the two ends crossed exactly one sign line that day; it is
 * then shown as "passed from X to Y" — never one of the two guessed.
 */
export async function calculateWithoutTime(birth: BirthData, tz: string): Promise<NoTimeResult> {
  const swe = await getEngine();
  const { year: y, month: mo, day: d } = birth;
  const start = resolveLocalTime(tz, y, mo, d, 0, 0);
  const end = resolveLocalTime(tz, y, mo, d, 23, 59);
  // earliest instant of the day: before a midnight jump the old offset; of a doubled
  // midnight, the first time. Latest: the later of a doubled 23:59, the new offset after a jump.
  const startOffset = start.kind === 'gap' ? start.offsetBefore : start.offsetHours;
  const endOffset = end.kind === 'gap' ? end.offsetAfter : end.kind === 'overlap' ? end.otherOffset : end.offsetHours;
  const jdStart = swe.julday(y, mo, d, 0 - startOffset);
  const jdEnd = swe.julday(y, mo, d, 23 + 59 / 60 - endOffset);
  const flags = swe.SEFLG_MOSEPH | swe.SEFLG_SPEED;
  const day = (body: 'sun' | 'moon', seId: number): DayPoint => {
    const a = signFromLongitude(norm360(swe.calc_ut(jdStart, seId, flags)[0]!));
    const b = signFromLongitude(norm360(swe.calc_ut(jdEnd, seId, flags)[0]!));
    return { body, signs: a === b ? [a] : [a, b] };
  };
  return { birth, moon: day('moon', swe.SE_MOON), sun: day('sun', swe.SE_SUN), computedAt: Date.now() };
}

function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}
