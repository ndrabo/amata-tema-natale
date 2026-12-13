import type { Position, BodyKey } from './types';
import { signFromLongitude, signDegreeFromLongitude } from '../data/signs';

const norm360 = (deg: number): number => ((deg % 360) + 360) % 360;

/**
 * Part of Fortune.
 * Day birth (Sun above horizon, houses 7-12): Asc + Moon - Sun
 * Night birth (Sun below horizon, houses 1-6): Asc + Sun - Moon
 */
export function computePartOfFortune(
  ascLongitude: number,
  sunLongitude: number,
  moonLongitude: number,
  isDayBirth: boolean,
  house: number,
): Position {
  const longitude = norm360(
    isDayBirth
      ? ascLongitude + moonLongitude - sunLongitude
      : ascLongitude + sunLongitude - moonLongitude,
  );
  return derivedPoint('part_of_fortune', longitude, house);
}

/** South Node is always exactly opposite the North Node. */
export function computeSouthNode(northNodeLongitude: number, house: number): Position {
  return derivedPoint('south_node', norm360(northNodeLongitude + 180), house);
}

/** Sun is "above horizon" in houses 7-12 (descendant through 12th cusp). */
export function isDayBirthFromSunHouse(sunHouse: number): boolean {
  return sunHouse >= 7 && sunHouse <= 12;
}

function derivedPoint(body: BodyKey, longitude: number, house: number): Position {
  const lon = norm360(longitude);
  return {
    body,
    longitude: lon,
    latitude: 0,
    speed: 0,
    retrograde: false,
    sign: signFromLongitude(lon),
    signDegree: signDegreeFromLongitude(lon),
    house,
  };
}

/**
 * Assign a planet to a house from its longitude and the 12 house cusps.
 * Cusps are in ecliptic longitude, ordered 1..12.
 */
export function assignHouse(longitude: number, cusps: readonly number[]): number {
  const lon = norm360(longitude);
  for (let i = 0; i < 12; i++) {
    const start = cusps[i]!;
    const end = cusps[(i + 1) % 12]!;
    if (isLongitudeBetween(lon, start, end)) {
      return i + 1;
    }
  }
  return 1;
}

function isLongitudeBetween(lon: number, start: number, end: number): boolean {
  const s = norm360(start);
  const e = norm360(end);
  const l = norm360(lon);
  if (s < e) return l >= s && l < e;
  // wraps around 0°
  return l >= s || l < e;
}
