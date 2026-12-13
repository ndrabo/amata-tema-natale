import type SwissEph from 'swisseph-wasm';
import { ASTEROIDS, type AsteroidMeta } from '../data/planets';

/**
 * 0.7.0 — the asteroids (Amata, point 4; twelve in 0.7.0, Icarus added in 0.7.2: thirteen).
 *
 * Ceres, Pallas, Juno and Vesta come from the bundled seas_18.se1 (1800-2399). The other
 * nine each need their own Swiss Ephemeris file: the "short" files of Alois Treindl's
 * all_ast folder (1500-2099; download approved by owner 2026-11-23, hashes in the 0.7.0
 * build report), shipped in the plugin under assets/ephe/<astN>/<file> — the same folder
 * layout Swiss Ephemeris looks for. They are DATA: fetched from the site itself the first
 * time a chart is drawn, written into the engine's in-memory file system under /sweph (its
 * ephemeris path), never executed. Swiss Ephemeris opens the short "...s.se1" file when the
 * long one is absent.
 *
 * Asteroids need SEFLG_SWIEPH (the Moshier series has no asteroids). A date outside a file,
 * a file that did not load, or an answer that did not come from the Swiss Ephemeris files
 * (the return flag without SEFLG_SWIEPH) fails SOFT: that one asteroid is "not available",
 * the chart is drawn as always.
 */

interface SweModule {
  _malloc(bytes: number): number;
  _free(ptr: number): void;
  ccall(name: string, ret: string | null, argTypes: string[], args: unknown[]): number;
  UTF8ToString(ptr: number): string;
  HEAPF64: Float64Array;
  FS: {
    mkdir(path: string): void;
    writeFile(path: string, data: Uint8Array): void;
    analyzePath(path: string): { exists: boolean };
  };
}

function moduleOf(swe: SwissEph): SweModule {
  return (swe as unknown as { SweModule: SweModule }).SweModule;
}

export const SEFLG_SWIEPH = 2;
export const SEFLG_SPEED = 256;
/** where Swiss Ephemeris looks (swisseph-wasm sets the path 'sweph', the cwd is '/') */
const EPHE_DIR = '/sweph';

/** Gets the bytes of one asteroid file (path relative to assets/ephe/), or null. */
export type AsteroidFileSource = (path: string) => Promise<Uint8Array | null>;

/** Browser default: the file next to the plugin's own assets, from the site itself. The base
 * is held in a variable so the bundler leaves the URL to run time (no asset import). */
const BUNDLE_URL: string = import.meta.url;
const browserSource: AsteroidFileSource = async (path) => {
  try {
    const res = await fetch(new URL('../ephe/' + path, BUNDLE_URL).href, { credentials: 'same-origin' });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
};

/** sha256 of each shipped file (0.7.0 build report; security review 0.7.0 review). An answer that is not
 * exactly the shipped file is refused, so its row says the data did not load: never a wrong
 * position (a damaged file that keeps its structure is otherwise read as if it were good), never
 * the wrong reason (an HTML page answered with 200 used to show "per questa data"). Update these
 * together with the files and with build-zip.py. */
const FILE_SHA256: Readonly<Record<string, string>> = {
  'ast0/se00005s.se1': 'c3b67a22f0c0e699cfb657aab8fb5e1022514c6b73c245b7ba96eae7aaa62fe5',
  'ast0/se00010s.se1': 'dbb29878a721b15b2a3a3f5448e1032ff4a7bbab238c72c51d146a79770847e4',
  'ast0/se00016s.se1': '1d77018aa7f3e8ebfe28a3e6a5231bffd7bff2d7447b958bb0a7cacdb3880551',
  'ast0/se00080s.se1': '836d95760b8f373c976ad9af796d0f9bd223b129a424b9155a3e694b98759b51',
  'ast0/se00433s.se1': 'd7612b955e560cebfd3f9fc908223e323a533bfd2d4d8345b2015ee95537e120',
  'ast0/se00763s.se1': 'ae2f09b21e200f54e2decd015a48c0142a0b9a0725be608181489711f3a03e09',
  'ast1/se01221s.se1': 'afa1b37a441b2f7720aff366e9dcf709af47ddc70d9cf237de19c764361ca85e',
  'ast136/s136199s.se1': '37b5320af5867002ceee1849325a8230ac42a4628e20dd034499aa4aa6e5ef7f',
  // 0.7.2: Icarus (1566), downloaded 2026-11-24 from the same all_ast folder
  'ast1/se01566s.se1': '5d9a7f9fe88c3f379be3d227e0cb26cd0a94fe83fcc12694fb30cd22c375226c',
};
const MAGIC = 'SWISSEPH';

/** true only for the shipped bytes of `file`. */
export async function isShippedFile(file: string, bytes: Uint8Array): Promise<boolean> {
  const want = FILE_SHA256[file];
  if (!want || bytes.length < 1000) return false;
  for (let i = 0; i < MAGIC.length; i++) if (bytes[i] !== MAGIC.charCodeAt(i)) return false;
  const subtle = (globalThis as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;
  // no WebCrypto (a page served over plain http): the header check above is the gate
  if (!subtle) return true;
  try {
    const got = new Uint8Array(await subtle.digest('SHA-256', new Uint8Array(bytes)));
    return Array.from(got, (b) => b.toString(16).padStart(2, '0')).join('') === want;
  } catch {
    return false;
  }
}

let source: AsteroidFileSource = browserSource;
const loaded = new Map<string, Promise<boolean>>();

/** Test hook (Node has no fetch to the plugin folder): read the files from disk instead. */
export function setAsteroidFileSource(fn: AsteroidFileSource): void {
  source = fn;
  loaded.clear();
}

/** Writes one file into the engine's file system, once; true when it is there. */
function ensureFile(swe: SwissEph, file: string): Promise<boolean> {
  const known = loaded.get(file);
  if (known) return known;
  const p = (async () => {
    const bytes = await source(file);
    // only the shipped file itself (header, size and sha256): an HTML page answered with 200,
    // a truncated or a damaged copy is refused here, and the row says it did not load
    if (!bytes || !(await isShippedFile(file, bytes))) return false;
    const M = moduleOf(swe);
    const dir = `${EPHE_DIR}/${file.split('/')[0]}`;
    try { if (!M.FS.analyzePath(dir).exists) M.FS.mkdir(dir); } catch { /* exists */ }
    try {
      M.FS.writeFile(`${EPHE_DIR}/${file}`, bytes);
      return true;
    } catch {
      return false;
    }
  })();
  loaded.set(file, p);
  return p;
}

/** Loads every asteroid file (in parallel); safe to call for every chart. */
export async function ensureAsteroidFiles(swe: SwissEph): Promise<Set<string>> {
  const files = ASTEROIDS.map((a) => a.file).filter((f): f is string => !!f);
  const ok = await Promise.all(files.map((f) => ensureFile(swe, f)));
  return new Set(files.filter((_, i) => ok[i]));
}

export interface RawAsteroid {
  meta: AsteroidMeta;
  /** null: not available */
  raw: { longitude: number; latitude: number; speed: number } | null;
  unavailable?: 'range' | 'file';
}

/** swe_calc_ut through the module, returning the flag and the error text the wrapper's
 * calc_ut() throws away. */
export function calcUtRaw(swe: SwissEph, jd: number, ipl: number, flags: number): { ret: number; xx: Float64Array; err: string } {
  const M = moduleOf(swe);
  const xxPtr = M._malloc(6 * 8);
  const errPtr = M._malloc(256);
  try {
    const ret = M.ccall('swe_calc_ut', 'number', ['number', 'number', 'number', 'number', 'number'], [jd, ipl, flags, xxPtr, errPtr]);
    const xx = M.HEAPF64.slice(xxPtr >> 3, (xxPtr >> 3) + 6);
    const err = ret < 0 ? M.UTF8ToString(errPtr) : '';
    return { ret, xx, err };
  } finally {
    M._free(errPtr);
    M._free(xxPtr);
  }
}

/** All thirteen, always, each available or not. */
export async function computeAsteroids(swe: SwissEph, jd: number): Promise<RawAsteroid[]> {
  const present = await ensureAsteroidFiles(swe);
  const flags = SEFLG_SWIEPH | SEFLG_SPEED;
  return ASTEROIDS.map((meta): RawAsteroid => {
    if (meta.file && !present.has(meta.file)) return { meta, raw: null, unavailable: 'file' };
    let r: { ret: number; xx: Float64Array; err: string };
    try {
      r = calcUtRaw(swe, jd, meta.seId!, flags);
    } catch {
      return { meta, raw: null, unavailable: 'file' };
    }
    // the file is in place (checked above), so an error here is the date: outside the
    // file's years, or (Ceres-Vesta) outside seas_18.se1, which then asks for seas_12.se1
    if (r.ret < 0) return { meta, raw: null, unavailable: 'range' };
    // the answer must come from the Swiss Ephemeris files themselves
    if ((r.ret & SEFLG_SWIEPH) === 0) return { meta, raw: null, unavailable: 'range' };
    const [longitude, latitude, , speed] = [r.xx[0]!, r.xx[1]!, r.xx[2]!, r.xx[3]!];
    if (![longitude, latitude, speed].every(Number.isFinite)) return { meta, raw: null, unavailable: 'range' };
    return { meta, raw: { longitude, latitude, speed } };
  });
}
