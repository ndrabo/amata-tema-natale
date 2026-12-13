/**
 * 0.8.5 — "Stampa o salva in PDF": the printable reading of the full chart.
 * 0.8.7 — "Scarica il PDF" (owner, 2026-12-10): the panel's button now makes a real PDF file in the browser
 * (pdf/makePdf.ts, a separate file loaded on the first click) from the same print copy, and saves it. Nothing
 * leaves the device: the PDF is built here, the name goes only into the file and its name. When the PDF cannot
 * be made, the browser print below opens instead. Ctrl+P keeps printing the copy as before.
 * 0.8.8 — the name stays out of every third-party script's reach (task 3740, owner 2026-12-11 "Fix it in our plugin";
 * Meta's pixel with Automatic Advanced Matching had hashed it from the field on the "Scarica il PDF" click):
 *   1. the name box (label + input) lives in a CLOSED shadow root (nameBox below): no document query, form, event
 *      target, activeElement or composedPath outside it ever reaches the <input>, so no tag can read its value;
 *   2. the print copy in <body> carries NO name: it is written in on `beforeprint` and taken out on `afterprint`
 *      (applyName), and the PDF is made from a detached clone that has it (never in the document);
 *   3. the file is handed over by a detached <a download> (as FileSaver does), so its click and its name-bearing
 *      `download` attribute never pass through the document.
 *
 * Browser print only (owner, 2026-12-09): no server PDF, the birth data never leaves the device. The
 * requests this module makes are GET <passagesUrl> — Amata's passages for EVERY placement, the same answer
 * for every visitor — and all twelve engravings in one fixed order (assets/print/plates/), both only after the
 * visitor opens the print panel or prints (never on page view). No birth data, placement or name is sent.
 *
 * How the page prints: a print-only container (`.amata-tn-print`) is a direct child of <body>, hidden on
 * screen. While it exists, <html> carries `amata-tn-has-print`, and the print stylesheet (theme/print.css)
 * hides every other child of <body> — the theme header/footer, cookie bar, chat button, everything. The
 * container is (re)built when the result is drawn and whenever the wheel switches change, on `beforeprint`
 * (Ctrl+P / browser menu), and right before the panel's "Stampa" calls window.print().
 *
 * Engravings: all twelve are requested together, once, at the intent to print (wantPlates). A copy is built
 * with the real engravings only when all twelve have arrived; before that (Ctrl+P straight after the
 * chart, with no panel opened) the cover and back page carry the Sun sign's zodiac glyph, large and orange,
 * in the engraving's place, and the margin engravings beside the passages are left out: never an empty gap.
 * When the twelve arrive the copy is rebuilt with them, so the next print has them.
 *
 * The LOOK is design's approved design (internal notes,
 * print-design-spec.md): a full-bleed blue cover with the Sun sign's engraving, the wheel page, the data
 * pages, "Le spiegazioni di Amata" with the sign engravings in the margin, and the back page with the offer
 * and the QR. Markup here, every visual decision in theme/print.css (`--tnp-*` tokens, `tnp-*` classes).
 */
import type { BodyKey, Chart, HouseSystem, SignKey, TransitSet } from '../calc/types';
import { renderChartWheel } from './ChartWheel';
import { renderPositionsTable } from './PositionsTable';
import { renderAspectsTable } from './AspectsTable';
import { renderFixedStarAspectsTable } from './FixedStarAspectsTable';
import { renderTransitsTable } from './TransitsTable';
import { renderDistributionChart } from './DistributionChart';
import { resolvePlacement, type LinkRule } from '../data/links';
import { conjunctionContacts, formatOrb } from '../data/conjunctions';
import { bodyMeta } from '../data/planets';
import { signMeta, signFromLongitude } from '../data/signs';
import { textGlyph, SIGN_SLUG_IT } from '../data/format';
import { getEngine } from '../calc/engine';
import { utcOffsetHoursForLocalTime } from '../calc/timezone';
import { PRINT_QR_PATH, PRINT_QR_SIZE } from './print-qr';
import '../theme/print.css';

/* ------------------------------------------------------------------------- */
/* Words (Italian). Every visible string of the module is here.               */
/* Panel strings and the error line: copywriter, copy-it.md section 2.              */
/* ------------------------------------------------------------------------- */

export const PRINT_TEXT = {
  // 0.8.7: the reader downloads a PDF (copywriter, copy-it.md section 2b)
  button: 'Scarica il PDF',
  panelLabel: 'Scarica il PDF',
  nameLabel: 'Nome (facoltativo, solo per il tuo PDF)',
  includeLabel: 'Includi le spiegazioni di Amata',
  download: 'Scarica il PDF',
  close: 'Chiudi',
  preparing: 'Preparo il tuo PDF…',
  pdfFailed: 'Non è stato possibile creare il PDF: ti apro la stampa del browser, da lì puoi salvarlo.',
  failed: 'Non è stato possibile caricare le spiegazioni di Amata: creo il PDF senza.',
  inApp: "Dentro l'app di Instagram o Facebook il download può non partire: apri questa pagina in Safari o Chrome per salvare il PDF. Se si è aperto in una nuova scheda, salvalo da lì.",
  kicker: 'Tema natale',
  pageTitleNoName: 'Il tuo tema natale',
  sunIn: 'Sole in',
  computedOnCap: 'Calcolato il',
  computedOn: 'calcolato il',
  houses: 'case',
  dayChart: 'Tema diurno',
  nightChart: 'Tema notturno',
  timeUnknownBirth: 'ora sconosciuta',
  timeUnknown: "Ora di nascita sconosciuta: il tema è calcolato per mezzogiorno, quindi Ascendente, case e Luna sono approssimativi.",
  wheelCaption: (date: string): [string, string, string] => ['Anello esterno, ', 'in viola', `: i transiti del ${date}. Linea continua: aspetti di tensione. Tratteggiata: aspetti armonici.`],
  wheelCaptionNoTransits: 'Linea continua: aspetti di tensione. Tratteggiata: aspetti armonici.',
  sectionPositions: 'Posizioni',
  tablePlanets: 'Pianeti e punti',
  tableAsteroids: 'Asteroidi',
  colPlanet: 'Pianeta', colSign: 'Segno', colDegree: 'Grado', colHouse: 'Casa', colMotion: 'Moto',
  retroNote: ' = moto retrogrado.',
  sectionTransits: 'Transiti',
  transitsNote: (date: string): string => `Dove si trovano i pianeti il ${date}, e in quale casa del tuo tema cadono.`,
  houseWord: 'casa',
  sectionAspects: 'Aspetti',
  asteroidAspects: 'Aspetti degli asteroidi',
  applying: '↗ in avvicinamento',
  separating: '↘ in separazione',
  sectionStars: 'Congiunzioni con Stelle Fisse',
  colStar: 'Stella fissa', colPosition: 'Posizione', colAspect: 'Aspetto', colPoint: 'Pianeta o cardine', colOrb: 'Orbita',
  sectionReadings: 'Le spiegazioni di Amata',
  readingsIntro: 'Ogni posizione va letta dentro il tema completo.',
  readingsNoHouses: "Senza l'ora di nascita le case non sono certe: qui trovi solo i brani sui segni.",
  labelSign: 'Nel segno',
  labelHouse: 'Nella casa',
  // 0.8.9 (task 3786): the conjunction readings (new copy: copywriter to review)
  labelConjunction: 'Congiunzione',
  orbWord: 'orbita',
  readingsNoHousesConj: "Senza l'ora di nascita le case e i cardini non sono certi: qui trovi i brani sui segni e sulle congiunzioni con i pianeti, tranne la Luna.",
  // 0.8.9: the sub-heading before the conjunction readings (owner, 2026-12-12; COPY-0.8.9 row 8)
  sectionConjunctions: 'Asteroidi e stelle fisse',
  moonChanges: 'La Luna cambia segno in questo giorno: leggi quella che senti tua, o chiedi ad Amata.',
  sunChanges: 'Il Sole cambia segno in questo giorno: leggi quella che senti tua, o chiedi ad Amata.',
  sourcePrefix: 'dal suo articolo',
  plateAlt: 'Incisione della costellazione: ',
  site: 'amatagioviale.it',
} as const;

/** Unknown birth time (the full chart then computes at noon): no house passages, and no passage for the
 * points that move with the hour (owner, 2026-12-09). The Moon and the Sun: see computeDaySigns below. */
export const PRINT_HOUSE_PASSAGES_WHEN_TIME_UNKNOWN = false;
const TIME_DEPENDENT: ReadonlySet<BodyKey> = new Set<BodyKey>(['asc', 'mc', 'dc', 'ic', 'vertex', 'part_of_fortune']);

const ORDINALS = [
  'Prima', 'Seconda', 'Terza', 'Quarta', 'Quinta', 'Sesta',
  'Settima', 'Ottava', 'Nona', 'Decima', 'Undicesima', 'Dodicesima',
];

const HOUSE_SYSTEM_LABELS: Record<HouseSystem, string> = {
  placidus: 'Placidus', koch: 'Koch', equal: 'Equal', whole_sign: 'Whole Sign', campanus: 'Campanus', regiomontanus: 'Regiomontanus',
};

/** The wheel's drawn width on paper in CSS px (~160 mm at 96 dpi): its text sizes are laid out for it. */
const PRINT_WHEEL_PX = 605;
const FETCH_TIMEOUT_MS = 12000;
const IMAGE_TIMEOUT_MS = 8000;
/** the design caps the name at 40 characters (cover title, spec section 4) */
const NAME_MAX = 40;

/* ------------------------------------------------------------------------- */
/* The engravings (Urania's Mirror, public domain; design/assets/plates)      */
/* ------------------------------------------------------------------------- */

/** pixel size of each shipped WebP and the share cards' per-sign optical factor (cards.json object_area) */
const PLATES: Readonly<Record<SignKey, { w: number; h: number; k: number }>> = {
  aries: { w: 1200, h: 821, k: 1 }, taurus: { w: 1200, h: 930, k: 1 }, gemini: { w: 942, h: 1137, k: 1 },
  cancer: { w: 842, h: 1200, k: 1 }, leo: { w: 1200, h: 1073, k: 1 }, virgo: { w: 703, h: 1200, k: 1 },
  libra: { w: 1180, h: 935, k: 1 }, scorpio: { w: 788, h: 1200, k: 1 }, sagittarius: { w: 1169, h: 1076, k: 1 },
  capricorn: { w: 1200, h: 808, k: 1 }, aquarius: { w: 1101, h: 1083, k: 1 }, pisces: { w: 1200, h: 823, k: 1.35 },
};

/** Cover figure, mm: equal visual area for all twelve (13,200 mm² × optical factor), 70–118 mm high, ≤ 142 mm wide. */
export function coverBox(sign: SignKey): { w: number; h: number } {
  const p = PLATES[sign];
  let h = Math.sqrt((13200 * p.k * p.h) / p.w);
  h = Math.max(70, Math.min(118, h));
  let w = (h * p.w) / p.h;
  if (w > 142) { w = 142; h = (w * p.h) / p.w; }
  return { w, h };
}

/** Margin figure width, mm: about 560 mm² of visual area, ≤ 30 mm wide, ≤ 34 mm high. */
export function vignetteWidth(sign: SignKey): number {
  const p = PLATES[sign];
  const h = Math.min(34, Math.sqrt((560 * p.k * p.h) / p.w));
  return Math.min((h * p.w) / p.h, 30);
}

/** The bundle's own address; the plates sit at ../print/plates/ beside dist/. Held in a variable so the
 * bundler leaves the URL to run time (no asset import), as calc/asteroids.ts does. */
const BUNDLE_URL: string = import.meta.url;
export function plateUrl(sign: SignKey): string {
  const slug = SIGN_SLUG_IT[sign] ?? 'ariete';
  try {
    const base = new URL(BUNDLE_URL);
    const u = new URL(`../print/plates/${slug}.webp`, base);
    u.search = base.search; // the bundle's ?ver= also refreshes the pictures after an update
    return u.href;
  } catch {
    return `../print/plates/${slug}.webp`;
  }
}

/** Set once the visitor shows the intent to print: from then on every engraving gets its src at once. */
let platesWanted = false;
/** One live Image per engraving url, kept for the page's life: the copies rebuilt on every switch, keystroke
 * or print reuse it from the document's image cache instead of asking the server again. */
const plateCache = new Map<string, HTMLImageElement>();
function preloadPlate(url: string): void {
  if (plateCache.has(url)) return;
  const i = new Image();
  i.decoding = 'async';
  i.src = url;
  plateCache.set(url, i);
}

/** The intent to print is shown: ALL twelve engravings are requested, always in this one order, before any
 * copy asks for its own. Asking only for the chart's signs (Sun first, then each planet's new sign) would
 * write the visitor's Sun sign and planet signs into the server's access log beside their IP address. */
let platesArrived: Promise<void> | null = null;
function wantPlates(): Promise<void> {
  if (platesArrived) return platesArrived;
  platesWanted = true;
  const imgs: HTMLImageElement[] = [];
  for (const s of Object.keys(PLATES) as SignKey[]) {
    const url = plateUrl(s);
    preloadPlate(url);
    imgs.push(plateCache.get(url)!);
  }
  const one = (i: HTMLImageElement): Promise<unknown> =>
    typeof i.decode === 'function' ? i.decode().catch(() => undefined)
      : new Promise((r) => { if (i.complete) r(undefined); else { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); } });
  platesArrived = Promise.race([
    Promise.all(imgs.map(one)).then(() => undefined),
    new Promise<void>((r) => setTimeout(r, IMAGE_TIMEOUT_MS)),
  ]).then(() => {
    // the copy built in the meantime carries the glyph stand-ins: rebuild it with the engravings
    if (active && platesLoaded()) active.install();
  });
  return platesArrived;
}

/** All twelve engravings are here and usable: only then does a copy carry engravings. */
function platesLoaded(): boolean {
  if (!platesWanted) return false;
  for (const s of Object.keys(PLATES) as SignKey[]) {
    const i = plateCache.get(plateUrl(s));
    if (!i || !i.complete || !i.naturalWidth) return false;
  }
  return true;
}

/* ------------------------------------------------------------------------- */
/* What the chart app hands over                                              */
/* ------------------------------------------------------------------------- */

export interface PrintSource {
  chart: Chart;
  rules: readonly LinkRule[];
  /** the wheel as the visitor has it now (the on-screen switches) */
  wheel: () => { transits: TransitSet | null; asteroids: boolean };
  /** the result's own birth line (ChartApp.formatBirth) */
  birthLine: string;
  /** "Transiti di oggi, …" (ChartApp.transitNote) */
  transitNote: (t: TransitSet) => string;
  /** the visitor ticked "Non conosco l'ora esatta" (noon stand-in) */
  timeUnknown: boolean;
  /** notices the result shows (doubled hour, house system fallback) */
  notices: string[];
}

export interface PrintHandle {
  topBar: HTMLElement;
  bottomBar: HTMLElement;
  refresh(): void;
}

/* ------------------------------------------------------------------------- */
/* The Moon and the Sun on a day with no birth time                           */
/* ------------------------------------------------------------------------- */

/** A body's sign at the start and at the end of the LOCAL birth day at the birth place. */
export interface DaySpan { start: SignKey; end: SignKey }
/** Unknown birth time: the Moon's and the Sun's day spans (null where not computed). */
export interface BirthDaySigns { moon: DaySpan | null; sun: DaySpan | null }

/** The span only when the body changes sign during the day (what the printout splits on). */
export function changes(span: DaySpan | null | undefined): DaySpan | null {
  return span && span.start !== span.end ? span : null;
}

/**
 * Unknown birth time: the chart is at noon, but the Moon moves about 13° a day and the Sun about 1°, so on
 * some days either changes sign (owner 2026-12-09 for the Moon; the reviewer, same evening, the same rule for the
 * Sun). Computed with the same engine and flags as the chart (Moshier, swisseph-wasm calc_ut: the call
 * swe-safe.ts leaves as it is, it was never affected). The day runs from 00:00 to 24:00 local time (the
 * birth place's IANA zone when known, else the chart's own offset); 24:00 is taken one minute short, so a
 * change exactly at midnight belongs to the next day. Both move less than 30° a day: at most one change.
 */
export async function computeDaySigns(chart: Chart): Promise<BirthDaySigns | null> {
  try {
    const swe = await getEngine();
    const b = chart.birth;
    const offsetAt = (y: number, m: number, d: number): number => {
      if (b.tz) {
        try { return utcOffsetHoursForLocalTime(b.tz, y, m, d, 0, 0); } catch { /* fall through */ }
      }
      return b.tzOffset;
    };
    const instant = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) - offsetAt(y, m, d) * 3600_000;
    const next = new Date(Date.UTC(b.year, b.month - 1, b.day + 1));
    const t0 = instant(b.year, b.month, b.day);
    const t1 = instant(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()) - 60_000;
    const flags = swe.SEFLG_MOSEPH;
    const lon = (body: number, ms: number): number => {
      const t = new Date(ms);
      const jd = swe.julday(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(),
        t.getUTCHours() + t.getUTCMinutes() / 60 + t.getUTCSeconds() / 3600);
      return swe.calc_ut(jd, body, flags)[0]!;
    };
    const span = (body: number): DaySpan | null => {
      const a = lon(body, t0);
      const z = lon(body, t1);
      return Number.isFinite(a) && Number.isFinite(z) ? { start: signFromLongitude(a), end: signFromLongitude(z) } : null;
    };
    return { moon: span(swe.SE_MOON), sun: span(swe.SE_SUN) };
  } catch (e) {
    console.warn('[amata-tn] print: Moon/Sun day not computed:', e);
    return null;
  }
}

/* ------------------------------------------------------------------------- */
/* Passages: one GET for the whole map, kept for the page's life              */
/* ------------------------------------------------------------------------- */

export interface Passage { title: string; html: string; source: { title: string; url: string } }
type PassageMap = Map<string, Passage>;

interface PrintGlobals {
  passagesUrl?: unknown;
  /** 0.8.7: a short hash that changes when Amata edits a passage (the host keeps JSON for a year, so the
   * url must change with the content). Never reader data: the same value for every visitor. */
  passagesVersion?: unknown;
  offer?: unknown;
}

function globals(): PrintGlobals {
  const g = (globalThis as Record<string, unknown>).AmataTemaNatalePrint;
  return g && typeof g === 'object' ? (g as PrintGlobals) : {};
}

/** The route's address: the localised one when it is on this site, else the default path on this site. */
export function passagesUrl(): string {
  const fallback = `${location.origin}/wp-json/amata-tn/v1/passaggi`;
  const raw = globals().passagesUrl;
  let url = fallback;
  if (typeof raw === 'string' && raw) {
    try {
      const u = new URL(raw, location.href);
      if (u.origin === location.origin && /^https?:$/.test(u.protocol)) url = u.href;
    } catch { /* the fallback */ }
  }
  // the passages version as ?v= (also right after ?rest_route=): the route ignores it, the cache keys on it
  const v = globals().passagesVersion;
  if (typeof v === 'string' && /^[a-f0-9]{1,40}$/.test(v)) {
    const u = new URL(url);
    u.searchParams.set('v', v);
    url = u.href;
  }
  return url;
}

let loaded: PassageMap | null = null;
let loading: Promise<PassageMap | null> | null = null;

/** The passages map; null when the request failed (a later print tries again). Never sends cookies. */
export function loadPassages(): Promise<PassageMap | null> {
  if (loaded) return Promise.resolve(loaded);
  if (loading) return loading;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS) : 0;
  loading = fetch(passagesUrl(), {
    method: 'GET',
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    signal: ctl ? ctl.signal : undefined,
  })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((body: unknown) => {
      const map = parsePassages(body);
      if (!map) throw new Error('unexpected answer');
      loaded = map;
      return map;
    })
    .catch((e) => {
      console.warn('[amata-tn] print passages unavailable:', e);
      return null;
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
      loading = null;
    });
  return loading;
}

/** Only well-formed entries are kept; anything else in the answer is ignored. */
export function parsePassages(body: unknown): PassageMap | null {
  if (!body || typeof body !== 'object') return null;
  const o = body as { version?: unknown; passages?: unknown };
  if (o.version !== 1 || !o.passages || typeof o.passages !== 'object' || Array.isArray(o.passages)) return null;
  const out: PassageMap = new Map();
  for (const [k, v] of Object.entries(o.passages as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const p = v as Record<string, unknown>;
    const src = p.source as Record<string, unknown> | undefined;
    if (typeof p.title !== 'string' || typeof p.html !== 'string' || !src || typeof src.title !== 'string' || typeof src.url !== 'string') continue;
    out.set(k, { title: p.title, html: p.html, source: { title: src.title, url: src.url } });
  }
  return out;
}

/** For tests: forget the loaded map. */
export function resetPassagesForTests(): void { loaded = null; loading = null; }

/**
 * A passage's HTML as DOM, rebuilt from an allow-list (the server already cut it with wp_kses; this is
 * the second belt). Parsed in an inert document (scripts never run there); only p, br, strong, b, em,
 * i, ul, ol, li survive as elements; a link becomes its text (paper has no links); everything else
 * keeps only its text.
 */
export function safeFragment(html: string): DocumentFragment {
  const out = document.createDocumentFragment();
  let doc: Document;
  try { doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'); } catch { return out; }
  const KEEP = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'UL', 'OL', 'LI']);
  const copy = (from: Node, to: Node): void => {
    from.childNodes.forEach((n) => {
      if (n.nodeType === 3) { to.appendChild(document.createTextNode(n.textContent ?? '')); return; }
      if (n.nodeType !== 1) return;
      const tag = (n as Element).tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE' || tag === 'NOSCRIPT') return;
      if (KEEP.has(tag)) {
        const e = document.createElement(tag.toLowerCase());
        copy(n, e);
        to.appendChild(e);
      } else if (tag === 'A') {
        const span = document.createElement('span');
        span.className = 'tnp-passage__link';
        copy(n, span);
        to.appendChild(span);
      } else {
        copy(n, to);
      }
    });
  };
  copy(doc.body, out);
  return out;
}

/* ------------------------------------------------------------------------- */
/* The offer on the back page (copy from PHP: Passages::offer())              */
/* ------------------------------------------------------------------------- */

interface Offer {
  kicker: string;
  heading: string; intro: string;
  consultTitle: string; consultText: string; consultAction: string;
  coursesTitle: string; coursesText: string; coursesAction: string;
  qrCaption: string;
}

export function readOffer(): Offer | null {
  const raw = globals().offer;
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const s = (k: string): string => (typeof o[k] === 'string' ? (o[k] as string).trim() : '');
  const offer: Offer = {
    kicker: s('kicker'),
    heading: s('heading'), intro: s('intro'),
    consultTitle: s('consultTitle'), consultText: s('consultText'), consultAction: s('consultAction'),
    coursesTitle: s('coursesTitle'), coursesText: s('coursesText'), coursesAction: s('coursesAction'),
    qrCaption: s('qrCaption'),
  };
  return offer.heading ? offer : null;
}

/* ------------------------------------------------------------------------- */
/* Small DOM helpers                                                          */
/* ------------------------------------------------------------------------- */

const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function svgEl(tag: string, attrs: Record<string, string>): SVGElement {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

/** The solid ground of the cover and of the back band: an SVG rect, so it prints even when the browser
 * drops background colours (spec 10.4, rule 2). */
function ground(): SVGElement {
  const svg = svgEl('svg', { class: 'tnp-ground', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' });
  svg.appendChild(svgEl('rect', { width: '100%', height: '100%', fill: '#1B1A77' }));
  return svg;
}

/** The short orange rule (a border, never a background). */
function rule(extra = ''): HTMLElement { return el('span', `tnp-rule${extra ? ' ' + extra : ''}`); }

function glyph(g: string, extra = ''): HTMLElement { return el('span', `tnp-glyph${extra ? ' ' + extra : ''}`, g); }

/** An engraving: built only when all twelve have arrived (platesLoaded), so its src is served from memory. */
function plate(sign: SignKey, style: string, alt: string): HTMLImageElement {
  const p = PLATES[sign];
  const img = el('img', 'tnp-fig');
  img.width = p.w;
  img.height = p.h;
  img.alt = alt;
  img.decoding = 'async';
  img.setAttribute('style', style);
  const url = plateUrl(sign);
  img.setAttribute('data-tnp-src', url);
  img.src = url;
  return img;
}

/** The engraving's stand-in while the engravings are not here: the sign's glyph, large, in the accent. */
function plateGlyph(sign: SignKey, extra: string): HTMLElement {
  const g = el('span', `tnp-fallback-glyph ${extra}`, textGlyph(signMeta(sign).symbol));
  g.setAttribute('aria-hidden', 'true');
  return g;
}

/** "amatagioviale.it/venere-nei-segni/" from a full url (no scheme, no www, no #anchor). */
export function shortUrl(url: string): string {
  return url.replace(/#.*$/, '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
}

export function italianDate(d: Date): string {
  try {
    return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  } catch {
    return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
  }
}

/** dd/mm/yyyy of a transit set */
function transitDate(t: TransitSet): string {
  const [y, m, d] = t.date.split('-');
  return `${d}/${m}/${y}`;
}

/** The birth line of the printout: the result's own line with " · " for the dash; with no birth time the
 * noon stand-in is never printed as if it were the hour. */
export function printBirthLine(src: Pick<PrintSource, 'birthLine' | 'timeUnknown'>): string {
  let s = src.birthLine.replace(' — ', ' · ');
  if (src.timeUnknown) s = s.replace(/, \d{1,2}:\d{2} \(UTC[^)]*\)/, `, ${PRINT_TEXT.timeUnknownBirth}`);
  return s;
}

/** the cover title size class: ≤ 13 characters 56 pt, 14–22 at 44 pt, 23 and more at 33 pt */
export function nameFit(title: string, hasName: boolean): string {
  if (!hasName) return 'm';
  const n = Array.from(title).length;
  return n <= 13 ? '' : n <= 22 ? 'm' : 's';
}

function cellText(e: Element | null | undefined): string {
  return (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** glyph + name of a planet/sign cell as the plugin renders it (the R span is not part of the name) */
function cellParts(td: Element | undefined): { glyph: string; name: string; retro: boolean } {
  if (!td) return { glyph: '', name: '', retro: false };
  const g = td.querySelector('.amata-tn-table__glyph, .amata-tn-aspects__glyph');
  const leaves = Array.from(td.querySelectorAll('span')).filter((s) => !s.querySelector('span') && s !== g
    && !s.classList.contains('amata-tn-table__retro') && !s.classList.contains('amata-tn-aspects__direction'));
  const name = leaves.length ? cellText(leaves[leaves.length - 1]) : cellText(td);
  return { glyph: g ? (g.textContent ?? '') : '', name, retro: !!td.querySelector('.amata-tn-table__retro') };
}

/* ------------------------------------------------------------------------- */
/* The print document                                                         */
/* ------------------------------------------------------------------------- */

export interface PrintOptions {
  name: string;
  includePassages: boolean;
  passages: PassageMap | null;
  passagesFailed: boolean;
  /** unknown time: the Moon's and the Sun's sign at both ends of the birth day (null until computed) */
  daySigns?: BirthDaySigns | null;
  /** the twelve engravings have arrived (default: as they are now); false = glyph stand-ins, no margin plates */
  plates?: boolean;
  now?: Date;
}

/** Build the whole print document for a chart. Pure DOM; no request (engravings get a src only once wanted). */
export function buildPrintDocument(src: PrintSource, opts: PrintOptions): HTMLElement {
  const { chart } = src;
  const root = el('div', 'amata-tn amata-tn-print tnp');
  root.setAttribute('aria-hidden', 'true');
  root.setAttribute('data-generated', 'amata-tema-natale');
  const name = opts.name.trim().slice(0, NAME_MAX);
  const now = opts.now ?? new Date();
  const sun = chart.positions.find((p) => p.body === 'sun')?.sign ?? 'aries';
  const view = src.wheel();
  const sunSplit = src.timeUnknown ? changes(opts.daySigns?.sun) : null;
  const plates = opts.plates ?? platesLoaded();
  if (!plates) root.classList.add('tnp--no-plates');

  root.appendChild(buildCover(src, name, sun, now, sunSplit, plates));
  root.appendChild(buildWheelPage(src, name, view, now));
  for (const s of buildDataSections(src, view)) root.appendChild(s);

  if (opts.includePassages && opts.passages && opts.passages.size) {
    const readings = buildReadings(src, opts.passages, opts.daySigns ?? null, plates);
    if (readings) root.appendChild(readings);
  }

  const offer = readOffer();
  if (offer) root.appendChild(buildBackPage(offer, sun, plates));
  return root;
}

/* --- 1. cover: the share card at A4 --- */
/** unknown time on the Sun's sign-change day: "Sole in Pesci o in Ariete" (the engraving stays the noon sign) */
function coverSunLine(sun: SignKey, sunSplit: DaySpan | null): string {
  return sunSplit
    ? `${PRINT_TEXT.sunIn} ${signMeta(sunSplit.start).nameIt} o in ${signMeta(sunSplit.end).nameIt}`
    : `${PRINT_TEXT.sunIn} ${signMeta(sun).nameIt}`;
}

function buildCover(src: PrintSource, name: string, sun: SignKey, now: Date, sunSplit: DaySpan | null, plates: boolean): HTMLElement {
  const sm = signMeta(sun);
  const cover = el('section', 'tnp-cover');
  cover.appendChild(ground());
  cover.appendChild(el('p', 'tnp-cover__kicker tnp-kicker', PRINT_TEXT.kicker));
  const sunLine = coverSunLine(sun, sunSplit);
  const title = name || sunLine;
  const h = el('h1', 'tnp-cover__name', title);
  // the twelve "Sole in X" titles all sit at 44 pt; the longer "o in" titles take the name rule (33 pt from 23)
  h.setAttribute('data-fit', nameFit(title, !!name || !!sunSplit));
  cover.appendChild(h);
  const box = coverBox(sun);
  const fig = el('div', 'tnp-cover__figure');
  fig.appendChild(plates
    ? plate(sun, `width:${box.w.toFixed(1)}mm;height:${box.h.toFixed(1)}mm`, PRINT_TEXT.plateAlt + sm.nameIt)
    : plateGlyph(sun, 'tnp-cover__glyph'));
  cover.appendChild(fig);
  if (name) cover.appendChild(el('p', 'tnp-cover__sun tnp-kicker', sunLine));
  const data = el('p', 'tnp-cover__data', printBirthLine(src));
  data.appendChild(el('small', undefined, `${PRINT_TEXT.computedOnCap} ${italianDate(now)}`));
  cover.appendChild(data);
  cover.appendChild(rule('tnp-cover__rule'));
  cover.appendChild(el('p', 'tnp-cover__brand tnp-brand', PRINT_TEXT.site));
  return cover;
}

/**
 * 0.8.8: write the reader's name into a built print copy, or take it out (name ''). The copy then carries exactly
 * what buildPrintDocument() makes for that name: the cover title and its size class, the cover's "Sole in X" line
 * (only with a name), the wheel page's title. The copy in <body> is built WITHOUT the name; this puts it in for a
 * browser print (beforeprint) and into the PDF's detached clone, so no script reading the page finds it there.
 */
export function applyName(root: HTMLElement, rawName: string, sunLine: string, sunSplit: boolean): void {
  const name = rawName.trim().slice(0, NAME_MAX);
  const cover = root.querySelector<HTMLElement>('.tnp-cover');
  const h = root.querySelector<HTMLElement>('.tnp-cover__name');
  if (cover && h) {
    const title = name || sunLine;
    h.textContent = title;
    h.setAttribute('data-fit', nameFit(title, !!name || sunSplit));
    let kick = cover.querySelector<HTMLElement>('.tnp-cover__sun');
    if (name) {
      if (!kick) {
        kick = el('p', 'tnp-cover__sun tnp-kicker');
        cover.insertBefore(kick, cover.querySelector('.tnp-cover__data'));
      }
      kick.textContent = sunLine;
    } else if (kick) kick.remove();
  }
  const head = root.querySelector<HTMLElement>('.tnp-head__name');
  if (head) {
    head.textContent = name || PRINT_TEXT.pageTitleNoName;
    head.classList.toggle('tnp-head__name--none', !name);
  }
}

/* --- 2. the wheel page --- */
function buildWheelPage(src: PrintSource, name: string, view: { transits: TransitSet | null; asteroids: boolean }, now: Date): HTMLElement {
  const { chart } = src;
  const page = el('section', 'tnp-first');
  const head = el('header', 'tnp-head');
  head.appendChild(el('span', 'tnp-head__kicker tnp-kicker', PRINT_TEXT.kicker));
  head.appendChild(el('h1', `tnp-head__name${name ? '' : ' tnp-head__name--none'}`, name || PRINT_TEXT.pageTitleNoName));
  head.appendChild(el('p', 'tnp-head__birth', printBirthLine(src)));
  const meta: string[] = [];
  if (!src.timeUnknown) meta.push(chart.isDayBirth ? PRINT_TEXT.dayChart : PRINT_TEXT.nightChart);
  meta.push(`${PRINT_TEXT.houses} ${HOUSE_SYSTEM_LABELS[chart.birth.houseSystem] ?? chart.birth.houseSystem}`);
  meta.push(`${PRINT_TEXT.computedOn} ${italianDate(now)}`);
  head.appendChild(el('p', 'tnp-head__meta', meta.join(' · ')));
  if (src.timeUnknown) head.appendChild(el('p', 'tnp-head__notice tnp-head__notice--time', PRINT_TEXT.timeUnknown));
  for (const n of src.notices) head.appendChild(el('p', 'tnp-head__notice', n));
  head.appendChild(rule());
  page.appendChild(head);

  const fig = el('figure', 'tnp-wheel');
  const svg = renderChartWheel(chart, PRINT_WHEEL_PX, { transits: view.transits, asteroids: view.asteroids });
  svg.classList.add('tnp-wheel__svg');
  fig.appendChild(svg);
  const cap = el('figcaption', 'tnp-wheel__caption');
  if (view.transits) {
    const [a, b, c] = PRINT_TEXT.wheelCaption(transitDate(view.transits));
    cap.appendChild(document.createTextNode(a));
    cap.appendChild(el('b', 'tnp-wheel__transit-word', b));
    cap.appendChild(document.createTextNode(c));
  } else {
    cap.textContent = PRINT_TEXT.wheelCaptionNoTransits;
  }
  fig.appendChild(cap);
  page.appendChild(fig);

  // element and quality distribution: the plugin's own counts, drawn as one-ink SVG bars
  const rendered = renderDistributionChart(chart);
  const dist = el('div', 'tnp-dist');
  rendered.querySelectorAll('.amata-tn-dist__panel').forEach((p) => {
    const panel = el('div', 'tnp-dist__panel');
    panel.appendChild(el('h3', 'tnp-dist__heading', cellText(p.querySelector('.amata-tn-dist__heading'))));
    p.querySelectorAll('.amata-tn-dist__row').forEach((r) => {
      const row = el('div', 'tnp-dist__row');
      row.appendChild(el('span', 'tnp-dist__label', cellText(r.querySelector('.amata-tn-dist__label'))));
      const track = el('div', 'tnp-dist__track');
      const fill = r.querySelector<HTMLElement>('.amata-tn-dist__fill');
      const pct = Math.max(0, Math.min(100, parseFloat(fill?.style.width ?? '0') || 0));
      const bar = svgEl('svg', { width: `${pct}%`, height: '100%', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' });
      bar.appendChild(svgEl('rect', { width: '100%', height: '100%', fill: '#1B1A77' }));
      track.appendChild(bar);
      row.appendChild(track);
      row.appendChild(el('b', 'tnp-dist__value', cellText(r.querySelector('.amata-tn-dist__value'))));
      row.appendChild(el('span', 'tnp-dist__percent', cellText(r.querySelector('.amata-tn-dist__percent'))));
      panel.appendChild(row);
    });
    dist.appendChild(panel);
  });
  page.appendChild(dist);
  const note = rendered.querySelector('.amata-tn-dist__note');
  if (note) page.appendChild(el('p', 'tnp-note', cellText(note)));
  return page;
}

function sectionHead(kind: string, title: string, note?: string): HTMLElement {
  const s = el('section', `tnp-section tnp-section--${kind}`);
  const h = el('header', 'tnp-h2');
  h.appendChild(rule());
  h.appendChild(el('h2', 'tnp-section__title', title));
  if (note) h.appendChild(el('p', 'tnp-section__note', note));
  s.appendChild(h);
  return s;
}

/* --- 3. data pages --- */
function buildDataSections(src: PrintSource, view: { transits: TransitSet | null; asteroids: boolean }): HTMLElement[] {
  const { chart } = src;
  const out: HTMLElement[] = [];

  /* Posizioni: the plugin's table (without the link column), set as one or two tables */
  const pos = sectionHead('positions', PRINT_TEXT.sectionPositions);
  const rendered = renderPositionsTable(chart, []);
  const tables = el('div', 'tnp-tables');
  const bodies = Array.from(rendered.querySelectorAll('tbody'));
  const main = bodies.find((b) => !b.classList.contains('amata-tn-table__asteroids'));
  const ast = bodies.find((b) => b.classList.contains('amata-tn-table__asteroids'));
  if (main) tables.appendChild(positionsTable(PRINT_TEXT.tablePlanets, Array.from(main.querySelectorAll('tr'))));
  if (view.asteroids && ast) {
    tables.appendChild(positionsTable(PRINT_TEXT.tableAsteroids, Array.from(ast.querySelectorAll('tr')).filter((r) => !r.classList.contains('amata-tn-table__group'))));
  }
  pos.appendChild(tables);
  const rn = el('p', 'tnp-note');
  rn.appendChild(el('span', 'tnp-retro', 'R'));
  rn.appendChild(document.createTextNode(PRINT_TEXT.retroNote));
  pos.appendChild(rn);
  out.push(pos);

  /* Transiti: only when the visitor shows them */
  if (view.transits) {
    const tr = sectionHead('transits', PRINT_TEXT.sectionTransits, PRINT_TEXT.transitsNote(transitDate(view.transits)));
    const t = renderTransitsTable(view.transits, '');
    const rows = el('div', 'tnp-rows tnp-rows--2');
    t.querySelectorAll('tbody tr').forEach((r) => {
      const tds = r.querySelectorAll('td');
      const pl = cellParts(tds[0]);
      const sg = cellParts(tds[1]);
      const row = el('div', 'tnp-row tnp-row--transit');
      const c1 = el('span');
      c1.appendChild(glyph(pl.glyph));
      c1.appendChild(document.createTextNode(pl.name));
      if (pl.retro) { c1.appendChild(document.createTextNode(' ')); c1.appendChild(el('span', 'tnp-retro', 'R')); }
      const c2 = el('span');
      c2.appendChild(glyph(sg.glyph));
      c2.appendChild(document.createTextNode(sg.name));
      row.appendChild(c1);
      row.appendChild(c2);
      row.appendChild(el('span', 'num', `${PRINT_TEXT.houseWord} ${cellText(tds[2])}`));
      rows.appendChild(row);
    });
    tr.appendChild(rows);
    out.push(tr);
  }

  /* Aspetti: rows in two columns, one legend */
  const asp = sectionHead('aspects', PRINT_TEXT.sectionAspects);
  const a = renderAspectsTable(chart);
  const table = a.querySelector('table');
  if (!table) {
    asp.appendChild(el('p', 'tnp-note', cellText(a.querySelector('.amata-tn-aspects__empty'))));
  } else {
    const legend = new Map<string, string>();
    const aBodies = Array.from(table.querySelectorAll('tbody'));
    const mainA = aBodies.find((b) => !b.classList.contains('amata-tn-aspects__asteroids'));
    const astA = aBodies.find((b) => b.classList.contains('amata-tn-aspects__asteroids'));
    if (mainA) asp.appendChild(aspectRows(Array.from(mainA.querySelectorAll('tr')), legend));
    if (view.asteroids && astA) {
      asp.appendChild(el('p', 'tnp-rows__head', PRINT_TEXT.asteroidAspects));
      asp.appendChild(aspectRows(Array.from(astA.querySelectorAll('tr')).filter((r) => !r.classList.contains('amata-tn-table__group')), legend));
    }
    const lg = el('p', 'tnp-legend');
    const items: HTMLElement[] = [];
    for (const [n, g] of legend) {
      const s = el('span');
      s.appendChild(el('span', 'asp', g));
      s.appendChild(document.createTextNode(n));
      items.push(s);
    }
    items.push(el('span', undefined, PRINT_TEXT.applying), el('span', undefined, PRINT_TEXT.separating));
    // real spaces between the items, so the line wraps between them (spec 10.4, rule 4)
    items.forEach((s, i) => { if (i) lg.appendChild(document.createTextNode(' ')); lg.appendChild(s); });
    asp.appendChild(lg);
  }
  out.push(asp);

  /* Congiunzioni con Stelle Fisse */
  const s = renderFixedStarAspectsTable(chart);
  const st = sectionHead('stars', PRINT_TEXT.sectionStars, cellText(s.querySelector('.amata-tn-stars__subtitle')));
  const sTable = s.querySelector('table');
  if (!sTable) {
    st.appendChild(el('p', 'tnp-note', cellText(s.querySelector('.amata-tn-stars__empty'))));
  } else {
    const t = el('table', 'tnp-table tnp-table--stars');
    t.appendChild(headRow([PRINT_TEXT.colStar, PRINT_TEXT.colPosition, PRINT_TEXT.colAspect, PRINT_TEXT.colPoint, PRINT_TEXT.colOrb], [4]));
    const tb = el('tbody');
    sTable.querySelectorAll('tbody tr').forEach((r) => {
      const tds = r.querySelectorAll('td');
      const row = el('tr');
      const c1 = el('td');
      c1.appendChild(el('span', 'tnp-star-name', cellText(tds[0]?.querySelector('.amata-tn-stars__name'))));
      const note = tds[0]?.querySelector('.amata-tn-stars__note');
      if (note) c1.appendChild(el('span', 'tnp-star-note', cellText(note)));
      const c2 = el('td');
      const posSpan = tds[1]?.querySelector('.amata-tn-stars__position > span:not(.amata-tn-table__glyph)');
      c2.appendChild(document.createTextNode(`${cellText(posSpan)} `));
      c2.appendChild(glyph(tds[1]?.querySelector('.amata-tn-table__glyph')?.textContent ?? ''));
      const asp3 = cellParts(tds[2]);
      const c3 = el('td');
      c3.appendChild(glyph(asp3.glyph));
      c3.appendChild(document.createTextNode(asp3.name));
      const pl = cellParts(tds[3]);
      const c4 = el('td');
      c4.appendChild(glyph(pl.glyph));
      c4.appendChild(document.createTextNode(pl.name));
      const c5 = el('td', 'num', cellText(tds[4]));
      [c1, c2, c3, c4, c5].forEach((c) => row.appendChild(c));
      tb.appendChild(row);
    });
    t.appendChild(tb);
    st.appendChild(t);
  }
  out.push(st);
  return out;
}

function headRow(labels: string[], numeric: number[], centred: number[] = []): HTMLElement {
  const thead = el('thead');
  const tr = el('tr');
  labels.forEach((l, i) => tr.appendChild(el('th', numeric.includes(i) ? 'num' : centred.includes(i) ? 'ctr' : undefined, l)));
  thead.appendChild(tr);
  return thead;
}

function positionsTable(caption: string, rows: HTMLTableRowElement[]): HTMLElement {
  const t = el('table', 'tnp-table tnp-table--positions');
  t.appendChild(el('caption', undefined, caption));
  t.appendChild(headRow([PRINT_TEXT.colPlanet, PRINT_TEXT.colSign, PRINT_TEXT.colDegree, PRINT_TEXT.colHouse, PRINT_TEXT.colMotion], [2, 3], [4]));
  const tb = el('tbody');
  for (const r of rows) {
    const tds = Array.from(r.querySelectorAll('td'));
    const row = el('tr');
    const pl = cellParts(tds[0]);
    const c1 = el('td');
    c1.appendChild(glyph(pl.glyph));
    c1.appendChild(document.createTextNode(pl.name));
    row.appendChild(c1);
    if (r.classList.contains('amata-tn-table__unavailable')) {
      const na = el('td', 'tnp-na', cellText(tds[1]));
      na.colSpan = 4;
      row.appendChild(na);
    } else {
      const sg = cellParts(tds[1]);
      const c2 = el('td');
      c2.appendChild(glyph(sg.glyph));
      c2.appendChild(document.createTextNode(sg.name));
      row.appendChild(c2);
      row.appendChild(el('td', 'num', cellText(tds[2])));
      row.appendChild(el('td', 'num', cellText(tds[3])));
      const moto = el('td', 'ctr');
      if (/^retro/i.test(cellText(tds[4]))) moto.appendChild(el('span', 'tnp-retro', 'R'));
      row.appendChild(moto);
    }
    tb.appendChild(row);
  }
  t.appendChild(tb);
  return t;
}

const HARD = new Set(['square', 'opposition']);

function aspectRows(rows: HTMLTableRowElement[], legend: Map<string, string>): HTMLElement {
  const box = el('div', 'tnp-rows tnp-rows--2');
  let last: string | null = null;
  for (const r of rows) {
    const tds = r.querySelectorAll('td');
    if (tds.length < 4) continue;
    const cell = tds[1]?.querySelector('.amata-tn-aspects__cell');
    const kind = Array.from(cell?.classList ?? []).find((c) => c.startsWith('amata-tn-aspects__cell--'))?.slice('amata-tn-aspects__cell--'.length) ?? '';
    const g = cellText(tds[1]?.querySelector('.amata-tn-aspects__glyph'));
    const n = cellText(tds[1]?.querySelector('.amata-tn-aspects__name'));
    if (n && !legend.has(n)) legend.set(n, g);
    const grp = r.getAttribute('data-group');
    const row = el('div', `tnp-row tnp-row--aspect${last !== null && grp !== last ? ' tnp-row--group' : ''}`);
    last = grp;
    const p1 = cellParts(tds[0]);
    const p2 = cellParts(tds[2]);
    const c1 = el('span'); c1.appendChild(glyph(p1.glyph)); c1.appendChild(document.createTextNode(p1.name));
    const c2 = el('span', `asp${HARD.has(kind) ? ' asp--hard' : ''}`, g);
    c2.title = n;
    const c3 = el('span'); c3.appendChild(glyph(p2.glyph)); c3.appendChild(document.createTextNode(p2.name));
    const c4 = el('span', 'num', cellText(tds[3]?.querySelector('span:not(.amata-tn-aspects__direction)')));
    c4.appendChild(el('span', 'dir', cellText(tds[3]?.querySelector('.amata-tn-aspects__direction'))));
    [c1, c2, c3, c4].forEach((c) => row.appendChild(c));
    box.appendChild(row);
  }
  return box;
}

/* --- 4. "Le spiegazioni di Amata" --- */
function buildReadings(src: PrintSource, passages: PassageMap, daySigns: BirthDaySigns | null, plates: boolean): HTMLElement | null {
  const { chart, rules } = src;
  const houses = !src.timeUnknown || PRINT_HOUSE_PASSAGES_WHEN_TIME_UNKNOWN;
  const blocks: HTMLElement[] = [];
  let prevSign: SignKey | null = null;
  for (const p of chart.positions) {
    if (src.timeUnknown && !PRINT_HOUSE_PASSAGES_WHEN_TIME_UNKNOWN && TIME_DEPENDENT.has(p.body)) continue;
    const meta = bodyMeta(p.body);

    // unknown time, and the Moon or the Sun changes sign during the birth day: both possible sign passages
    const split = !src.timeUnknown ? null
      : p.body === 'moon' ? changes(daySigns?.moon) : p.body === 'sun' ? changes(daySigns?.sun) : null;
    if (split) {
      const pair: [SignKey, Passage | undefined][] = [split.start, split.end].map((s) => {
        const l = resolvePlacement(rules, p.body, s, p.house);
        return [s, l.sign ? passages.get(l.sign.url) : undefined] as [SignKey, Passage | undefined];
      });
      if (!pair.some(([, ps]) => ps)) continue;
      const block = el('article', `tnp-placement tnp-placement--split tnp-placement--${p.body}-split`);
      block.setAttribute('data-body', p.body);
      const h = el('h3', 'tnp-placement__title');
      h.appendChild(glyph(textGlyph(meta.symbol), 'tnp-placement__glyph'));
      h.appendChild(el('span', 'tnp-placement__name',
        `${meta.nameIt} in ${signMeta(split.start).nameIt} o in ${signMeta(split.end).nameIt}`));
      block.appendChild(h);
      block.appendChild(el('p', 'tnp-placement__note', p.body === 'sun' ? PRINT_TEXT.sunChanges : PRINT_TEXT.moonChanges));
      for (const [s, ps] of pair) {
        if (!ps) continue;
        const box = passageBlock(ps, 'sign', `${meta.nameIt} in ${signMeta(s).nameIt}`);
        if (plates) {
          const fig = el('div', 'tnp-passage__fig');
          fig.appendChild(plate(s, `width:${vignetteWidth(s).toFixed(1)}mm`, ''));
          box.insertBefore(fig, box.firstChild);
        }
        block.appendChild(box);
      }
      blocks.push(block);
      prevSign = null;
      continue;
    }

    const links = resolvePlacement(rules, p.body, p.sign, p.house);
    const sign = links.sign ? passages.get(links.sign.url) : undefined;
    const house = houses && links.house ? passages.get(links.house.url) : undefined;
    if (!sign && !house) continue;

    const sm = signMeta(p.sign);
    const same = prevSign === p.sign;
    prevSign = p.sign;
    const block = el('article', `tnp-placement${same ? ' tnp-placement--same' : ''}`);
    block.setAttribute('data-body', p.body);
    const fig = el('div', 'tnp-placement__fig');
    if (!same && plates) fig.appendChild(plate(p.sign, `width:${vignetteWidth(p.sign).toFixed(1)}mm`, ''));
    block.appendChild(fig);
    const h = el('h3', 'tnp-placement__title');
    h.appendChild(glyph(textGlyph(meta.symbol), 'tnp-placement__glyph'));
    h.appendChild(el('span', 'tnp-placement__name', `${meta.nameIt} in ${sm.nameIt}`));
    if (houses) {
      h.appendChild(el('span', 'tnp-placement__sep', '·'));
      h.appendChild(el('span', 'tnp-placement__house', `${ORDINALS[p.house - 1] ?? p.house} Casa`));
    }
    block.appendChild(h);
    if (sign) block.appendChild(passageBlock(sign, 'sign', PRINT_TEXT.labelSign));
    if (house) block.appendChild(passageBlock(house, 'house', PRINT_TEXT.labelHouse));
    blocks.push(block);
  }

  // 0.8.9 (task 3786): her conjunction readings — asteroids, then fixed stars, within 1° of an angle or a planet —
  // after the planets, in the same placement look (no plate), under one sub-heading in the data pages' approved
  // .tnp-h2 look. With no birth time, no reading for an angle or the Moon.
  let conjunctions = 0;
  for (const c of conjunctionContacts(chart, rules, { timeUnknown: src.timeUnknown })) {
    const ps = passages.get(c.url);
    if (!ps) continue;
    let groupHead: HTMLElement | null = null;
    if (!conjunctions) {
      groupHead = el('header', 'tnp-h2 tnp-readings__group');
      groupHead.appendChild(rule());
      groupHead.appendChild(el('h3', 'tnp-section__title', PRINT_TEXT.sectionConjunctions));
      blocks.push(groupHead);
    }
    // the first reading under the sub-heading opens like the first of the section: no separator above it
    const block = el('article', `tnp-placement tnp-placement--conjunction${groupHead ? ' tnp-placement--first' : ''}`);
    block.setAttribute('data-body', c.who);
    block.appendChild(el('div', 'tnp-placement__fig'));
    const h = el('h3', 'tnp-placement__title');
    if (c.kind === 'asteroid') h.appendChild(glyph(textGlyph(bodyMeta(c.who as BodyKey).symbol), 'tnp-placement__glyph'));
    h.appendChild(el('span', 'tnp-placement__name', c.label));
    h.appendChild(el('span', 'tnp-placement__sep', '·'));
    h.appendChild(el('span', 'tnp-placement__house', `${PRINT_TEXT.orbWord} ${formatOrb(c.orb)}`));
    block.appendChild(h);
    block.appendChild(passageBlock(ps, 'conjunction', PRINT_TEXT.labelConjunction));
    blocks.push(block);
    conjunctions++;
  }
  if (!blocks.length) return null;
  // the first planet reading opens the section (when there is none, the sub-heading does and already carries
  // its reading's "first")
  if (blocks[0]!.classList.contains('tnp-placement')) blocks[0]!.classList.add('tnp-placement--first');

  const sec = el('section', 'tnp-section tnp-section--readings');
  const head = el('header', 'tnp-opener');
  head.appendChild(el('span', 'tnp-kicker', PRINT_TEXT.kicker));
  head.appendChild(el('h2', 'tnp-section__title', PRINT_TEXT.sectionReadings));
  head.appendChild(rule());
  head.appendChild(el('p', 'tnp-section__intro', PRINT_TEXT.readingsIntro));
  if (!houses) {
    head.appendChild(el('p', 'tnp-section__note', conjunctions ? PRINT_TEXT.readingsNoHousesConj : PRINT_TEXT.readingsNoHouses));
  }
  sec.appendChild(head);
  for (const b of blocks) sec.appendChild(b);
  return sec;
}

function passageBlock(p: Passage, kind: 'sign' | 'house' | 'conjunction', label: string): HTMLElement {
  const box = el('div', `tnp-passage tnp-passage--${kind}`);
  box.appendChild(el('span', 'tnp-passage__label', label));
  const body = el('div', 'tnp-passage__body');
  body.appendChild(safeFragment(p.html));
  box.appendChild(body);
  box.appendChild(el('p', 'tnp-passage__source', `${PRINT_TEXT.sourcePrefix} «${p.source.title}» · ${shortUrl(p.source.url)}`));
  return box;
}

/* --- 5. back page --- */
function buildBackPage(o: Offer, sun: SignKey, plates: boolean): HTMLElement {
  const back = el('section', 'tnp-back');
  const top = el('div', 'tnp-back__top');
  if (o.kicker) top.appendChild(el('span', 'tnp-back__kicker tnp-kicker', o.kicker));
  // the last two words of the title stay together (no lone word on the second line)
  top.appendChild(el('h2', 'tnp-back__title', o.heading.replace(/ (\S+)$/, ' $1')));
  top.appendChild(rule());
  if (o.intro) top.appendChild(el('p', 'tnp-back__intro', o.intro));
  back.appendChild(top);

  const fig = el('div', 'tnp-back__fig');
  fig.appendChild(plates ? plate(sun, 'height:40mm;width:auto', '') : plateGlyph(sun, 'tnp-back__glyph'));
  back.appendChild(fig);

  const band = el('div', 'tnp-back__band');
  band.appendChild(ground());
  const grid = el('div', 'tnp-back__grid');
  const offers = el('div', 'tnp-back__offers');
  const item = (cls: string, title: string, text: string, action: string): void => {
    if (!title && !text && !action) return;
    const box = el('div', `tnp-back__offer ${cls}`);
    if (title) box.appendChild(el('span', 'tnp-back__offer-title tnp-kicker', title));
    const p = el('p', 'tnp-back__offer-text', text);
    if (action) {
      if (text) p.appendChild(document.createTextNode(' '));
      p.appendChild(el('span', 'tnp-back__offer-action', action));
    }
    box.appendChild(p);
    offers.appendChild(box);
  };
  item('tnp-back__offer--consult', o.consultTitle, o.consultText, o.consultAction);
  item('tnp-back__offer--courses', o.coursesTitle, o.coursesText, o.coursesAction);
  grid.appendChild(offers);

  const qr = el('figure', 'tnp-back__qr');
  const tile = el('div', 'tnp-back__qr-tile');
  const svg = svgEl('svg', {
    viewBox: `0 0 ${PRINT_QR_SIZE} ${PRINT_QR_SIZE}`, class: 'tnp-back__qr-code', 'shape-rendering': 'crispEdges',
    role: 'img', 'aria-label': 'Codice QR: amatagioviale.it/calcola-tema-natale-gratis/',
  });
  svg.appendChild(svgEl('rect', { class: 'tnp-back__qr-tile-bg', width: `${PRINT_QR_SIZE}`, height: `${PRINT_QR_SIZE}`, fill: '#fff' }));
  svg.appendChild(svgEl('path', { d: PRINT_QR_PATH, fill: '#1B1A77' }));
  tile.appendChild(svg);
  qr.appendChild(tile);
  if (o.qrCaption) qr.appendChild(el('figcaption', 'tnp-back__qr-caption', o.qrCaption));
  grid.appendChild(qr);
  band.appendChild(grid);

  const close = el('div', 'tnp-back__close');
  close.appendChild(rule());
  close.appendChild(el('p', 'tnp-brand', PRINT_TEXT.site));
  band.appendChild(close);
  back.appendChild(band);
  return back;
}

/* ------------------------------------------------------------------------- */
/* Engravings and fonts before window.print()                                 */
/* ------------------------------------------------------------------------- */

/** Wait (bounded) until the engravings are decoded and the print faces are loaded. Never throws. */
async function readyToPrint(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img.tnp-fig'));
  const decode = (img: HTMLImageElement): Promise<unknown> =>
    typeof img.decode === 'function' ? img.decode().catch(() => undefined)
      : new Promise((r) => { if (img.complete) r(undefined); else { img.onload = () => r(undefined); img.onerror = () => r(undefined); } });
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  const faces = fonts
    ? ['400 10pt Poppins', '500 10pt Poppins', '600 10pt Poppins', '400 10pt "DM Serif Display"'].map((f) => fonts.load(f).catch(() => undefined))
    : [];
  await Promise.race([
    Promise.all([...imgs.map(decode), ...faces]),
    new Promise((r) => setTimeout(r, IMAGE_TIMEOUT_MS)),
  ]);
}

/* ------------------------------------------------------------------------- */
/* 0.8.7: the PDF file                                                        */
/* ------------------------------------------------------------------------- */

type PdfModule = typeof import('./pdf/makePdf');
let pdfModule: Promise<PdfModule> | null = null;

/** The PDF engine, as a separate file loaded on the first "Scarica il PDF" (never on page view). */
function loadPdfModule(): Promise<PdfModule> {
  if (!pdfModule) {
    pdfModule = import('./pdf/makePdf');
    pdfModule.catch(() => { pdfModule = null; }); // a later click tries again
  }
  return pdfModule;
}

/** Where the PDF fonts are (print/pdf-fonts/ beside dist/), and the bundle's ?ver= for them. */
function pdfEnv(): { fontsPdf: string; query: string } {
  const base = new URL(BUNDLE_URL);
  const query = /^\?ver=[\w.-]{1,32}$/.test(base.search) ? base.search : '';
  return {
    fontsPdf: new URL('../print/pdf-fonts/', base).href.replace(/\?.*$/, ''),
    query,
  };
}

/** Instagram's and Facebook's (and Messenger's) own browsers, by their user-agent marks. */
export function inAppBrowser(ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : ''): boolean {
  return /Instagram|FBAN|FBAV|FB_IAB|FBIOS|FB4A|Messenger/i.test(ua);
}

/** A blank tab opened inside the click (in-app browsers block a tab opened later); null when refused. */
function openBlankTab(): Window | null {
  try {
    const w = window.open('', '_blank');
    if (w) { try { w.opener = null; } catch { /* the PDF tab needs no way back to this page */ } }
    return w;
  } catch { return null; }
}

/**
 * The file name, copywriter's rule (copy-it.md 2b): tema-natale-<nome>.pdf, the name in lower case, accents taken
 * off, every run of other characters one hyphen, no hyphen at either end; with no usable name the birth date,
 * tema-natale-AAAA-MM-GG.pdf. The name stays on the device: it goes only into this name and into the PDF.
 */
export function pdfFileName(name: string, birth: { year: number; month: number; day: number }): string {
  const slug = name.trim().slice(0, NAME_MAX).normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss').replace(/[æÆ]/g, 'ae').replace(/[œŒ]/g, 'oe').replace(/[øØ]/g, 'o').replace(/[łŁ]/g, 'l')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (slug) return `tema-natale-${slug}.pdf`;
  const p = (n: number, w = 2): string => String(Math.abs(Math.trunc(n))).padStart(w, '0');
  return `tema-natale-${p(birth.year, 4)}-${p(birth.month)}-${p(birth.day)}.pdf`;
}

/** Hand the file to the reader: a download, or (in-app browsers) the PDF in the tab opened at the click. */
function saveBlob(blob: Blob, fileName: string, tab: Window | null): void {
  const url = URL.createObjectURL(blob);
  if (tab && !tab.closed) {
    try {
      tab.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
      return;
    } catch { /* fall through to the download */ }
  }
  // 0.8.8: a DETACHED link, clicked by a dispatched event (FileSaver's way, in every current browser): its click
  // and its `download` attribute, which carries the name, never pass through the document's listeners
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  try {
    a.dispatchEvent(new MouseEvent('click', { bubbles: false, cancelable: true, view: window }));
  } catch {
    a.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/* ------------------------------------------------------------------------- */
/* The live controller: buttons, panel, container, print events               */
/* ------------------------------------------------------------------------- */

const HAS_PRINT_CLASS = 'amata-tn-has-print';
let active: Controller | null = null;
let eventsBound = false;
let serial = 0;

function bindPrintEvents(): void {
  if (eventsBound) return;
  eventsBound = true;
  // the name goes into the copy in <body> only for the print itself, and comes out again after it
  window.addEventListener('beforeprint', () => { if (active) active.beforePrint(); });
  window.addEventListener('afterprint', () => { if (active) active.afterPrint(); });
}

/*
 * 0.8.8: the name box's own look. It sits in a closed shadow root, so neither the plugin's stylesheet nor the
 * theme reaches it: these rules give it the look 0.8.7 had on her live page (plugin rules + Eduma's `label` and
 * `input` rules, measured there: label bold with 5px under it, text 0.85rem/500, the field 1rem, 44px+ tall,
 * 1px border, 3px radius, focus border = the theme's primary colour, the plugin's focus ring). Custom properties
 * and the font inherit through the shadow boundary, so the --amata-tn-* tokens and Poppins still apply.
 * Fold-in (QA N3): the input's weight is SET, not inherited from the label, so another theme cannot change
 * it. 700 because that is what the field showed on her live 0.8.7 page (Eduma: Poppins Bold, measured 2026-12-11);
 * 400 would be a visible change there.
 */
const NAME_BOX_CSS = `
:host{display:flex;flex-direction:column}
*,*::before,*::after{box-sizing:border-box}
label{display:flex;flex-direction:column;gap:0.3rem;max-width:100%;margin:0 0 5px;padding:0;font-weight:700;cursor:default}
span{display:block;margin:0;padding:0;font-size:0.85rem;font-weight:500;color:var(--amata-tn-ink)}
input{display:block;width:100%;min-height:44px;margin:0;padding:0.55rem 0.7rem;font:inherit;font-size:1rem;font-weight:700;color:var(--amata-tn-ink);background:var(--amata-tn-surface);border:1px solid var(--amata-tn-line-strong);border-radius:3px;box-shadow:none;text-shadow:none;outline:none}
input:focus{border-color:var(--thim-body-primary-color,var(--amata-tn-line-strong))}
input:focus-visible{outline:2px solid var(--amata-tn-ink-strong);outline-offset:3px}
`;

/**
 * 0.8.8: the optional name field, inside a CLOSED shadow root. The visitor sees and uses an ordinary labelled text
 * field (keyboard, phone keyboards and their word suggestions, paste, screen readers: the label wraps the input, so
 * its accessible name is copywriter's label). Scripts on the page see only an empty <div>: `document.querySelectorAll`,
 * forms, `document.activeElement`, event targets and `composedPath()` all stop at the host, and `host.shadowRoot`
 * is null. Only this module holds the input. Nothing about it says "name" outside the root.
 */
/** the keys a single-line text field uses for editing: they stay inside the name box (P1 + fold-in) */
const EDIT_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown',
  'Backspace', 'Delete']);

function nameBox(): { host: HTMLElement; input: HTMLInputElement } {
  const host = el('div', 'amata-tn-print-panel__field');
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = NAME_BOX_CSS;
  const label = document.createElement('label');
  label.appendChild(el('span', undefined, PRINT_TEXT.nameLabel));
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = NAME_MAX;
  input.autocomplete = 'off';
  input.spellcheck = false;
  label.appendChild(input);
  root.appendChild(style);
  root.appendChild(label);
  // security review 0.8.8 P1 (optional): what is typed does not BUBBLE out of the box. A closed root hides the input, not
  // the events: a key's `key`, the `data` of input/beforeinput/composition events and a paste's clipboard text
  // reach every document listener, and their target is this <div>, so a page shortcut that skips "typing in an
  // input" would fire. Stopped here, bubble-phase listeners (most tags, theme and Elementor handlers) see nothing;
  // capture-phase listeners still do (this narrows the channel, it does not close it). Enter, Escape, Tab and the
  // other named keys still bubble: the panel's Escape and the page's focus handling keep working.
  // developer fold-in: the field's own editing keys (caret arrows, Home/End, PageUp/PageDown, Backspace, Delete)
  // stop here too. Arrow keys are what carousels and lightboxes (Swiper's keyboard module, Elementor's lightbox)
  // act on when the focused element is "not an input", and here it is a <div>. Stopping propagation never cancels
  // a key's default action, so the caret still moves.
  for (const t of ['beforeinput', 'input', 'textInput', 'compositionstart', 'compositionupdate', 'compositionend',
    'paste', 'cut', 'copy']) {
    root.addEventListener(t, (e) => e.stopPropagation());
  }
  for (const t of ['keydown', 'keypress', 'keyup']) {
    root.addEventListener(t, (e) => {
      const k = (e as KeyboardEvent).key;
      if (typeof k !== 'string' || Array.from(k).length === 1 || k === 'Unidentified' || k === 'Process' || k === 'Dead'
        || EDIT_KEYS.has(k)) {
        e.stopPropagation();
      }
    });
  }
  return { host, input };
}

class Controller {
  private container: HTMLElement | null = null;
  private failed = false;
  private daySigns: BirthDaySigns | null = null;
  readonly panel: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly include: HTMLInputElement;
  private readonly printBtn: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly openers: HTMLButtonElement[] = [];
  private busy = false;
  /** what the current copy was built from (install compares it on beforeprint) */
  private built: unknown[] | null = null;
  /** security review 0.8.8 P2: takes the name out of the copy if a browser sends beforeprint but never afterprint */
  private printSweep: (() => void) | null = null;

  constructor(private readonly src: PrintSource) {
    const n = ++serial;
    this.panel = el('div', 'amata-tn-print-panel');
    this.panel.id = `amata-tn-print-panel-${n}`;
    this.panel.setAttribute('role', 'group');
    this.panel.setAttribute('aria-label', PRINT_TEXT.panelLabel);
    this.panel.hidden = true;

    // 0.8.8: label + input in a closed shadow root (nameBox): no tag on the page can read what is typed
    const box = nameBox();
    const nameLabel = box.host;
    this.nameInput = box.input;

    const incLabel = el('label', 'amata-tn-print-panel__check');
    this.include = el('input');
    this.include.type = 'checkbox';
    this.include.checked = true;
    incLabel.appendChild(this.include);
    incLabel.appendChild(el('span', undefined, PRINT_TEXT.includeLabel));

    const actions = el('div', 'amata-tn-print-panel__actions');
    this.printBtn = el('button', 'amata-tn-print-btn amata-tn-print-btn--primary', PRINT_TEXT.download);
    this.printBtn.type = 'button';
    const close = el('button', 'amata-tn-print-panel__close', PRINT_TEXT.close);
    close.type = 'button';
    actions.appendChild(this.printBtn);
    actions.appendChild(close);

    this.status = el('p', 'amata-tn-print-panel__status');
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');

    this.panel.appendChild(nameLabel);
    this.panel.appendChild(incLabel);
    this.panel.appendChild(actions);
    this.panel.appendChild(this.status);
    // inside Instagram's or Facebook's own browser a download may not start: one line says what to do
    if (inAppBrowser()) this.panel.appendChild(el('p', 'amata-tn-print-panel__hint', PRINT_TEXT.inApp));

    this.printBtn.addEventListener('click', () => { void this.download(); });
    // the panel is not a form: Enter in the name field downloads, as the visitor expects
    this.nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void this.download(); }
    });
    close.addEventListener('click', () => this.close(true));
    this.panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(true); });
    this.include.addEventListener('change', () => { if (this.include.checked) this.prefetch(); this.install(); });
    // 0.8.8: typing changes nothing in the page (the copy in <body> never carries the name; see applyName)

    // unknown time: does the Moon or the Sun change sign during the birth day? (the engine is already loaded)
    if (src.timeUnknown) {
      void computeDaySigns(src.chart).then((m) => {
        this.daySigns = m;
        if (active === this && this.container) this.install();
      });
    }
  }

  opener(where: 'top' | 'bottom'): HTMLElement {
    const bar = el('div', `amata-tn-print-bar amata-tn-print-bar--${where}`);
    const b = el('button', 'amata-tn-print-btn', PRINT_TEXT.button);
    b.type = 'button';
    b.setAttribute('aria-expanded', 'false');
    b.setAttribute('aria-controls', this.panel.id);
    b.addEventListener('click', () => {
      const open = !this.panel.hidden && this.panel.previousElementSibling === bar;
      if (open) { this.close(true); return; }
      bar.after(this.panel);
      this.panel.hidden = false;
      this.openers.forEach((o) => o.setAttribute('aria-expanded', o === b ? 'true' : 'false'));
      this.prefetch();
      try { this.nameInput.focus({ preventScroll: true }); } catch { this.nameInput.focus(); }
    });
    this.openers.push(b);
    bar.appendChild(b);
    return bar;
  }

  private close(returnFocus: boolean): void {
    if (this.panel.hidden) return;
    this.panel.hidden = true;
    const owner = this.openers.find((o) => o.getAttribute('aria-expanded') === 'true');
    this.openers.forEach((o) => o.setAttribute('aria-expanded', 'false'));
    if (returnFocus && owner) owner.focus();
  }

  /** the visitor shows the intent to print: the engravings start loading, and the one passages request */
  private prefetch(): void {
    void wantPlates();
    void loadPdfModule().catch(() => undefined); // the engine starts arriving while the reader types a name
    if (!this.include.checked || loaded) return;
    // silent: the reader hears about a failure only when the PDF is made without the passages
    void loadPassages().then((m) => {
      if (m) this.failed = false;
      this.install();
    });
  }

  /** 0.8.8: put the reader's name into a copy (or take it out with ''), with this chart's cover line */
  private nameInto(root: HTMLElement, name: string): void {
    const sun = this.src.chart.positions.find((p) => p.body === 'sun')?.sign ?? 'aries';
    const split = this.src.timeUnknown ? changes(this.daySigns?.sun) : null;
    applyName(root, name, coverSunLine(sun, split), !!split);
  }

  /** Ctrl+P, the browser menu, or the PDF's print fallback: the copy, then the name in it for the print only */
  beforePrint(): void {
    this.install(true);
    if (this.container) this.nameInto(this.container, this.nameInput.value);
    // security review 0.8.8 P2 (optional): a browser that sends beforeprint and never afterprint (not seen in the ones
    // tested; WebViews and share-sheet prints are unverified) would leave the name in the copy until the next
    // rebuild. The print dialog is modal, so the reader's next touch, click or key on the page comes after the
    // print: take the name out then. On a browser that does send afterprint this never fires (afterPrint disarms it).
    if (!this.printSweep) {
      const sweep = (): void => { this.afterPrint(); };
      this.printSweep = (): void => {
        window.removeEventListener('pointerdown', sweep, true);
        window.removeEventListener('keydown', sweep, true);
      };
      window.addEventListener('pointerdown', sweep, true);
      window.addEventListener('keydown', sweep, true);
    }
  }

  /** the print is over: the name leaves the copy in <body> again */
  afterPrint(): void {
    if (this.printSweep) { this.printSweep(); this.printSweep = null; }
    if (active === this && this.container) this.nameInto(this.container, '');
  }

  private say(text: string): void { this.status.textContent = text; }

  /**
   * (Re)build the container in <body> with what is known now. Synchronous: safe inside beforeprint.
   * 0.8.8: always WITHOUT the name (beforePrint and the PDF's clone add it where it is needed).
   */
  install(printing = false): void {
    if (active !== this) return;
    if (printing) wantPlates();
    // Nothing changed since the last build (the usual case: "Stampa" built and decoded the copy, then the
    // browser fires beforeprint, and Chrome's printToPDF fires it too): keep the copy. A fresh copy here would
    // carry fresh <img> elements that only paint if the browser happens to serve them from memory at once.
    const view = this.src.wheel();
    const state = [this.include.checked, loaded, this.failed,
      this.daySigns, view.transits, view.asteroids, platesLoaded()];
    const same = this.built !== null && state.length === this.built.length && state.every((v, i) => v === this.built![i]);
    if (printing && same && this.container && this.container.isConnected) return;
    this.built = state;
    const doc = buildPrintDocument(this.src, {
      name: '',
      includePassages: this.include.checked,
      passages: loaded,
      passagesFailed: this.failed,
      daySigns: this.daySigns,
    });
    if (this.container && this.container.isConnected) this.container.replaceWith(doc);
    else document.body.appendChild(doc);
    this.container = doc;
    document.documentElement.classList.add(HAS_PRINT_CLASS);
  }

  /**
   * 0.8.7 "Scarica il PDF": the print copy, laid out as a PDF file in this browser and saved. The name and the
   * birth data stay on the device: they go into the file and its name, never into a request.
   */
  private async download(): Promise<void> {
    if (this.busy) return; // a second click while the PDF is being made does nothing
    this.busy = true;
    this.printBtn.setAttribute('aria-disabled', 'true'); // not `disabled`: the button keeps the focus
    this.printBtn.setAttribute('aria-busy', 'true');
    // inside Instagram/Facebook a download rarely starts: open the PDF in a new tab instead. The tab must be
    // opened now, inside the click, or the in-app browser blocks it as a popup.
    const tab = inAppBrowser() ? openBlankTab() : null;
    let notes: string[] = [];
    try {
      this.say(PRINT_TEXT.preparing);
      if (this.include.checked && !loaded) {
        const m = await loadPassages();
        this.failed = !m;
      }
      notes = this.include.checked && this.failed ? [PRINT_TEXT.failed] : [];
      await wantPlates(); // bounded; on a timeout the PDF carries the glyph stand-ins, never a gap
      this.install();
      const root = this.container;
      if (!root) throw new Error('no print copy');
      let blob: Blob;
      try {
        const mod = await loadPdfModule();
        // 0.8.8: the PDF is laid out from a DETACHED clone that carries the name; the copy in <body> never does
        const named = root.cloneNode(true) as HTMLElement;
        this.nameInto(named, this.nameInput.value);
        blob = await mod.makePdf(named, pdfEnv());
      } catch (e) {
        console.warn('[amata-tn] pdf failed, falling back to the browser print:', e);
        if (tab) { try { tab.close(); } catch { /* gone */ } }
        this.say([...notes, PRINT_TEXT.pdfFailed].join(' '));
        await readyToPrint(root);
        window.print();
        return;
      }
      saveBlob(blob, pdfFileName(this.nameInput.value, this.src.chart.birth), tab);
      this.say(notes.join(' '));
    } catch (e) {
      // the copy itself could not be built: still never a dead button
      console.warn('[amata-tn] pdf failed:', e);
      if (tab) { try { tab.close(); } catch { /* gone */ } }
      this.say(PRINT_TEXT.pdfFailed);
      try { window.print(); } catch { /* nothing more to offer */ }
    } finally {
      this.busy = false;
      this.printBtn.removeAttribute('aria-disabled');
      this.printBtn.removeAttribute('aria-busy');
    }
  }

  dispose(): void {
    if (this.container) this.container.remove();
    this.container = null;
    if (active === this) {
      active = null;
      document.documentElement.classList.remove(HAS_PRINT_CLASS);
    }
  }
}

/** A new calculation started (or failed): the previous chart's print copy goes at once. */
export function disposePrint(): void {
  if (active) active.dispose();
}

/** Mount the print feature on a drawn result. A new result replaces the previous one's print copy. */
export function mountPrint(src: PrintSource): PrintHandle {
  if (active) active.dispose();
  const c = new Controller(src);
  active = c;
  bindPrintEvents();
  const topBar = c.opener('top');
  const bottomBar = c.opener('bottom');
  // built at once (cheap, no request): a menu "Print" or Safari's share sheet gets the clean layout
  c.install();
  return { topBar, bottomBar, refresh: () => c.install() };
}
