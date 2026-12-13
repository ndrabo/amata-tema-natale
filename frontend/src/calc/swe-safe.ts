import type SwissEph from 'swisseph-wasm';

/**
 * Safe replacements for two swisseph-wasm 0.0.5 wrapper methods that return wrong
 * numbers. Both bugs are in the npm wrapper's JavaScript, not in Swiss Ephemeris,
 * so the fix is to call the C functions ourselves through the same module.
 *
 * 1. `fixstar_ut()` builds its result as a Float64Array VIEW over the output buffer
 *    and then frees that buffer before returning. The allocator writes its free-list
 *    pointers into the first bytes of a freed block — exactly where the longitude
 *    lives — so whenever the block lands in a free bin the longitude comes back as a
 *    denormal ~5e-309, i.e. 0°00′ Aries. Measured 2026-10-01: in the 0.4.1 engine
 *    the FIRST star of every chart (Aldebaran) came back at 0° Aries, and six calls
 *    interleaved with calc_ut() returned 5.47e-309 every time. Here the result is
 *    copied out (`slice`) BEFORE anything is freed.
 *    The wrapper also allocates only name.length + 1 bytes for a name Swiss
 *    Ephemeris writes back in full ("Name,Bayer"); the old engine padded names to
 *    64 characters to buy room. That padding is kept exactly as it was (Swiss
 *    Ephemeris strips the spaces before searching), and the buffer is now 512 bytes.
 *
 * 2. `houses()` declares the house-system argument as a C string, so the C side
 *    receives a POINTER where it expects the character code, does not recognise it,
 *    and silently falls back to Placidus: Koch, Equal, Whole Sign, Campanus and
 *    Regiomontanus all returned Placidus cusps. Placidus itself was unaffected
 *    (same numbers to the last digit, measured). Here the character code is passed
 *    as the integer swe_houses() expects.
 */

interface SweModule {
  _malloc(bytes: number): number;
  _free(ptr: number): void;
  ccall(name: string, ret: string | null, argTypes: string[], args: unknown[]): number;
  stringToUTF8(str: string, ptr: number, maxBytes: number): void;
  HEAPF64: Float64Array;
}

function moduleOf(swe: SwissEph): SweModule {
  return (swe as unknown as { SweModule: SweModule }).SweModule;
}

const STAR_NAME_PAD = 64;
const STAR_BUFFER_BYTES = 512;

/** Ecliptic longitude/latitude of a fixed star, or null when Swiss Ephemeris
 * cannot resolve the name. */
export function fixstarUt(
  swe: SwissEph,
  name: string,
  julianDayUt: number,
  flags: number,
): { longitude: number; latitude: number } | null {
  const M = moduleOf(swe);
  const starPtr = M._malloc(STAR_BUFFER_BYTES);
  const resultPtr = M._malloc(6 * 8);
  const errPtr = M._malloc(256);
  try {
    M.stringToUTF8(name.padEnd(STAR_NAME_PAD, ' '), starPtr, STAR_BUFFER_BYTES);
    const ret = M.ccall(
      'swe_fixstar_ut',
      'number',
      ['number', 'number', 'number', 'number', 'number'],
      [starPtr, julianDayUt, flags, resultPtr, errPtr],
    );
    // copy BEFORE free — the whole point of this function
    const xx = M.HEAPF64.slice(resultPtr >> 3, (resultPtr >> 3) + 6);
    if (ret < 0) return null;
    const longitude = xx[0]!;
    const latitude = xx[1]!;
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
    return { longitude, latitude };
  } finally {
    M._free(errPtr);
    M._free(resultPtr);
    M._free(starPtr);
  }
}

/** House cusps (1-indexed, [0] unused) and ascmc (ASC, MC, ARMC, Vertex, …).
 * `fellBack` is true when Swiss Ephemeris could not compute the requested system
 * and returned Porphyry cusps instead — swe_houses() answers ERR (−1) for Placidus
 * and Koch inside the polar circles (0.5.1, QA F6). */
export function housesUt(
  swe: SwissEph,
  julianDayUt: number,
  lat: number,
  lng: number,
  houseSystem: string,
): { cusps: Float64Array; ascmc: Float64Array; fellBack: boolean } {
  // swe_houses() writes 13 cusps for these systems but 37 for Gauquelin ('G'/'g'):
  // only letters this buffer is sized for may reach the C side.
  if (!/^[PKEWCR]$/.test(houseSystem)) throw new RangeError(`housesUt: unsupported house system "${houseSystem}"`);
  const M = moduleOf(swe);
  const cuspsPtr = M._malloc(13 * 8);
  const ascmcPtr = M._malloc(10 * 8);
  try {
    const ret = M.ccall(
      'swe_houses',
      'number',
      ['number', 'number', 'number', 'number', 'number', 'number'],
      [julianDayUt, lat, lng, houseSystem.charCodeAt(0), cuspsPtr, ascmcPtr],
    );
    return {
      cusps: M.HEAPF64.slice(cuspsPtr >> 3, (cuspsPtr >> 3) + 13),
      ascmc: M.HEAPF64.slice(ascmcPtr >> 3, (ascmcPtr >> 3) + 10),
      fellBack: ret < 0,
    };
  } finally {
    M._free(ascmcPtr);
    M._free(cuspsPtr);
  }
}
