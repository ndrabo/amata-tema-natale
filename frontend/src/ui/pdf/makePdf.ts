/**
 * 0.8.7 — "Scarica il PDF": the printable reading as a real PDF file, built in the reader's browser.
 *
 * This module is a LAZY CHUNK: Print.ts imports it with import() only when the reader clicks the download
 * button, so the PDF engine (pdfmake 0.3, MIT, which carries pdfkit + fontkit) and the fonts never load on page
 * view. It imports nothing from the calculator bundle: everything it needs arrives as arguments.
 *
 * Nothing leaves the browser. The only requests made here are GETs of the plugin's own font files, on this
 * site, with no cookie and no query beyond the plugin's ?ver=. pdfmake's own URL fetching is switched off
 * (setUrlAccessPolicy denies every URL): fonts and pictures reach it as bytes.
 *
 * The SOURCE of every word is the print copy Print.ts already builds for Ctrl+P (`.amata-tn-print`, design's
 * design, 0.8.5): this module reads that DOM and lays the same content out with pdfmake, page for page, with the
 * measures of theme/print.css (design/print-design-spec.md). So the PDF and the browser print can never say
 * different things.
 *
 * Two layout passes: the row lists (transits, aspects) are set in two columns that fill the page and balance
 * on their last page, as CSS columns do. A short first pass lays out the data pages only and reports where each
 * row fell; the real pass then splits the rows into those page fragments.
 */
import pdfMake from 'pdfmake/build/pdfmake.min.js';
import { COVERAGE, FLAVOR, METRICS, TEXT_FACES, WHEEL_CHAIN } from './coverage';

/* ------------------------------------------------------------------------- */
/* Units, page, palette (print-design-spec §3)                                */
/* ------------------------------------------------------------------------- */

const PT_PER_MM = 72 / 25.4;
const mm = (v: number): number => v * PT_PER_MM;
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M_LEFT = mm(15);
const M_TOP = mm(14);
const M_RIGHT = mm(15);
const M_BOTTOM = mm(18);
const CONTENT_W = PAGE_W - M_LEFT - M_RIGHT; // 180 mm

const INK = '#1B1A77';
const ACCENT = '#E8532E';
const ACCENT_INK = '#C33E1C';
const VIOLET = '#6F53B1';
const MUTED = '#5F5FA0';
const SOFT = '#BBBAD6';
const WHITE = '#FFFFFF';

const GUTTER = mm(8);
const MARGIN_COL = mm(38);
const RULE_W = mm(12);
const RULE_WEIGHT = 1.6;
const HAIR = 0.3;
const STRONG = 0.75;

/* ------------------------------------------------------------------------- */
/* What the calculator hands over                                             */
/* ------------------------------------------------------------------------- */

export interface PdfEnv {
  /** absolute url of assets/print/pdf-fonts/ (every PDF font, as WOFF: pdfkit's reader fails on the WOFF2
   * files the screen uses), ending in "/" */
  fontsPdf: string;
  /** the calculator bundle's query ("?ver=0.8.7"), added to every font url so an update refreshes them */
  query: string;
  /** called at each stage with a label (timing in the test harness); optional */
  mark?: (label: string) => void;
}

/* ------------------------------------------------------------------------- */
/* Fonts: pdfkit has no per-glyph fallback, so text is split into runs       */
/* ------------------------------------------------------------------------- */

type Face = 'p400' | 'p500' | 'p600' | 'dm';
type GlyphWeight = 400 | 500;

/** pdfmake family name per font key (one family per file; the weight is chosen by picking the file) */
const FAMILY: Record<string, string> = {};
let familyN = 0;
const familyOf = (key: string): string => (FAMILY[key] ??= `f${familyN++}`);

function covers(key: string, cp: number): boolean {
  const r = COVERAGE[key];
  if (!r) return false;
  let lo = 0;
  let hi = r.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [a, b] = r[mid]!;
    if (cp < a) hi = mid - 1;
    else if (cp > b) lo = mid + 1;
    else return true;
  }
  return false;
}

const VARIATION = /[︎️]/g;
/** zero-width marks and the soft hyphen: nothing to draw */
const INVISIBLE = /[­​-‍⁠﻿]/g;
const missing = new Set<string>();

/** The font key for one character in a face; null = no font has it (recorded, drawn in the face). */
function fontFor(face: Face, cp: number, gw: GlyphWeight): string | null {
  for (const f of TEXT_FACES[face]) if (covers(f, cp)) return familyOf(f);
  if (covers('amata-tn-pdf-glyphs', cp)) return gw === 500 ? 'glyphs500' : 'glyphs400';
  return null;
}

interface Inline { text: string; font: string; [k: string]: unknown }

/** A string as runs, each in the first font of the face's chain that has the character. */
export function runs(s: string, face: Face, gw: GlyphWeight = 400, extra: Record<string, unknown> = {}): Inline[] {
  const out: Inline[] = [];
  let cur: string | null = null;
  let buf = '';
  const text = familyOf(TEXT_FACES[face][0]);
  for (let ch of s.replace(VARIATION, '').replace(INVISIBLE, '')) {
    let cp = ch.codePointAt(0)!;
    // a space the text font does not have (thin, em, narrow no-break…) becomes a plain one, never a box
    if (cp !== 0x0a && /\s/.test(ch) && !covers(TEXT_FACES[face][0], cp)) { ch = ' '; cp = 0x20; }
    let f: string | null;
    if (cp === 0x20 || cp === 0x0a || cp === 0xa0) f = text; // spaces always in the text face (its width)
    else {
      f = fontFor(face, cp, gw);
      if (!f) { missing.add(ch); f = familyOf(TEXT_FACES[face][0]); }
    }
    if (f !== cur && buf) { out.push({ text: buf, font: cur!, ...extra }); buf = ''; }
    cur = f;
    buf += ch;
  }
  if (buf) out.push({ text: buf, font: cur!, ...extra });
  return out;
}

/** a rich segment: text in a face, optionally coloured, sized (pt) or spaced (em) on its own */
interface Seg { s: string; face?: Face; color?: string; size?: number; gw?: GlyphWeight; spacing?: number }

interface TextOpts {
  size: number;
  /** CSS line-height (a multiple of the size) */
  lh: number;
  face: Face;
  color?: string;
  align?: 'left' | 'center' | 'right';
  /** letter-spacing, em */
  spacing?: number;
  upper?: boolean;
  mt?: number;
  mb?: number;
  ml?: number;
  mr?: number;
  gw?: GlyphWeight;
  noWrap?: boolean;
}

/**
 * A text block with CSS's line box. pdfmake makes each line as tall as its font's ascender-to-descender times
 * lineHeight and puts all the leading UNDER the text; CSS splits it above and below. The half-leading is moved
 * into the top margin (and taken off the bottom one), so baselines land where the browser print has them.
 */
function para(content: string | Seg[], o: TextOpts): Record<string, unknown> {
  const [asc, desc] = METRICS[TEXT_FACES[o.face][0]]!;
  const box = ((asc - desc) / 1000) * o.size;
  const line = o.lh * o.size;
  const d = (line - box) / 2;
  const segs: Seg[] = typeof content === 'string' ? [{ s: content }] : content;
  const inl: Inline[] = [];
  for (const g of segs) {
    const s = o.upper ? g.s.toLocaleUpperCase('it-IT') : g.s;
    const extra: Record<string, unknown> = {};
    if (g.color) extra.color = g.color;
    if (g.size) extra.fontSize = g.size;
    if (g.spacing !== undefined) extra.characterSpacing = g.spacing * (g.size ?? o.size);
    inl.push(...runs(s, g.face ?? o.face, g.gw ?? o.gw ?? 400, extra));
  }
  const node: Record<string, unknown> = {
    text: inl.length ? inl : ' ',
    fontSize: o.size,
    lineHeight: line / box,
    color: o.color ?? INK,
    alignment: o.align ?? 'left',
    margin: [o.ml ?? 0, (o.mt ?? 0) + d, o.mr ?? 0, (o.mb ?? 0) - d],
  };
  if (o.spacing) node.characterSpacing = o.spacing * o.size;
  if (o.noWrap) node.noWrap = true;
  return node;
}

/** the short orange rule, 12 mm × 1.6 pt; `at` = its left edge inside the current box */
function accentRule(at: number, mt = 0, mb = 0): Record<string, unknown> {
  return {
    canvas: [{ type: 'line', x1: at, y1: RULE_WEIGHT / 2, x2: at + RULE_W, y2: RULE_WEIGHT / 2, lineWidth: RULE_WEIGHT, lineColor: ACCENT }],
    margin: [0, mt, 0, mb],
  };
}

function hairline(x1: number, x2: number, width = HAIR, color = SOFT): Record<string, unknown> {
  return { canvas: [{ type: 'line', x1, y1: width / 2, x2, y2: width / 2, lineWidth: width, lineColor: color }] };
}

/* ------------------------------------------------------------------------- */
/* Loading                                                                    */
/* ------------------------------------------------------------------------- */

const FETCH_MS = 15000;

async function getBytes(url: string): Promise<Uint8Array> {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), FETCH_MS) : 0;
  try {
    const r = await fetch(url, { credentials: 'omit', signal: ctl ? ctl.signal : undefined });
    if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
    return new Uint8Array(await r.arrayBuffer());
  } finally {
    if (t) clearTimeout(t);
  }
}

let fontsReady: Promise<Record<string, Record<string, Uint8Array>>> | null = null;

/** Every font the PDF uses, fetched once per page life (the second PDF reuses them). Rejects if one fails. */
function loadFonts(env: PdfEnv): Promise<Record<string, Record<string, Uint8Array>>> {
  if (fontsReady) return fontsReady;
  const pdf = (f: string): string => env.fontsPdf + f + env.query;
  const jobs: [string, string, 'normal' | 'bold'][] = [];
  for (const files of Object.values(TEXT_FACES)) for (const f of files) jobs.push([familyOf(f), pdf(f), 'normal']);
  jobs.push(['glyphs400', pdf(`amata-tn-pdf-glyphs-400.${FLAVOR}`), 'normal']);
  jobs.push(['glyphs500', pdf(`amata-tn-pdf-glyphs-500.${FLAVOR}`), 'normal']);
  // the wheel: each font with its own vertical metrics, as the browser draws the screen wheel
  jobs.push([familyOf(WHEEL_CHAIN[0]), pdf(`amata-tn-pdf-wheel-500.${FLAVOR}`), 'normal']);
  jobs.push([familyOf(WHEEL_CHAIN[0]), pdf(`amata-tn-pdf-wheel-600.${FLAVOR}`), 'bold']);
  jobs.push([familyOf(WHEEL_CHAIN[1]), pdf(WHEEL_CHAIN[1]), 'normal']);
  jobs.push([familyOf(WHEEL_CHAIN[2]), pdf(WHEEL_CHAIN[2]), 'normal']);
  jobs.push([familyOf(WHEEL_CHAIN[3]), pdf(WHEEL_CHAIN[3]), 'normal']);
  fontsReady = Promise.all(jobs.map(([, u]) => getBytes(u))).then((bytes) => {
    const fonts: Record<string, Record<string, Uint8Array>> = {};
    jobs.forEach(([fam, , style], i) => {
      const e = (fonts[fam] ??= {});
      e[style] = bytes[i]!;
    });
    // svg-to-pdfkit asks for bold at weight >= 600 and normal below; every family answers both
    for (const e of Object.values(fonts)) {
      e.bold ??= e.normal!;
      e.normal ??= e.bold!;
      e.italics = e.normal!;
      e.bolditalics = e.bold!;
    }
    return fonts;
  });
  fontsReady.catch(() => { fontsReady = null; }); // a later click tries again
  return fontsReady;
}

/* ------------------------------------------------------------------------- */
/* Engravings: WebP into JPEG on the ground they sit on (pdfkit reads no WebP) */
/* ------------------------------------------------------------------------- */

const IMG_DPI = 300;
const JPEG_Q = 0.86;
const rasters = new Map<string, Promise<string>>();

function raster(img: HTMLImageElement, wMm: number, ground: string): Promise<string> {
  const key = `${img.currentSrc || img.src}|${wMm.toFixed(1)}|${ground}`;
  let p = rasters.get(key);
  if (p) return p;
  p = (async () => {
    if (!img.complete || !img.naturalWidth) {
      await (typeof img.decode === 'function' ? img.decode() : new Promise((r, j) => { img.onload = r; img.onerror = j; }));
    }
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    if (!nw || !nh) throw new Error('engraving not loaded');
    const w = Math.max(1, Math.min(nw, Math.round((wMm / 25.4) * IMG_DPI)));
    const h = Math.max(1, Math.round((w * nh) / nw));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    const url = c.toDataURL('image/jpeg', JPEG_Q);
    c.width = c.height = 0;
    return url;
  })();
  rasters.set(key, p);
  p.catch(() => rasters.delete(key));
  return p;
}

/* ------------------------------------------------------------------------- */
/* Reading the print copy                                                     */
/* ------------------------------------------------------------------------- */

const txt = (e: Element | null | undefined): string => (e?.textContent ?? '').replace(VARIATION, '').replace(/\s+/g, ' ').trim();
const q = (root: Element | null | undefined, sel: string): Element | null => (root ? root.querySelector(sel) : null);
const qa = (root: Element | null | undefined, sel: string): Element[] => (root ? Array.from(root.querySelectorAll(sel)) : []);
const kids = (e: Element | null | undefined): Element[] => (e ? Array.from(e.children) : []);

/** width of an engraving from its inline style (mm), else from its height and pixel size */
function imgBox(img: HTMLImageElement): { w: number; h: number } {
  const st = img.getAttribute('style') ?? '';
  const W = /width:\s*([\d.]+)mm/.exec(st);
  const H = /height:\s*([\d.]+)mm/.exec(st);
  const nw = Number(img.getAttribute('width')) || img.naturalWidth || 1;
  const nh = Number(img.getAttribute('height')) || img.naturalHeight || 1;
  if (W && H) return { w: parseFloat(W[1]!), h: parseFloat(H[1]!) };
  if (W) { const w = parseFloat(W[1]!); return { w, h: (w * nh) / nw }; }
  if (H) { const h = parseFloat(H[1]!); return { w: (h * nw) / nh, h }; }
  return { w: 30, h: (30 * nh) / nw };
}

/* ------------------------------------------------------------------------- */
/* Text width (canvas), for balanced titles only                              */
/* ------------------------------------------------------------------------- */

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidthPt(s: string, cssFont: string): number | null {
  try {
    measureCtx ??= document.createElement('canvas').getContext('2d');
    if (!measureCtx) return null;
    measureCtx.font = cssFont;
    return measureCtx.measureText(s).width * 0.75; // canvas answers in CSS px (96 per inch): 0.75 pt each
  } catch {
    return null;
  }
}

/**
 * CSS `text-wrap: balance`: when a title needs two lines, break it where the two lines come out closest in
 * width (pdfmake would fill the first line and leave one word on the second). Only for short titles.
 */
function balance(s: string, cssFont: string, maxW: number): string {
  const full = textWidthPt(s, cssFont);
  if (full === null || full <= maxW) return s;
  const words = s.split(' ');
  if (words.length < 2) return s;
  let best = s;
  let bestD = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const wa = textWidthPt(a, cssFont) ?? 0;
    const wb = textWidthPt(b, cssFont) ?? 0;
    if (wa > maxW || wb > maxW) continue;
    const d = Math.abs(wa - wb);
    if (d < bestD) { bestD = d; best = `${a}\n${b}`; }
  }
  return best;
}

/* ------------------------------------------------------------------------- */
/* 1. Cover (spec §4): absolutely placed on a full blue page                  */
/* ------------------------------------------------------------------------- */

const FIT: Record<string, { size: number; top: number; lh: number }> = {
  '': { size: 56, top: 44.5, lh: 1.1 },
  m: { size: 44, top: 47, lh: 1.1 },
  s: { size: 33, top: 45, lh: 1.14 },
};

/** a block of text placed absolutely: x/width in pt, `top` = the CSS box top in mm */
function absText(content: string | Seg[], o: TextOpts, x: number, w: number, topMm: number): Record<string, unknown> {
  const p = para(content, { ...o, align: o.align ?? 'center' });
  const [, mt] = p.margin as number[];
  p.margin = [0, 0, 0, 0];
  return { absolutePosition: { x, y: mm(topMm) + (mt ?? 0) }, columns: [{ width: w, stack: [p] }] };
}

function fallbackGlyph(sign: string, sizeMm: number, x: number, w: number, boxTopMm: number, boxHMm: number): Record<string, unknown> {
  // CSS: one line at line-height 1, centred in the box, then moved down 0.15em so the INK is centred
  const size = mm(sizeMm);
  const [asc] = METRICS['amata-tn-pdf-glyphs']!;
  const top = mm(boxTopMm) + (mm(boxHMm) - size) / 2 + 0.15 * size;
  const shift = size * (1 - (asc - METRICS['amata-tn-pdf-glyphs']![1]) / 1000) / 2; // centre the font box in the 1em line
  return {
    absolutePosition: { x, y: top + shift },
    columns: [{ width: w, text: runs(sign, 'p400', 400), fontSize: size, lineHeight: 1, color: ACCENT, alignment: 'center' }],
  };
}

async function cover(root: Element): Promise<Record<string, unknown>[]> {
  const c = q(root, '.tnp-cover');
  if (!c) return [];
  const out: Record<string, unknown>[] = [];
  const X = mm(20);
  const W = mm(170);
  out.push({ absolutePosition: { x: 0, y: 0 }, canvas: [{ type: 'rect', x: 0, y: 0, w: PAGE_W, h: PAGE_H, color: INK }] });
  out.push(absText(txt(q(c, '.tnp-cover__kicker')), { size: 11, lh: 1, face: 'p500', spacing: 0.2, upper: true, color: WHITE }, X, W, 37));

  const nameEl = q(c, '.tnp-cover__name');
  const fit = FIT[nameEl?.getAttribute('data-fit') ?? ''] ?? FIT['']!;
  const title = balance(txt(nameEl), `400 ${fit.size}pt "DM Serif Display"`, W);
  out.push(absText(title, { size: fit.size, lh: fit.lh, face: 'dm', spacing: -0.005, color: WHITE }, X, W, fit.top));

  const img = q(c, 'img.tnp-fig') as HTMLImageElement | null;
  if (img) {
    const b = imgBox(img);
    const src = await raster(img, b.w, INK);
    out.push({ absolutePosition: { x: (PAGE_W - mm(b.w)) / 2, y: mm(76) + (mm(124) - mm(b.h)) / 2 }, image: src, width: mm(b.w), height: mm(b.h) });
  } else {
    const g = q(c, '.tnp-fallback-glyph');
    if (g) out.push(fallbackGlyph(txt(g), 92, X, W, 76, 124));
  }
  const sun = q(c, '.tnp-cover__sun');
  if (sun) out.push(absText(txt(sun), { size: 8.5, lh: 1, face: 'p500', spacing: 0.2, upper: true, color: WHITE }, X, W, 205));
  const data = q(c, '.tnp-cover__data');
  if (data) {
    const small = q(data, 'small');
    const own = Array.from(data.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('').trim();
    out.push(absText(own, { size: 12, lh: 1.5, face: 'p400', color: WHITE }, X, W, 218));
    if (small) out.push(absText(txt(small), { size: 9.5, lh: 1.5, face: 'p400', color: WHITE }, X, W, 218 + (12 * 1.5) / PT_PER_MM + 1.4));
  }
  out.push({ absolutePosition: { x: (PAGE_W - RULE_W) / 2, y: mm(247) }, canvas: [{ type: 'line', x1: 0, y1: RULE_WEIGHT / 2, x2: RULE_W, y2: RULE_WEIGHT / 2, lineWidth: RULE_WEIGHT, lineColor: ACCENT }] });
  out.push(absText(txt(q(c, '.tnp-cover__brand')), { size: 9, lh: 1, face: 'p500', spacing: 0.1, color: WHITE }, X, W, 255.5));
  return out;
}

/* ------------------------------------------------------------------------- */
/* 2. The wheel page (spec §5)                                                */
/* ------------------------------------------------------------------------- */

/** The print palette of the wheel (print.css "the wheel's print palette"), set on a screen clone. */
const WHEEL_CSS = `
.amata-tn-pdfwheel{--amata-tn-font-display:'DM Serif Display',Georgia,serif;--amata-tn-font-body:'Poppins',system-ui,sans-serif;
--amata-tn-surface:#fff;--amata-tn-ink:${INK};--amata-tn-ink-strong:${INK};--amata-tn-ink-muted:${MUTED};--amata-tn-accent:${ACCENT_INK};
--amata-tn-line:${SOFT};--amata-tn-line-strong:#8D8CBB;--amata-tn-element-fire:${INK};--amata-tn-element-earth:${INK};
--amata-tn-element-air:${INK};--amata-tn-element-water:${INK};--amata-tn-aspect-hard:${ACCENT_INK};--amata-tn-aspect-soft:${VIOLET};
--amata-tn-aspect-minor:#8D8CBB;--amata-tn-conjunction:${ACCENT};--amata-tn-axis:#000;--amata-tn-violet:${VIOLET};--amata-tn-star:#8A6500;
--amata-tn-star-name:#8A6500;--amata-tn-transit-band:#fff;--amata-tn-transit-ink:${VIOLET};
position:fixed!important;left:-30000px!important;top:0!important;width:605px!important;pointer-events:none!important;contain:layout style}
.amata-tn-pdfwheel .amata-tn-wheel{max-width:none!important;width:605px!important;height:auto!important}
.amata-tn-pdfwheel .amata-tn-wheel__aspect--trine,.amata-tn-pdfwheel .amata-tn-wheel__aspect--sextile{stroke-dasharray:9 6}
.amata-tn-pdfwheel .amata-tn-wheel__aspect--quincunx,.amata-tn-pdfwheel .amata-tn-wheel__aspect--semisextile,
.amata-tn-pdfwheel .amata-tn-wheel__aspect--semisquare,.amata-tn-pdfwheel .amata-tn-wheel__aspect--sesquiquadrate{stroke-dasharray:2 5}
.amata-tn-pdfwheel .amata-tn-wheel__transit-edge{stroke:${VIOLET};stroke-width:1.2}
.amata-tn-pdfwheel .amata-tn-wheel__transit-sign-line{stroke:#B7A9D8}
.amata-tn-pdfwheel .amata-tn-wheel__tick{stroke:${INK};stroke-opacity:.55}
.amata-tn-pdfwheel .amata-tn-wheel__tick--medium{stroke:${INK};stroke-opacity:.75}
.amata-tn-pdfwheel .amata-tn-wheel__tick--major{stroke:${INK};stroke-opacity:1}`;

/**
 * The wheel as vector: a clone of the print copy's SVG in an off-screen holder that carries the print palette,
 * so svg-to-pdfkit reads the same computed colours, strokes and dashes the browser print uses. Each text element
 * gets the one font that has all its characters (the wheel never mixes symbols and letters in one string).
 */
function prepareWheel(svg: SVGSVGElement): { holder: HTMLElement; svg: SVGSVGElement } {
  const holder = document.createElement('div');
  holder.className = 'amata-tn amata-tn-pdfwheel';
  holder.setAttribute('aria-hidden', 'true');
  const style = document.createElement('style');
  style.textContent = WHEEL_CSS;
  holder.appendChild(style);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.removeAttribute('class');
  clone.setAttribute('class', 'amata-tn-wheel');
  holder.appendChild(clone);
  document.body.appendChild(holder);
  try {
    styleWheelClone(clone);
  } catch (e) {
    holder.remove(); // a throw here must not leave the off-screen clone in the page
    throw e;
  }
  return { holder, svg: clone };
}

function styleWheelClone(clone: SVGSVGElement): void {
  for (const t of Array.from(clone.querySelectorAll('text, tspan'))) {
    // the deepest element that holds text directly
    const own = Array.from(t.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('');
    if (!own.trim()) continue;
    const clean = own.replace(VARIATION, '');
    if (clean !== own) Array.from(t.childNodes).forEach((n) => { if (n.nodeType === 3) n.textContent = (n.textContent ?? '').replace(VARIATION, ''); });
    const cs = getComputedStyle(t);
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const display = /DM Serif/i.test(cs.fontFamily);
    const face: Face = display ? 'dm' : weight >= 600 ? 'p600' : weight >= 500 ? 'p500' : 'p400';
    const cps = Array.from(clean).map((ch) => ch.codePointAt(0)!).filter((cp) => cp > 0x20);
    let fam: string | null = null;
    if (cps.every((cp) => TEXT_FACES[face].some((f) => covers(f, cp)))) {
      fam = familyOf(TEXT_FACES[face].find((f) => cps.every((cp) => covers(f, cp))) ?? TEXT_FACES[face][0]);
      (t as SVGElement).style.setProperty('font-weight', '400');
    } else {
      const k = WHEEL_CHAIN.find((f) => cps.every((cp) => covers(f, cp)));
      if (k) fam = familyOf(k);
      else cps.forEach((cp) => { if (!WHEEL_CHAIN.some((f) => covers(f, cp))) missing.add(String.fromCodePoint(cp)); });
      // the symbol file at 500 is "normal", at 600 "bold" (svg-to-pdfkit's own mapping)
      if (k !== WHEEL_CHAIN[0]) (t as SVGElement).style.setProperty('font-weight', '400');
    }
    if (fam) (t as SVGElement).style.setProperty('font-family', fam);
  }
  // The glyphs' halo (paint-order: stroke; a paper-coloured stroke drawn UNDER the fill, so a cusp line never
  // cuts a glyph): svg-to-pdfkit ignores paint-order and would draw the halo OVER the glyph, hiding it. So the
  // halo becomes its own copy, stroke only, placed just before the glyph, and the glyph loses its stroke.
  for (const t of Array.from(clone.querySelectorAll('text'))) {
    const cs = getComputedStyle(t);
    if (!/^stroke/.test(cs.paintOrder || '') || cs.stroke === 'none' || !(parseFloat(cs.strokeWidth) > 0)) continue;
    const halo = t.cloneNode(true) as SVGTextElement;
    halo.removeAttribute('class');
    for (const p of ['font-family', 'font-size', 'font-weight', 'letter-spacing']) halo.style.setProperty(p, cs.getPropertyValue(p));
    halo.style.setProperty('fill', 'none');
    halo.style.setProperty('stroke', cs.stroke);
    halo.style.setProperty('stroke-width', cs.strokeWidth);
    halo.style.setProperty('stroke-linejoin', cs.strokeLinejoin);
    halo.querySelectorAll('title').forEach((n) => n.remove());
    halo.querySelectorAll('tspan').forEach((s) => { (s as SVGElement).style.setProperty('fill', 'none'); (s as SVGElement).style.setProperty('stroke', cs.stroke); });
    t.before(halo);
    t.style.setProperty('stroke', 'none');
  }
}

function wheelPage(root: Element, wheel: SVGSVGElement | null): Record<string, unknown>[] {
  const p = q(root, '.tnp-first');
  if (!p) return [];
  const out: Record<string, unknown>[] = [];
  const head: Record<string, unknown>[] = [];
  head.push(para(txt(q(p, '.tnp-head__kicker')), { size: 7.5, lh: 1, face: 'p500', spacing: 0.2, upper: true, align: 'center', mb: mm(3.2) }));
  head.push(para(txt(q(p, '.tnp-head__name')), { size: 26, lh: 1.12, face: 'dm', align: 'center' }));
  head.push(para(txt(q(p, '.tnp-head__birth')), { size: 9.5, lh: 1.5, face: 'p400', align: 'center', mt: mm(2.6) }));
  head.push(para(txt(q(p, '.tnp-head__meta')), { size: 7.5, lh: 1.5, face: 'p400', align: 'center', color: MUTED, mt: mm(1) }));
  for (const n of qa(p, '.tnp-head__notice')) {
    head.push(para(txt(n), { size: 7.5, lh: 1.5, face: 'p400', align: 'center', color: MUTED, mt: mm(1), ml: mm(20), mr: mm(20) }));
  }
  head.push(accentRule((CONTENT_W - RULE_W) / 2, mm(4.4), mm(4.5)));
  out.push({ stack: head, unbreakable: true, pageBreak: 'before' });

  // centred in a 160 mm box (pdfmake places an svg node at the left edge: no margin, no alignment)
  if (wheel) out.push({ columns: [{ width: '*', text: '' }, { width: mm(160), svg: wheel }, { width: '*', text: '' }], columnGap: 0 });
  const cap = q(p, '.tnp-wheel__caption');
  if (cap) {
    const segs: Seg[] = Array.from(cap.childNodes).map((n) =>
      n.nodeType === 1 && (n as Element).tagName === 'B'
        ? { s: n.textContent ?? '', face: 'p600' as Face, color: VIOLET }
        : { s: n.textContent ?? '' });
    out.push(para(segs, { size: 7.5, lh: 1.5, face: 'p400', align: 'center', color: MUTED, mt: mm(1.5) }));
  }

  // element and quality distribution: two panels, rows label · bar · count · percent
  const panels = qa(p, '.tnp-dist__panel');
  if (panels.length) {
    const panelW = (CONTENT_W - GUTTER) / 2;
    const cols = panels.map((pn) => {
      const rows = qa(pn, '.tnp-dist__row').map((r) => {
        const track = q(r, '.tnp-dist__track svg');
        const pct = Math.max(0, Math.min(100, parseFloat(track?.getAttribute('width') ?? '0') || 0));
        const trackW = panelW - mm(20) - mm(6) - mm(9) - 3 * mm(2);
        return [
          para(txt(q(r, '.tnp-dist__label')), { size: 8.5, lh: 1.5, face: 'p400', noWrap: true }),
          { canvas: [
            { type: 'rect', x: 0, y: 6.375 - mm(1.1), w: (trackW * pct) / 100, h: mm(2.2), color: INK },
            { type: 'line', x1: 0, y1: 6.375 + mm(1.1) + HAIR / 2, x2: trackW, y2: 6.375 + mm(1.1) + HAIR / 2, lineWidth: HAIR, lineColor: INK },
          ] },
          para(txt(q(r, '.tnp-dist__value')), { size: 8.5, lh: 1.5, face: 'p600', align: 'right', noWrap: true }),
          para(txt(q(r, '.tnp-dist__percent')), { size: 7.5, lh: 1.5 * 8.5 / 7.5, face: 'p400', align: 'right', color: MUTED, noWrap: true }),
        ];
      });
      return {
        width: panelW,
        stack: [
          para(txt(q(pn, '.tnp-dist__heading')), { size: 6.5, lh: 1.2, face: 'p600', spacing: 0.12, upper: true, mb: mm(1.6) }),
          {
            table: {
              widths: [mm(20) - mm(2), '*', mm(6), mm(9)],
              body: rows,
            },
            layout: {
              hLineWidth: (i: number) => (i === 0 ? STRONG : HAIR),
              hLineColor: (i: number) => (i === 0 ? INK : SOFT),
              vLineWidth: () => 0,
              paddingLeft: (i: number) => (i === 0 ? 0 : mm(2)),
              paddingRight: () => 0,
              paddingTop: () => mm(1),
              paddingBottom: () => mm(1),
            },
          },
        ],
      };
    });
    out.push({ columns: cols, columnGap: GUTTER, margin: [0, mm(4.5), 0, 0], unbreakable: true });
  }
  const note = qa(p, ':scope > .tnp-note')[0];
  if (note) out.push(para(txt(note), { size: 7.5, lh: 1.5, face: 'p400', color: MUTED, mt: mm(2.6) }));
  return out;
}

/* ------------------------------------------------------------------------- */
/* 3. Data pages (spec §6)                                                    */
/* ------------------------------------------------------------------------- */

/** the cell parts the print copy writes: glyph span + name text (+ an R) */
function parts(cell: Element | null | undefined): { glyph: string; name: string; retro: boolean } {
  if (!cell) return { glyph: '', name: '', retro: false };
  const g = q(cell, '.tnp-glyph');
  let name = '';
  cell.childNodes.forEach((n) => { if (n.nodeType === 3) name += n.textContent ?? ''; });
  return { glyph: txt(g), name: name.replace(/\s+/g, ' ').trim(), retro: !!q(cell, '.tnp-retro') };
}

function sectionHead(sec: Element, id: string): Record<string, unknown> {
  const h = q(sec, '.tnp-h2');
  const stack: Record<string, unknown>[] = [accentRule(0, 0, mm(2.6))];
  stack.push(para(txt(q(h, '.tnp-section__title')), { size: 17, lh: 1.15, face: 'dm' }));
  const note = q(h, '.tnp-section__note');
  if (note && txt(note)) stack.push(para(txt(note), { size: 7.5, lh: 1.5, face: 'p400', color: MUTED, mt: mm(1.2) }));
  return { id, stack, margin: [0, 0, 0, mm(3)], unbreakable: true };
}

/* The browser print's measured row pitches (the LIVE 0.8.5 print, 2026-12-10, pdf-words.py): a positions-table
 * row is 18.09 pt from rule to rule, a transit/aspect row 14.25 pt. The CSS gives each row its padding and a
 * hairline; the rest is the line box the browser builds from Poppins and the taller symbol glyph beside it. */
const TABLE_LINE = 18.2 - 2 * mm(1.1) - HAIR;   // 11.66 pt: pdfmake sets these rows 0.2 pt tighter than the sum, so the target is 18.09 measured
const ROW_LINE = 14.24 - 2 * mm(0.55) - HAIR;   // 10.82 pt
const GLYPH_EM = 1.2;                           // .tnp-glyph: 1.2em, min-width 1.25em, lowered 0.08em

/** ascender/descender (per 1000) of a pdfmake family name */
function metricsOf(family: string): readonly [number, number] {
  if (family.startsWith('glyphs')) return METRICS['amata-tn-pdf-glyphs']!;
  for (const [key, fam] of Object.entries(FAMILY)) if (fam === family) return METRICS[key] ?? [1050, -350];
  return [1050, -350];
}

/**
 * One line of mixed runs (text, symbols, two-letter codes at their own sizes) in a CSS line box `line` pt tall,
 * the baseline where the browser puts the `size` pt Poppins text's. pdfmake makes a line as tall as its tallest
 * run and sets every run on the highest ascender: each run's own line height is held to the box, and the
 * baseline is moved with the cell's margins.
 */
function lineCell(inl: Inline[], size: number, line: number, o: { align?: string; color?: string; mr?: number; lower?: number } = {}): Record<string, unknown> {
  let maxAsc = 0;
  const text = inl.map((r) => {
    const fs = (r.fontSize as number | undefined) ?? size;
    const [asc, desc] = metricsOf(r.font);
    maxAsc = Math.max(maxAsc, (asc / 1000) * fs);
    return { ...r, lineHeight: line / (((asc - desc) / 1000) * fs) };
  });
  const base = (line - 1.4 * size) / 2 + 1.05 * size; // Poppins: 1050/−350
  const d = base - maxAsc + (o.lower ?? 0);
  return { text: text.length ? text : ' ', fontSize: size, color: o.color ?? INK, alignment: o.align ?? 'left', noWrap: true, margin: [0, d, o.mr ?? 0, -d] };
}

/** a one-line cell: the text on the row's baseline, in a line box `line` pt tall (the CSS line box of the row) */
function cellText(content: string | Inline[], size: number, line: number, o: Partial<TextOpts> = {}): Record<string, unknown> {
  if (typeof content !== 'string') return lineCell(content, size, line, { align: o.align, color: o.color, mr: o.mr });
  const p = para(content, { size, lh: line / size, face: 'p400', noWrap: true, ...o });
  const m = p.margin as number[];
  p.margin = [0, m[1], o.mr ?? 0, m[3]];
  return p;
}

/** the glyph of a row or a table cell (planet, sign, aspect), centred in its own column, lowered as CSS does */
function glyphCell(g: string, size: number, line: number, color = INK, em = GLYPH_EM, lower = 0.08): Record<string, unknown> {
  const fs = size * em;
  return lineCell(runs(g, 'p500', 500, { fontSize: fs }), size, line, { align: 'center', color, lower: lower * fs });
}

/** a point written as letters (AC, MC, DC, IC, Vx): wider than the glyph box, so the name moves right after it */
const isCode = (g: string): boolean => /[A-Za-z]/.test(g);

/**
 * The glyph and name cells of a planet or point: two cells (the glyph centred in its box), or, for a code,
 * one cell spanning both (code, its right margin, the name), as the browser's inline-block grows.
 */
function glyphAndName(g: string, name: Inline[], size: number, line: number, gapEm: number, mr: number): Record<string, unknown>[] {
  if (!isCode(g)) return [glyphCell(g, size, line), lineCell(name, size, line, { mr })];
  return [{ ...lineCell([...glyphLead(g, size, gapEm), ...name], size, line, { mr }), colSpan: 2 }, {}];
}

/** a glyph followed by a word, in one cell; the gap after the glyph (em of the glyph) set on its LAST character */
function glyphLead(g: string, size: number, gapEm: number, extra: Record<string, unknown> = {}): Inline[] {
  const r = runs(g, 'p500', 500, { fontSize: size * GLYPH_EM, ...extra });
  const last = r[r.length - 1];
  if (last && last.text.length) {
    const chars = Array.from(last.text);
    const tail = chars.pop()!;
    r.pop();
    if (chars.length) r.push({ ...last, text: chars.join('') });
    r.push({ ...last, text: tail, characterSpacing: gapEm * size * GLYPH_EM });
  }
  return r;
}

/* CSS automatic table layout: every column gets its widest content, and the space left over is shared in
 * proportion to those widths (what Chrome does with `width: 100%` and no fixed widths). */
function measure(s: string, size: number, weight = 400, spacingEm = 0): number {
  const w = textWidthPt(s, `${weight} ${size}pt Poppins`);
  return (w ?? s.length * size * 0.55) + spacingEm * size * Array.from(s).length;
}
function autoWidths(maxes: number[], avail: number): number[] {
  const sum = maxes.reduce((a, b) => a + b, 0) || 1;
  return maxes.map((m) => (sum >= avail ? (m * avail) / sum : m + ((avail - sum) * m) / sum));
}
const glyphBox = (size: number, marginEm: number): number => (1.25 + marginEm) * GLYPH_EM * size;

const tableLayout = (headRule = true): Record<string, unknown> => ({
  hLineWidth: (i: number) => (i === 0 ? 0 : i === 1 && headRule ? STRONG : HAIR),
  hLineColor: (i: number) => (i === 1 && headRule ? INK : SOFT),
  vLineWidth: () => 0,
  paddingLeft: () => 0,
  paddingRight: () => 0,
  paddingTop: (i: number) => (i === 0 ? 0 : mm(1.1)),
  paddingBottom: (i: number) => (i === 0 ? mm(1.5) : mm(1.1)),
});

function positionsTable(t: Element, avail: number): Record<string, unknown> {
  const caption = txt(q(t, 'caption'));
  const heads = qa(t, 'thead th').map((th) => txt(th));
  const size = 8;
  const PAD = mm(2);
  const rows = qa(t, 'tbody tr').map((tr) => {
    const tds = qa(tr, 'td');
    return { tds, pl: parts(tds[0]), na: !!tds[1]?.classList.contains('tnp-na'), sg: parts(tds[1]), deg: txt(tds[2]), house: txt(tds[3]), retro: !!q(tds[4], '.tnp-retro') };
  });
  const gb = glyphBox(size, 0.15);
  const headW = heads.map((h) => measure(h.toLocaleUpperCase('it-IT'), 6.5, 600, 0.1));
  const maxes = [
    Math.max(headW[0] ?? 0, ...rows.map((r) => (isCode(r.pl.glyph) ? measure(r.pl.glyph, size * GLYPH_EM, 500) + 0.15 * size * GLYPH_EM : gb) + measure(r.pl.name, size))) + PAD,
    Math.max(headW[1] ?? 0, ...rows.filter((r) => !r.na).map((r) => gb + measure(r.sg.name, size))) + PAD,
    Math.max(headW[2] ?? 0, ...rows.map((r) => measure(r.deg, size))) + PAD,
    Math.max(headW[3] ?? 0, ...rows.map((r) => measure(r.house, size))) + PAD,
    Math.max(headW[4] ?? 0, measure('R', size, 600)),
  ];
  const w = autoWidths(maxes, avail);
  const line = TABLE_LINE;
  const hline = 1.25 * 6.5;
  const head = heads.map((h, i) => cellText(h, 6.5, hline, { face: 'p600', spacing: 0.1, upper: true, align: i === 2 || i === 3 ? 'right' : i === 4 ? 'center' : 'left', mr: i < 4 ? PAD : 0 }));
  const body: Record<string, unknown>[][] = [[{ ...head[0], colSpan: 2 }, {}, head[1]!, head[2]!, head[3]!, head[4]!]];
  for (const r of rows) {
    const row: Record<string, unknown>[] = [...glyphAndName(r.pl.glyph, runs(r.pl.name, 'p400'), size, line, 0.15, PAD)];
    if (r.na) {
      row.push({ ...cellText(txt(r.tds[1]), size, line, { color: MUTED }), colSpan: 4, noWrap: false }, {}, {}, {});
    } else {
      row.push(cellText([...glyphLead(r.sg.glyph, size, 0.15 + 0.25 * 0.5 / 1.2), ...runs(r.sg.name, 'p400')], size, line, { mr: PAD }));
      row.push(cellText(r.deg, size, line, { align: 'right', mr: PAD }));
      row.push(cellText(r.house, size, line, { align: 'right', mr: PAD }));
      row.push(r.retro ? cellText('R', size, line, { face: 'p600', color: ACCENT_INK, align: 'center' }) : cellText('', size, line));
    }
    body.push(row);
  }
  return {
    stack: [
      para(caption, { size: 6.5, lh: 1.25, face: 'p600', spacing: 0.12, upper: true, mb: mm(1.8) }),
      { table: { headerRows: 1, dontBreakRows: true, widths: [gb, w[0]! - gb, w[1]!, w[2]!, w[3]!, w[4]!], body }, layout: tableLayout() },
    ],
  };
}

/* the two-column row lists (transits, aspects): rows as one-row tables, laid out in columns by rowFlow() */

const ROWS_SIZE = 8;
const ROW_PAD = mm(0.55);

interface RowSpec { id: string; group: boolean; cells: Record<string, unknown>[]; widths: number[] }

function rowNode(r: RowSpec): Record<string, unknown> {
  return {
    table: { widths: r.widths, body: [r.cells], dontBreakRows: true },
    layout: {
      hLineWidth: (i: number) => (i === 0 ? (r.group ? STRONG : 0) : HAIR),
      hLineColor: (i: number) => (i === 0 ? INK : SOFT),
      vLineWidth: () => 0,
      paddingLeft: () => 0,
      paddingRight: () => 0,
      paddingTop: () => ROW_PAD,
      paddingBottom: () => ROW_PAD,
    },
    // a group rule overlaps the previous row's hairline, as CSS's margin-top: -0.3pt does
    margin: [0, r.group ? -HAIR : 0, 0, 0],
  };
}
/** a row's height in the flow (pdfmake: top rule + padding + line + padding + hairline, plus its margin) */
const rowHeight = (r: RowSpec): number => ROW_LINE + 2 * ROW_PAD + HAIR + (r.group ? STRONG - HAIR : 0);

const GAP1 = mm(1); // the CSS grid's column-gap

function aspectRows(box: Element | null, prefix: string, colW: number): RowSpec[] {
  const g = glyphBox(ROWS_SIZE, 0.3);
  const nameW = (colW - mm(7) - mm(15) - 3 * GAP1) / 2;
  return qa(box, '.tnp-row--aspect').map((r, i) => {
    const sp = kids(r);
    const a = parts(sp[0]);
    const b = parts(sp[2]);
    const asp = sp[1];
    const hard = asp?.classList.contains('asp--hard');
    const num = sp[3];
    const dir = txt(q(num, '.dir'));
    let orb = '';
    num?.childNodes.forEach((n) => { if (n.nodeType === 3) orb += n.textContent ?? ''; });
    return {
      id: `${prefix}${i}`,
      group: r.classList.contains('tnp-row--group'),
      widths: [g, nameW - g + GAP1, mm(7) + GAP1, g, nameW - g + GAP1, mm(15) - mm(2.6), mm(2.6)],
      cells: [
        ...glyphAndName(a.glyph, runs(a.name, 'p400'), ROWS_SIZE, ROW_LINE, 0.3, GAP1),
        // .asp: 1.25em, line-height 1, on the baseline
        lineCell(runs(txt(asp), 'p400', 400, { fontSize: ROWS_SIZE * 1.25 }), ROWS_SIZE, ROW_LINE, { align: 'center', color: hard ? ACCENT_INK : INK, mr: GAP1 }),
        ...glyphAndName(b.glyph, runs(b.name, 'p400'), ROWS_SIZE, ROW_LINE, 0.3, GAP1),
        cellText(orb.trim(), ROWS_SIZE, ROW_LINE, { align: 'right' }),
        cellText(dir, ROWS_SIZE, ROW_LINE, { align: 'right', color: MUTED }),
      ],
    };
  });
}

function transitRows(box: Element | null, colW: number): RowSpec[] {
  const g = glyphBox(ROWS_SIZE, 0.3);
  const rest = colW - mm(14) - 2 * GAP1;
  const w1 = rest / 2.3;
  const w2 = rest - w1;
  return qa(box, '.tnp-row--transit').map((r, i) => {
    const sp = kids(r);
    const a = parts(sp[0]);
    const b = parts(sp[1]);
    const nameA: Inline[] = [...runs(a.name, 'p400')];
    if (a.retro) nameA.push(...runs(' R', 'p600', 400, { color: ACCENT_INK }));
    return {
      id: `tr${i}`,
      group: false,
      widths: [g, w1 - g + GAP1, g, w2 - g + GAP1, mm(14)],
      cells: [
        ...glyphAndName(a.glyph, nameA, ROWS_SIZE, ROW_LINE, 0.3, GAP1),
        ...glyphAndName(b.glyph, runs(b.name, 'p400'), ROWS_SIZE, ROW_LINE, 0.3, GAP1),
        cellText(txt(sp[2]), ROWS_SIZE, ROW_LINE, { align: 'right' }),
      ],
    };
  });
}

/** where the first row of a list would start: page number and top (pt from the page's top edge) */
interface ListStart { page: number; top: number }
/** what the probe passes learned, per list key ('tr', 'am', 'aa') */
type Probe = Map<string, ListStart & { breakHead?: boolean }>;

/**
 * A row list in two columns, as CSS columns lay it out on paper: from where the list starts, the left column
 * fills down to the page's bottom margin, then the right column, then the next page; the LAST page's share is
 * balanced between the two columns. Heights are exact (every row is one line), so the split is computed here
 * from the list's start, which a probe pass measured. Each page's share is a plain two-column block, with the
 * column rule between.
 */
function rowFlow(rows: RowSpec[], start: ListStart): Record<string, unknown>[] {
  if (!rows.length) return [];
  const colW = (CONTENT_W - GUTTER) / 2;
  const bottom = PAGE_H - M_BOTTOM - 0.5; // half a point of slack: never let pdfmake split a column itself
  /** from row `from`, how many rows fill one column `cap` pt tall: the index after the last that fits */
  const fill = (from: number, cap: number): number => {
    let h = 0;
    let k = from;
    while (k < rows.length && h + rowHeight(rows[k]!) <= cap) { h += rowHeight(rows[k]!); k++; }
    return k;
  };
  const pages: RowSpec[][][] = [];
  let i = 0;
  let top = start.top;
  let nextPage = false; // not one row fits under the heading: the list starts on the next page
  while (i < rows.length) {
    const cap = bottom - top;
    const k1 = fill(i, cap);
    if (k1 === i) {
      if (top === M_TOP) throw new Error('row taller than a page');
      if (!pages.length) nextPage = true;
      top = M_TOP;
      continue;
    }
    const k2 = fill(k1, cap);
    if (k2 >= rows.length) {
      // everything left fits on this page: balance it, the extra row in the first column (CSS columns)
      const rest = rows.slice(i);
      const n = Math.ceil(rest.length / 2);
      pages.push([rest.slice(0, n), rest.slice(n)]);
      break;
    }
    pages.push([rows.slice(i, k1), rows.slice(k1, k2)]);
    i = k2;
    top = M_TOP;
  }
  return pages.map(([left, right], k) => {
    const h = Math.max(left!.reduce((s, r) => s + rowHeight(r), 0), right!.reduce((s, r) => s + rowHeight(r), 0));
    return {
      stack: [
        // the column rule: a soft hairline in the middle of the gutter, as tall as the longer column (detached)
        ...(right!.length ? [{ canvas: [{ type: 'line', x1: colW + GUTTER / 2, y1: 0, x2: colW + GUTTER / 2, y2: h, lineWidth: HAIR, lineColor: SOFT }], relativePosition: { x: 0, y: 0 } }] : []),
        {
          columns: [
            { width: colW, stack: left!.map(rowNode) },
            { width: colW, stack: right!.map(rowNode) },
          ],
          columnGap: GUTTER,
        },
      ],
      pageBreak: k > 0 || nextPage ? 'before' : undefined,
    };
  });
}

/**
 * The data pages. `probe` holds what the probe passes learned about each row list's start; `until` (probe
 * passes only) names the list whose start is being measured: the content stops there with a marker node.
 */
function dataPages(root: Element, probe: Probe, until?: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const colW = (CONTENT_W - GUTTER) / 2;
  /** a list: its start marker when probing it, else its laid-out pages; false = stop here (probe) */
  const list = (key: string, rows: RowSpec[]): boolean => {
    if (until === key) { out.push({ id: `probe-${key}`, text: '.' }); return false; }
    const s = probe.get(key);
    if (s && rows.length) out.push(...rowFlow(rows, s));
    return true;
  };

  /* Posizioni (the section's 7 mm top margin stays after the page break, as in the browser print) */
  const pos = q(root, '.tnp-section--positions');
  if (pos) {
    const tableEls = qa(pos, '.tnp-tables > table');
    const tw = tableEls.length > 1 ? (CONTENT_W - GUTTER) / 2 : CONTENT_W;
    const tables = tableEls.map((t) => positionsTable(t, tw));
    const block: Record<string, unknown>[] = [sectionHead(pos, 'h-pos')];
    if (tables.length > 1) block.push({ columns: tables.map((t) => ({ width: tw, ...t })), columnGap: GUTTER });
    else if (tables[0]) block.push(tables[0]);
    const rn = q(pos, ':scope > .tnp-note');
    if (rn) block.push(para([{ s: 'R', face: 'p600', color: ACCENT_INK }, { s: txt(rn).replace(/^R/, '') }], { size: 7.5, lh: 1.5, face: 'p400', color: MUTED, mt: mm(2.6) }));
    out.push({ stack: block, pageBreak: 'before', margin: [0, mm(7), 0, 0] });
  }

  /* Transiti (only when on) */
  const tr = q(root, '.tnp-section--transits');
  if (tr) {
    const rows = transitRows(q(tr, '.tnp-rows'), colW);
    out.push({ ...sectionHead(tr, 'h-tr'), margin: [0, mm(7), 0, mm(3)], pageBreak: probe.get('tr')?.breakHead ? 'before' : undefined });
    if (!list('tr', rows)) return out;
  }

  /* Aspetti */
  const asp = q(root, '.tnp-section--aspects');
  if (asp) {
    const boxes = qa(asp, ':scope > .tnp-rows');
    const main = aspectRows(boxes[0], 'am', colW);
    const ast = boxes[1] ? aspectRows(boxes[1], 'aa', colW) : [];
    out.push({ ...sectionHead(asp, 'h-as'), margin: [0, mm(7), 0, mm(3)], pageBreak: probe.get('am')?.breakHead ? 'before' : undefined });
    const empty = q(asp, ':scope > .tnp-note');
    if (empty && !main.length) out.push(para(txt(empty), { size: 7.5, lh: 1.5, face: 'p400', color: MUTED }));
    if (main.length && !list('am', main)) return out;
    const sub = q(asp, '.tnp-rows__head');
    if (sub && ast.length) {
      out.push({ ...para(txt(sub), { size: 6.5, lh: 1.25, face: 'p600', spacing: 0.12, upper: true, mt: mm(4.5), mb: mm(1.8) }), pageBreak: probe.get('aa')?.breakHead ? 'before' : undefined });
      if (!list('aa', ast)) return out;
    }
    const lg = q(asp, '.tnp-legend');
    if (lg) {
      const segs: Seg[] = [];
      kids(lg).forEach((s, i) => {
        const g = q(s, '.asp');
        let label = '';
        s.childNodes.forEach((n) => { if (n.nodeType === 3) label += n.textContent ?? ''; });
        if (i) segs.push({ s: ' ', spacing: 0.75 }); // an em between items (the text font has no em space)
        if (g) segs.push({ s: txt(g) + ' ', color: INK, size: 7.5 * 1.15 });
        segs.push({ s: label.trim().replace(/ /g, ' ') });
      });
      out.push({ ...para(segs, { size: 7.5, lh: 1.6, face: 'p400', color: MUTED, mt: mm(3.6) }), unbreakable: true });
    }
  }

  /* Congiunzioni con Stelle Fisse: kept whole */
  const st = q(root, '.tnp-section--stars');
  if (st) {
    const block: Record<string, unknown>[] = [sectionHead(st, 'h-st')];
    const t = q(st, 'table');
    if (!t) {
      block.push(para(txt(q(st, ':scope > .tnp-note')), { size: 7.5, lh: 1.5, face: 'p400', color: MUTED }));
    } else {
      const size = 8.5;
      const PAD = mm(2);
      const line = 1.25 * size;
      const heads = qa(t, 'thead th').map((th) => txt(th));
      const rows = qa(t, 'tbody tr').map((r) => {
        const tds = qa(r, 'td');
        let posTxt = '';
        tds[1]?.childNodes.forEach((n) => { if (n.nodeType === 3) posTxt += n.textContent ?? ''; });
        return {
          name: txt(q(tds[0], '.tnp-star-name')), note: txt(q(tds[0], '.tnp-star-note')),
          pos: posTxt.trim(), posG: txt(q(tds[1], '.tnp-glyph')), a3: parts(tds[2]), a4: parts(tds[3]), orb: txt(tds[4]),
        };
      });
      const gb = glyphBox(size, 0.3);
      const headW = heads.map((h) => measure(h.toLocaleUpperCase('it-IT'), 6.5, 600, 0.1));
      const maxes = [
        Math.max(headW[0] ?? 0, ...rows.map((r) => Math.max(measure(r.name, size, 600), measure(r.note, 6.5)))) + PAD,
        Math.max(headW[1] ?? 0, ...rows.map((r) => measure(r.pos + ' ', size) + gb)) + PAD,
        Math.max(headW[2] ?? 0, ...rows.map((r) => gb + measure(r.a3.name, size))) + PAD,
        Math.max(headW[3] ?? 0, ...rows.map((r) => gb + measure(r.a4.name, size))) + PAD,
        Math.max(headW[4] ?? 0, ...rows.map((r) => measure(r.orb, size))),
      ];
      const w = autoWidths(maxes, CONTENT_W);
      const body: Record<string, unknown>[][] = [heads.map((h, i) => cellText(h, 6.5, 1.25 * 6.5, { face: 'p600', spacing: 0.1, upper: true, align: i === 4 ? 'right' : 'left', mr: i < 4 ? PAD : 0 }))];
      for (const r of rows) {
        const first: Record<string, unknown>[] = [cellText(r.name, size, line, { face: 'p600', mr: PAD, noWrap: false })];
        if (r.note) first.push(para(r.note, { size: 6.5, lh: 1.25, face: 'p400', color: MUTED, mt: mm(0.4), mr: PAD }));
        body.push([
          { stack: first },
          cellText([...runs(r.pos + ' ', 'p400'), ...runs(r.posG, 'p500', 500, { fontSize: size * GLYPH_EM })], size, line, { mr: PAD }),
          cellText([...glyphLead(r.a3.glyph, size, isCode(r.a3.glyph) ? 0.3 : 0.55), ...runs(r.a3.name, 'p400')], size, line, { mr: PAD }),
          cellText([...glyphLead(r.a4.glyph, size, isCode(r.a4.glyph) ? 0.3 : 0.55), ...runs(r.a4.name, 'p400')], size, line, { mr: PAD }),
          cellText(r.orb, size, line, { align: 'right' }),
        ]);
      }
      block.push({ table: { headerRows: 1, dontBreakRows: true, widths: w, body }, layout: tableLayout() });
    }
    out.push({ stack: block, unbreakable: true, margin: [0, mm(7), 0, 0] });
  }
  return out;
}

/* ------------------------------------------------------------------------- */
/* 4. "Le spiegazioni di Amata" (spec §7)                                     */
/* ------------------------------------------------------------------------- */

const BODY = 10;
const BODY_LH = 1.5;
const TEXT_COL = CONTENT_W - MARGIN_COL; // 142 mm

/** her inline markup as runs: strong/b = 600, em/i = 500 (no italic file: never a slanted fake) */
function inlineRuns(n: Node, face: Face, out: Inline[]): void {
  n.childNodes.forEach((c) => {
    if (c.nodeType === 3) {
      const s = (c.textContent ?? '').replace(/\s+/g, ' ');
      if (s) out.push(...runs(s, face));
      return;
    }
    if (c.nodeType !== 1) return;
    const tag = (c as Element).tagName;
    if (tag === 'BR') { out.push({ text: '\n', font: familyOf(TEXT_FACES[face][0]) }); return; }
    const f: Face = tag === 'STRONG' || tag === 'B' ? 'p600' : (tag === 'EM' || tag === 'I') && face === 'p400' ? 'p500' : face;
    inlineRuns(c, f, out);
  });
}

function trimRuns(r: Inline[]): Inline[] {
  while (r.length && !r[0]!.text.trim()) r.shift();
  while (r.length && !r[r.length - 1]!.text.trim()) r.pop();
  if (r.length) {
    r[0] = { ...r[0]!, text: r[0]!.text.replace(/^\s+/, '') };
    const l = r.length - 1;
    r[l] = { ...r[l]!, text: r[l]!.text.replace(/\s+$/, '') };
  }
  return r;
}

function bodyPara(r: Inline[], mb = mm(1.5)): Record<string, unknown> {
  const p = para(' ', { size: BODY, lh: BODY_LH, face: 'p400', mb });
  p.text = r;
  return p;
}

/**
 * her lists: two balanced columns, a small solid orange dot, never split. Margins as the browser print lays them:
 * the list's 0.6 mm top margin collapses into the 1.5 mm under the paragraph or label before it (so none here),
 * and the last item of each column has no 0.7 mm under it (the column ends there), only the list's own 2.2 mm.
 */
const LIST_MB = mm(2.2);
function listBlock(list: Element): Record<string, unknown> {
  const all = qa(list, ':scope > li');
  const n = Math.ceil(all.length / 2);
  const items = all.map((li, i) => {
    const r: Inline[] = [];
    inlineRuns(li, 'p400', r);
    const t = bodyPara(trimRuns(r), 0);
    const dotY = 0.6 * BODY + mm(0.65);
    return {
      columns: [
        { width: mm(3.6), canvas: [{ type: 'ellipse', x: mm(0.4) + mm(0.65), y: dotY, r1: mm(0.65), r2: mm(0.65), color: ACCENT }] },
        { width: '*', ...t },
      ],
      columnGap: 0,
      margin: [0, 0, 0, i === n - 1 || i === all.length - 1 ? 0 : mm(0.7)],
    };
  });
  return {
    columns: [{ width: '*', stack: items.slice(0, n) }, { width: '*', stack: items.slice(n) }],
    columnGap: mm(8),
    margin: [0, 0, 0, LIST_MB],
    unbreakable: true,
  };
}

/** a passage's blocks: paragraphs and lists, in order (loose text becomes a paragraph) */
function passageBlocks(body: Element | null): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  if (!body) return out;
  let loose: Inline[] = [];
  const flush = (): void => { const r = trimRuns(loose); if (r.length) out.push(bodyPara(r)); loose = []; };
  body.childNodes.forEach((c) => {
    if (c.nodeType === 3) { inlineRuns({ childNodes: [c] } as unknown as Node, 'p400', loose); return; }
    if (c.nodeType !== 1) return;
    const tag = (c as Element).tagName;
    if (tag === 'P') { flush(); const r: Inline[] = []; inlineRuns(c, 'p400', r); const t = trimRuns(r); if (t.length) out.push(bodyPara(t)); }
    else if (tag === 'UL' || tag === 'OL') { flush(); out.push(listBlock(c as Element)); }
    else if (tag === 'BR') flush();
    else inlineRuns({ childNodes: [c] } as unknown as Node, 'p400', loose);
  });
  flush();
  return out;
}

/**
 * One passage, with the print's page-break rules: the label never leaves its first block (and that block
 * travels with whatever is put in front of it: the placement heading), and the source line never starts a page
 * (it travels with the last block). Paragraphs in between may break.
 */
function passage(el: Element, lead: Record<string, unknown>[], figure: Record<string, unknown> | null, mt = 0): Record<string, unknown>[] {
  const label = para(txt(q(el, '.tnp-passage__label')), { size: 6.5, lh: 1.2, face: 'p600', spacing: 0.14, upper: true, color: ACCENT_INK, mb: mm(1.5) });
  const blocks = passageBlocks(q(el, '.tnp-passage__body'));
  // the source's 1.6 mm collapses with the margin under the last block (a paragraph's 1.5 mm, a list's 2.2 mm)
  const lastMb = (blocks[blocks.length - 1] as { columns?: unknown } | undefined)?.columns ? LIST_MB : mm(1.5);
  const source = para(txt(q(el, '.tnp-passage__source')), { size: 7.5, lh: 1.5, face: 'p400', color: MUTED, mt: Math.max(0, mm(1.6) - lastMb) });
  const head: Record<string, unknown>[] = [...lead];
  if (figure) head.push(figure);
  head.push(label);
  if (blocks.length <= 1) {
    if (blocks[0]) head.push(blocks[0]);
    head.push(source);
    return [{ stack: head, unbreakable: true, margin: [0, mt, 0, 0] }];
  }
  head.push(blocks[0]!);
  const out: Record<string, unknown>[] = [{ stack: head, unbreakable: true, margin: [0, mt, 0, 0] }];
  for (let i = 1; i < blocks.length - 1; i++) out.push(blocks[i]!);
  out.push({ stack: [blocks[blocks.length - 1]!, source], unbreakable: true });
  return out;
}

async function figureNode(img: HTMLImageElement | null, topMm: number): Promise<Record<string, unknown> | null> {
  if (!img) return null;
  const b = imgBox(img);
  const w = Math.min(b.w, 30);
  const src = await raster(img, w, WHITE);
  return { image: src, width: mm(w), relativePosition: { x: -MARGIN_COL, y: mm(topMm) } };
}

/**
 * The readings. `noRule` = the placements (by index) whose separator would open a page: the browser print starts
 * such a page with the heading, so the PDF drops the hairline and its 7 + 7 mm there and starts the placement on
 * the new page itself. makePdf learns the set in probe passes; each separator carries the id `rule-<index>`.
 */
async function readings(root: Element, noRule: ReadonlySet<number> = new Set()): Promise<Record<string, unknown>[]> {
  const sec = q(root, '.tnp-section--readings');
  if (!sec) return [];
  const out: Record<string, unknown>[] = [];
  const op = q(sec, '.tnp-opener');
  const opener: Record<string, unknown>[] = [
    para(txt(q(op, '.tnp-kicker')), { size: 7.5, lh: 1, face: 'p500', spacing: 0.2, upper: true, align: 'center', mb: mm(3.2) }),
    para(txt(q(op, '.tnp-section__title')), { size: 26, lh: 1.12, face: 'dm', align: 'center' }),
    accentRule((CONTENT_W - RULE_W) / 2, mm(4.4), 0),
  ];
  const side = (CONTENT_W - mm(128)) / 2;
  const intro = q(op, '.tnp-section__intro');
  if (intro) opener.push(para(txt(intro), { size: 11.5, lh: 1.55, face: 'p400', align: 'center', mt: mm(4.4), ml: side, mr: side }));
  const note = q(op, '.tnp-section__note');
  if (note) opener.push(para(txt(note), { size: 7.5, lh: 1.5, face: 'p400', align: 'center', color: MUTED, mt: mm(2), ml: side, mr: side }));
  out.push({ stack: opener, margin: [0, 0, 0, mm(10)], pageBreak: 'before', unbreakable: true });

  let index = -1;
  for (const art of qa(sec, '.tnp-placement')) {
    index++;
    const first = art.classList.contains('tnp-placement--first');
    const same = art.classList.contains('tnp-placement--same');
    const opensPage = !first && noRule.has(index);
    const lead: Record<string, unknown>[] = [];
    // 0.8.9: the sub-heading before the conjunction readings (.tnp-h2.tnp-readings__group, Print.ts): the data
    // pages' section heading (accent rule + 17 pt display title, as sectionHead) in the text column, 10 mm above
    // (gap-xl), 3 mm below; it travels with the reading it opens (that reading is a "first": no separator)
    const group = art.previousElementSibling;
    if (group && group.classList.contains('tnp-readings__group')) {
      lead.push({
        stack: [accentRule(0, 0, mm(2.6)), para(txt(q(group, '.tnp-section__title')), { size: 17, lh: 1.15, face: 'dm' })],
        margin: [0, mm(10), 0, mm(3)],
      });
    }
    if (!first && !opensPage) {
      lead.push({ ...hairline(same ? 0 : -MARGIN_COL, TEXT_COL), id: `rule-${index}`, margin: [0, mm(7), 0, mm(7)] });
    }
    const fig = await figureNode(q(art, ':scope > .tnp-placement__fig img') as HTMLImageElement | null, 1);
    const h = q(art, '.tnp-placement__title');
    const segs: Seg[] = [];
    const g = q(h, '.tnp-placement__glyph');
    if (g) {
      // the gap after the glyph is a margin in CSS: spacing on its last character only (a code like Vx stays whole)
      const chars = Array.from(txt(g));
      const last = chars.pop() ?? '';
      if (chars.length) segs.push({ s: chars.join(''), face: 'p500', gw: 500, color: ACCENT_INK, size: 15 * 0.95 });
      // a symbol sits centred in a 1.1em box with 0.35em after it (measured on the live print: 0.27em before the
      // glyph, 0.68em after); a code is wider than the box: only the margin after it
      segs.push({ s: last, face: 'p500', gw: 500, color: ACCENT_INK, size: 15 * 0.95, spacing: isCode(txt(g)) ? 0.35 : 0.68 });
    }
    const name = txt(q(h, '.tnp-placement__name'));
    const house = q(h, '.tnp-placement__house');
    if (house) {
      // .tnp-placement__sep: the dot with a 0.32em margin each side and no word spaces (Print.ts): the left
      // margin rides on the name's last letter, the right one on the dot
      const nc = Array.from(name);
      const tail = nc.pop() ?? '';
      segs.push({ s: nc.join('') }, { s: tail, spacing: 0.32 }, { s: '·', color: ACCENT_INK, spacing: 0.32 });
      segs.push({ s: txt(house) });
    } else segs.push({ s: name });
    // 3.2 mm in the CSS; the browser's line box here is ~0.4 mm taller (the symbol glyph's own metrics): measured
    const ph = para(segs, { size: 15, lh: 1.2, face: 'dm', mb: mm(3.6) });
    // the symbol's centring pad before it (a leading space would be cut by pdfmake at the line start)
    if (g && !isCode(txt(g))) (ph.margin as number[])[0] = 0.27 * 15 * 0.95;
    lead.push(ph);
    const pn = q(art, ':scope > .tnp-placement__note');
    if (pn) lead.push(para(txt(pn), { size: 7.5, lh: 1.5, face: 'p400', color: MUTED, mt: -mm(1.2), mb: mm(3.2) }));

    const items: Record<string, unknown>[] = [];
    const ps = qa(art, ':scope > .tnp-passage');
    for (let i = 0; i < ps.length; i++) {
      const pe = ps[i]!;
      const own = await figureNode(q(pe, '.tnp-passage__fig img') as HTMLImageElement | null, 1);
      // passage + passage: 4.5 mm (a margin, never an empty text node: that would add a whole line)
      const before: Record<string, unknown>[] = i === 0 ? [...lead, ...(fig ? [fig] : [])] : [];
      items.push(...passage(pe, before, own, i === 0 ? 0 : mm(4.5)));
    }
    if (!ps.length) items.push({ stack: [...lead, ...(fig ? [fig] : [])], unbreakable: true });
    out.push({ stack: items, margin: [MARGIN_COL, 0, 0, 0], ...(opensPage ? { pageBreak: 'before' } : {}) });
  }
  return out;
}

/* ------------------------------------------------------------------------- */
/* 5. Back page (spec §8)                                                     */
/* ------------------------------------------------------------------------- */

async function backPage(root: Element): Promise<Record<string, unknown>[]> {
  const b = q(root, '.tnp-back');
  if (!b) return [];
  const out: Record<string, unknown>[] = [{ text: '', pageBreak: 'before' }];
  const X = mm(28);
  const W = mm(154);
  const side = (W - mm(128)) / 2;
  const top: Record<string, unknown>[] = [];
  const k = q(b, '.tnp-back__kicker');
  if (k) top.push(para(txt(k), { size: 7.5, lh: 1, face: 'p500', spacing: 0.2, upper: true, align: 'center', mb: mm(5) }));
  const title = balance(txt(q(b, '.tnp-back__title')).replace(/ /g, ' '), '400 30pt "DM Serif Display"', mm(128));
  top.push(para(title, { size: 30, lh: 1.12, face: 'dm', align: 'center', ml: side, mr: side }));
  top.push(accentRule((W - RULE_W) / 2, mm(6.5), mm(6.5)));
  const intro = q(b, '.tnp-back__intro');
  if (intro) top.push(para(txt(intro), { size: 11.5, lh: 1.6, face: 'p400', align: 'center', ml: (W - mm(132)) / 2, mr: (W - mm(132)) / 2 }));
  out.push({ absolutePosition: { x: X, y: mm(34) }, columns: [{ width: W, stack: top }] });

  const img = q(b, '.tnp-back__fig img.tnp-fig') as HTMLImageElement | null;
  if (img) {
    const bx = imgBox(img);
    const h = 40;
    const w = (h * bx.w) / bx.h || 40;
    const src = await raster(img, w, WHITE);
    out.push({ absolutePosition: { x: (PAGE_W - mm(w)) / 2, y: mm(137 + 18 - h / 2) }, image: src, width: mm(w), height: mm(h) });
  } else {
    const g = q(b, '.tnp-fallback-glyph');
    if (g) out.push(fallbackGlyph(txt(g), 32, 0, PAGE_W, 137, 36));
  }

  const bandTop = mm(297 - 116);
  out.push({ absolutePosition: { x: 0, y: bandTop }, canvas: [{ type: 'rect', x: 0, y: 0, w: PAGE_W, h: PAGE_H - bandTop, color: INK }] });
  const gx = mm(24);
  const gw = mm(162);
  const qrW = mm(46);
  const leftW = gw - qrW - mm(14);
  const offers: Record<string, unknown>[] = [];
  qa(b, '.tnp-back__offer').forEach((o, i) => {
    const consult = o.classList.contains('tnp-back__offer--consult');
    const st: Record<string, unknown>[] = [];
    const t = q(o, '.tnp-back__offer-title');
    if (t) st.push(para(txt(t), { size: 7, lh: 1, face: 'p500', spacing: 0.2, upper: true, color: WHITE, mb: mm(2.6) }));
    const p = q(o, '.tnp-back__offer-text');
    let own = '';
    p?.childNodes.forEach((n) => { if (n.nodeType === 3) own += n.textContent ?? ''; });
    if (own.trim()) st.push(para(own.trim(), { size: 10.5, lh: 1.5, face: 'p400', color: WHITE }));
    const act = q(p, '.tnp-back__offer-action');
    if (act) {
      st.push(consult
        ? para(txt(act), { size: 23, lh: 1.15, face: 'dm', spacing: 0.01, color: WHITE, mt: mm(1.6), noWrap: true })
        : para(txt(act), { size: 10.5, lh: 1.5, face: 'p600', color: WHITE, mt: mm(0.8) }));
    }
    offers.push({ stack: st, margin: [0, i ? mm(7) : 0, 0, 0] });
  });
  const qr = q(b, '.tnp-back__qr-code');
  const qrStack: Record<string, unknown>[] = [];
  if (qr) {
    const svg = qr.cloneNode(true) as SVGSVGElement;
    svg.removeAttribute('class');
    svg.querySelectorAll('rect').forEach((r) => { r.removeAttribute('class'); r.setAttribute('fill', '#ffffff'); });
    svg.querySelectorAll('path').forEach((p) => p.setAttribute('fill', INK));
    qrStack.push({ svg: new XMLSerializer().serializeToString(svg), width: qrW, height: qrW });
  }
  const cap = q(b, '.tnp-back__qr-caption');
  if (cap) qrStack.push(para(balance(txt(cap), '400 7.5pt Poppins', qrW), { size: 7.5, lh: 1.45, face: 'p400', align: 'center', color: WHITE, mt: mm(2.6) }));
  out.push({
    absolutePosition: { x: gx, y: bandTop + mm(17) },
    columns: [{ width: leftW, stack: offers }, { width: qrW, stack: qrStack }],
    columnGap: mm(14),
  });
  // closing, 17 mm from the foot: rule, 6 mm, the brand (9 pt, line-height 1). The brand's line ends below the
  // page's bottom margin, where pdfmake would move an absolutely placed block to a new page: footer() draws it.
  out.push({ absolutePosition: { x: (PAGE_W - RULE_W) / 2, y: BACK_BRAND_TOP - mm(6) - RULE_WEIGHT }, canvas: [{ type: 'line', x1: 0, y1: RULE_WEIGHT / 2, x2: RULE_W, y2: RULE_WEIGHT / 2, lineWidth: RULE_WEIGHT, lineColor: ACCENT }] });
  return out;
}

/** the back page's closing brand: its top, pt from the page's top */
const BACK_BRAND_TOP = mm(297 - 17) - 9;

/** the back page's brand, set in the footer band (which starts at the bottom margin), at BACK_BRAND_TOP */
function backBrand(text: string): Record<string, unknown> {
  const p = para(text, { size: 9, lh: 1, face: 'p500', spacing: 0.1, color: WHITE, align: 'center', noWrap: true });
  const [, d] = p.margin as number[];
  p.margin = [0, BACK_BRAND_TOP - (PAGE_H - M_BOTTOM) + (d ?? 0), 0, 0];
  return p;
}

/* ------------------------------------------------------------------------- */
/* The document                                                               */
/* ------------------------------------------------------------------------- */

function footer(hasBack: boolean, site: string, brand: string) {
  return (page: number, pages: number): Record<string, unknown> | null => {
    if (hasBack && page === pages) return brand ? backBrand(brand) : null;
    if (page === 1) return null;
    const center = para(site, { size: 6.5, lh: 1, face: 'p500', spacing: 0.1, align: 'center', noWrap: true });
    center.margin = [0, 0, 0, 0];
    const num = para(String(page), { size: 7, lh: 1, face: 'p500', align: 'right', noWrap: true });
    num.margin = [0, -0.5, 0, 0];
    return {
      margin: [M_LEFT, mm(6), M_RIGHT, 0],
      columns: [{ width: '*', text: '' }, { width: 'auto', ...center }, { width: '*', ...num }],
    };
  };
}

function baseDoc(fontsDefault: string, content: Record<string, unknown>[], extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    pageSize: { width: PAGE_W, height: PAGE_H },
    pageMargins: [M_LEFT, M_TOP, M_RIGHT, M_BOTTOM],
    defaultStyle: { font: fontsDefault, fontSize: 10, color: INK },
    content,
    ...extra,
  };
}

class ProbeDone extends Error {}

/** Lay `content` out (no file is written) and answer where the node `id` starts: page and top, pt. */
async function probeStart(font: string, content: Record<string, unknown>[], id: string): Promise<ListStart | null> {
  let found = null as ListStart | null;
  try {
    await pdfMake.createPdf(baseDoc(font, content, {
      pageBreakBefore: (n: { id?: string; startPosition?: { pageNumber: number; top: number } }) => {
        if (n.id === id && n.startPosition) {
          found = { page: n.startPosition.pageNumber, top: n.startPosition.top };
          throw new ProbeDone();
        }
        return false;
      },
    })).getBlob();
  } catch (e) {
    if (!(e instanceof ProbeDone) && !(e as Error | undefined)?.message?.includes('ProbeDone')) throw e;
  }
  return found;
}

/**
 * Lay the readings out alone (they always start on a new page, so nothing before them moves them) and answer the
 * first placement, in order, whose separator lands at the top of a page; null when none does.
 */
async function ruleOpeningPage(font: string, content: Record<string, unknown>[]): Promise<number | null> {
  let found = null as number | null;
  try {
    await pdfMake.createPdf(baseDoc(font, [...content, { id: 'rules-end', text: '.' }], {
      pageBreakBefore: (n: { id?: string; startPosition?: { pageNumber: number; top: number } }) => {
        if (n.id === 'rules-end') throw new ProbeDone();
        const m = /^rule-(\d+)$/.exec(n.id ?? '');
        // the hairline sits under its 7 mm margin: at the page's top margin + 7 mm it opens the page
        if (m && n.startPosition && Math.abs(n.startPosition.top - (M_TOP + mm(7))) < 1) {
          found = Number(m[1]);
          throw new ProbeDone();
        }
        return false;
      },
    })).getBlob();
  } catch (e) {
    if (!(e instanceof ProbeDone) && !(e as Error | undefined)?.message?.includes('ProbeDone')) throw e;
  }
  return found;
}

/** Build the PDF from the print copy. Resolves to the file; rejects if fonts, pictures or the engine fail. */
export async function makePdf(root: HTMLElement, env: PdfEnv): Promise<Blob> {
  const mark = env.mark ?? ((): void => undefined);
  pdfMake.setUrlAccessPolicy(() => false); // nothing is fetched by the engine: fonts and pictures arrive as bytes
  pdfMake.setUrlResourceCaching(false);
  const fonts = await loadFonts(env);
  pdfMake.setFonts(fonts);
  mark('fonts');
  if (document.fonts && typeof document.fonts.load === 'function') {
    // the canvas measures (balanced titles) need the faces the print copy uses
    await Promise.race([
      Promise.all(['400 30pt "DM Serif Display"', '400 10pt Poppins'].map((f) => document.fonts.load(f).catch(() => undefined))),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
  }
  const P400 = familyOf(TEXT_FACES.p400[0]);
  const site = txt(q(root, '.tnp-cover__brand')) || 'amatagioviale.it';

  // probe passes: the data pages alone, up to each two-column list in turn, to learn where the list starts
  // (rowFlow then splits it between the columns and pages as the browser's CSS columns do)
  const placed: Probe = new Map();
  for (const key of ['tr', 'am', 'aa']) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const content = dataPages(root, placed, key);
      const id = `probe-${key}`;
      if ((content[content.length - 1] as { id?: string } | undefined)?.id !== id) break; // no such list
      const at = await probeStart(P400, content, id);
      if (!at) break;
      // CSS keeps a heading with its first row (break-after: avoid): if no row fits under it, it moves on
      const roomy = PAGE_H - M_BOTTOM - at.top >= ROW_LINE + 2 * ROW_PAD + STRONG + 0.5;
      if (roomy || attempt === 1) { placed.set(key, { ...at, breakHead: attempt === 1 }); break; }
      placed.set(key, { ...at, breakHead: true });
    }
  }
  mark('probe');

  // pass 2: the whole booklet
  const svgEl = q(root, '.tnp-wheel__svg') as SVGSVGElement | null;
  const wheel = svgEl ? prepareWheel(svgEl) : null;
  try {
    const content: Record<string, unknown>[] = [];
    content.push(...(await cover(root)));
    content.push(...wheelPage(root, wheel ? wheel.svg : null));
    content.push(...dataPages(root, placed));
    // probe passes for the readings: drop, one at a time in order, each separator that would open a page (every
    // one before it is then final); at most one pass per placement
    const noRule = new Set<number>();
    if (q(root, '.tnp-section--readings')) {
      for (let pass = 0; pass <= qa(root, '.tnp-section--readings .tnp-placement').length; pass++) {
        const k = await ruleOpeningPage(P400, await readings(root, noRule));
        if (k === null || noRule.has(k)) break;
        noRule.add(k);
      }
      mark('probe-rules');
    }
    content.push(...(await readings(root, noRule)));
    const back = await backPage(root);
    content.push(...back);
    mark('layout-input');
    const title = txt(q(root, '.tnp-cover__name'));
    const blob = await pdfMake.createPdf(baseDoc(P400, content, {
      footer: footer(back.length > 0, site, txt(q(root, '.tnp-back .tnp-back__close .tnp-brand'))),
      info: {
        title: `Tema natale · ${title}`,
        author: 'Amata Gioviale',
        subject: 'Tema natale',
        creator: site,
        producer: site,
      },
      language: 'it-IT',
      compress: true,
    })).getBlob();
    mark('pdf');
    if (missing.size) console.warn('[amata-tn] pdf: characters with no font:', Array.from(missing).map((c) => 'U+' + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')).join(' '));
    return blob;
  } finally {
    if (wheel) wheel.holder.remove();
  }
}

/** For the test harness: characters no PDF font had in the last build. */
export function missingGlyphs(): string[] { return Array.from(missing); }
