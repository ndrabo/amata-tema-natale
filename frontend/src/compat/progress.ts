/**
 * 0.8.1 (QA F5): honest progress for the one big download, the Swiss Ephemeris data file.
 *
 * swisseph-wasm's loader (Emscripten) fetches `../wasm/swisseph.data` with fetch() and reads it as a stream;
 * it accepts no progress callback from us. So, only while that one file is being fetched, window.fetch is
 * wrapped: every other request passes through untouched, and the response for swisseph.data is the same
 * response (status, headers) with its body piped through a byte counter. The wrapper removes itself as
 * soon as that request has been seen (and only if nobody wrapped fetch after us).
 *
 * Nothing is sent anywhere and nothing is stored; this only counts bytes arriving from the site itself.
 */

/** swisseph.data as shipped (bytes, uncompressed): the fallback total when the server compresses or
 * does not send Content-Length. */
export const EPHEMERIS_BYTES = 12081426;

export interface EphemerisProgress { loaded: number; total: number; done: boolean }

const listeners = new Set<(p: EphemerisProgress) => void>();
let state: EphemerisProgress = { loaded: 0, total: EPHEMERIS_BYTES, done: false };
let installed = false;

export function ephemerisProgress(): EphemerisProgress {
  return state;
}

export function onEphemerisProgress(l: (p: EphemerisProgress) => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

function emit(next: EphemerisProgress): void {
  state = next;
  for (const l of listeners) l(state);
}

export function markEphemerisDone(): void {
  if (!state.done) emit({ loaded: state.total, total: state.total, done: true });
}

const IS_EPHEMERIS = /\/wasm\/swisseph\.data(?:[?#]|$)/;

/** Wrap fetch until the ephemeris request has been seen. Call just before the engine is first asked for. */
export function installEphemerisProgress(): void {
  if (installed || typeof window === 'undefined' || typeof window.fetch !== 'function'
    || typeof TransformStream === 'undefined') return;
  installed = true;
  const orig = window.fetch;
  const wrapped: typeof window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!IS_EPHEMERIS.test(url)) return orig.call(window, input, init);
    if (window.fetch === wrapped) window.fetch = orig; // seen: step aside for everything after this
    const res = await orig.call(window, input, init);
    if (!res.ok || !res.body) return res;
    const len = Number(res.headers.get('Content-Length') || 0);
    // Compressed answers declare the COMPRESSED length while the stream gives decoded bytes
    const total = !res.headers.get('Content-Encoding') && len > 0 ? len : EPHEMERIS_BYTES;
    let loaded = 0;
    emit({ loaded: 0, total, done: false });
    const counter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, ctrl) {
        loaded += chunk.byteLength;
        emit({ loaded: Math.min(loaded, total), total, done: false });
        ctrl.enqueue(chunk);
      },
    });
    return new Response(res.body.pipeThrough(counter), { status: res.status, statusText: res.statusText, headers: res.headers });
  };
  window.fetch = wrapped;
}

/** "4,2 MB su 12,1 MB" */
export function mbIt(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1).replace('.', ',')} MB`;
}
