export type SignKey =
  | 'aries' | 'taurus' | 'gemini' | 'cancer'
  | 'leo' | 'virgo' | 'libra' | 'scorpio'
  | 'sagittarius' | 'capricorn' | 'aquarius' | 'pisces';

export type BodyKey =
  | 'sun' | 'moon' | 'mercury' | 'venus' | 'mars'
  | 'jupiter' | 'saturn' | 'uranus' | 'neptune' | 'pluto'
  | 'chiron' | 'mean_lilith'
  | 'north_node' | 'south_node'
  | 'part_of_fortune' | 'vertex'
  | 'asc' | 'mc' | 'dc' | 'ic'
  /* 0.7.0: the asteroids (Amata, point 4; twelve in 0.7.0, Icarus added in 0.7.2). They never enter chart.positions —
   * they live in chart.asteroids, so the distribution, the deep dive and the fixed-star
   * conjunctions are exactly what they were. */
  | AsteroidKey;

export type AsteroidKey =
  | 'ceres' | 'pallas' | 'juno' | 'vesta'
  | 'eros' | 'psyche' | 'amor' | 'sappho' | 'cupido'
  | 'hygiea' | 'astraea' | 'eris'
  /* 0.7.2 (Amata: "si ricordi icaro"; owner 2026-11-24): Icarus, asteroid 1566 */
  | 'icarus';

export type HouseSystem =
  | 'placidus' | 'koch' | 'equal' | 'whole_sign'
  | 'campanus' | 'regiomontanus';

export type AspectType =
  | 'conjunction' | 'opposition' | 'trine' | 'square' | 'sextile'
  | 'quincunx' | 'semisextile' | 'semisquare' | 'sesquiquadrate';

export interface BirthData {
  year: number;
  month: number;   // 1-12
  day: number;     // 1-31
  hour: number;    // 0-23 local time
  minute: number;  // 0-59
  lat: number;     // decimal degrees, north positive
  lng: number;     // decimal degrees, east positive
  tzOffset: number; // hours from UTC at the birth instant (DST-aware)
  houseSystem: HouseSystem;
  placeName?: string;
  /** 0.7.0: the IANA time zone of the birth place (the transits of a picked day are taken
   * at noon there). Absent on births from older saved entries: noon then uses tzOffset. */
  tz?: string;
  /** Italian notice shown with the chart when the local time was ambiguous (the
   * clocks went back at that hour, so it happened twice) and a documented choice
   * was made (0.5.1, QA F10) */
  timeNote?: string;
  /** 0.6.0 (#2485): the local time happened twice (clocks went back). Which of the
   * two moments `tzOffset` is — the first (summer time, the default) or the second —
   * and both offsets, so the visitor can switch with one click. */
  overlap?: ClockOverlap;
  /** 0.6.0, ascendant mode: the visitor ticked "non conosco l'ora" — hour/minute are
   * placeholders and nothing that depends on the time may be shown */
  timeUnknown?: boolean;
}

export interface ClockOverlap {
  /** UTC offset (hours) of the first occurrence — still on summer time */
  first: number;
  /** UTC offset (hours) of the second occurrence — after the clocks went back */
  second: number;
  chosen: 'first' | 'second';
  /** "02:30 del 26/09/1993" — for the notice */
  when: string;
  /** "a Roma" / "nel fuso Europe/Rome" — for the notice */
  where: string;
}

export interface Position {
  body: BodyKey;
  longitude: number;   // ecliptic longitude 0-360
  latitude: number;    // ecliptic latitude (0 for derived points)
  speed: number;       // longitude speed deg/day; negative = retrograde
  retrograde: boolean;
  sign: SignKey;
  signDegree: number;  // 0-30 within the sign
  house: number;       // 1-12
}

export interface HouseCusp {
  house: number;       // 1-12
  longitude: number;
  sign: SignKey;
  signDegree: number;
}

export interface Aspect {
  body1: BodyKey;
  body2: BodyKey;
  type: AspectType;
  exactAngle: number;
  actualAngle: number;
  orb: number;
  applying: boolean;
}

export interface FixedStarPosition {
  name: string;        // Swiss Ephemeris name (also used as id)
  nameIt: string;      // Italian display name
  category: 'royal' | 'behenian' | 'major' | 'other';
  note?: string;
  longitude: number;
  latitude: number;
  sign: SignKey;
  signDegree: number;
}

/** Aspect between a fixed star and a body/angle in the natal chart. */
export interface FixedStarAspect {
  star: string;        // FixedStarPosition.name
  body: BodyKey;
  type: AspectType;
  exactAngle: number;
  actualAngle: number;
  orb: number;
}

/** 0.7.0: one asteroid of the chart. `position` is null when Swiss Ephemeris cannot give it
 * (the date is outside its file, or the file did not load): the row then says so and
 * nothing else breaks. */
export interface AsteroidPosition {
  body: AsteroidKey;
  position: Position | null;
  /** why `position` is null: 'range' = outside the file's years, 'file' = not loaded */
  unavailable?: 'range' | 'file';
}

/** 0.7.0: the sky at another moment, laid over the natal chart (the ten planets). */
export interface TransitSet {
  /** UT Julian day of the moment */
  julianDay: number;
  /** the moment, ms since 1970 UTC */
  at: number;
  /** true: the visitor's current moment; false: a picked day at noon local */
  now: boolean;
  /** "YYYY-MM-DD" of the picked day (local date of the visitor for `now`) */
  date: string;
  /** the ten planets, houses counted in the NATAL houses */
  positions: Position[];
}

export interface Chart {
  birth: BirthData;
  julianDay: number;
  positions: Position[];
  houses: HouseCusp[];
  aspects: Aspect[];
  fixedStars: FixedStarPosition[];
  fixedStarAspects: FixedStarAspect[];
  isDayBirth: boolean;
  /** true when the chosen system (Placidus/Koch) cannot be computed at this
   * latitude and Swiss Ephemeris returned Porphyry cusps instead (0.5.1, F6) */
  housesFellBack: boolean;
  /** 0.7.0: the twelve asteroids, always all twelve (empty when not computed — the
   * ascendant calculator never asks for them) */
  asteroids: AsteroidPosition[];
  /** 0.7.0: aspects of the asteroids to the natal planets, points and angles (table only) */
  asteroidAspects: Aspect[];
  computedAt: number;
}
