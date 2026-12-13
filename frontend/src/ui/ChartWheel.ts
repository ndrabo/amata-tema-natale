import type { BodyKey, Chart, FixedStarPosition, Position, TransitSet } from '../calc/types';
import { bodyMeta } from '../data/planets';
import { SIGNS } from '../data/signs';
import { textGlyph } from '../data/format';

const SVG_NS = 'http://www.w3.org/2000/svg';

const VIEWBOX = 1160;
const CENTER = VIEWBOX / 2;

/* Radial layout, outside → in.
 *
 * No numbers on the wheel (Amata, "togliamo i gradi"): the exact degrees live in
 * the positions table. Outside the wheel: the four angle codes and the names of
 * fixed stars conjunct a planet or an angle. The 1° scale sits on the INNER edge of
 * the zodiac band (point 10a); the planet band holds up to four glyph levels so
 * conjunct planets stack toward the centre (point 3); the house numbers ring the
 * aspect field. */
const R_STAR_TICK     = 503;  // where 0.5.3's outer star tick ended; still the reference for ring 0 of the star names, so their layout is unchanged
const R_OUTER         = 496;
const R_SIGN_GLYPH    = 470;
const R_TICK_MAJOR    = 454;  // tick OUTER ends — every tick starts at R_SIGN_INNER
const R_TICK_MEDIUM   = 447;
const R_TICK_MINOR    = 442;
const R_SIGN_INNER    = 434;
/** Glyph radii, outermost first, 32 units apart. */
export const PLANET_LEVELS: readonly number[] = [412, 380, 348, 316];
const R_HOUSE_OUTER   = 300;
/* 0.5.4 (Round 4): the planet and star degree marks sit on the 1° scale, at the
 * zodiac band's inner edge (R_SIGN_INNER) — the planet mark in orange pointing IN,
 * toward its glyph; the star mark in gold pointing OUT, toward its name. They meet
 * the scale from opposite sides, so they can never overlap each other. */
/** A star tick runs from just outside the scale's base to below every sign glyph's
 * paper disc (the lowest, Capricorn's, starts at r 449.2). */
const R_STAR_MARK_IN  = 435;
const R_STAR_MARK_OUT = 447;
const R_HOUSE_NUMBER  = 281;
const R_ASPECT        = 262;
/** Radial legs of the conjunction bracket, inward from the aspect circle; nested
 * brackets step CONJ_NEST further in so neighbouring brackets never fuse. */
const CONJ_LEG        = 13;
const CONJ_NEST       = 10;

/** Only the ten planets draw aspect lines (Amata, point 11). Chiron, Lilith, the
 * Node, Part of Fortune, the Vertex and the angles keep their aspects in the TABLE,
 * but never draw on the wheel. */
export const LINE_BODIES: ReadonlySet<BodyKey> = new Set<BodyKey>([
  'sun', 'moon', 'mercury', 'venus', 'mars',
  'jupiter', 'saturn', 'uranus', 'neptune', 'pluto',
]);

/** Everything that gets a mark in the planet band. The angles are the axis lines
 * themselves; the South Node no longer exists in the chart (points 7-8). */
const WHEEL_BODIES_EXCLUDED: ReadonlySet<BodyKey> = new Set<BodyKey>(['asc', 'mc', 'dc', 'ic', 'south_node']);

/* ------------------------------------------------------------------------- */
/* Glyph ink                                                                  */
/* ------------------------------------------------------------------------- */

/**
 * INK box of every glyph the wheel draws, measured on the fonts the PLUGIN SHIPS at the size the
 * stylesheet gives it (scripts/render-gate/amata-tn-glyph-ink-070.probe.js; raw numbers in the 0.7.0
 * deliverable, verify/ink-r2/): extent left / right / up / down of the anchor of a <text
 * text-anchor="middle" dominant-baseline="central">, in viewBox units.
 *
 * 0.7.0 round 2 (owner): the planets, signs, nodes, Chiron, Lilith and Ceres-Vesta are now drawn by the
 * bundled "Amata TN Symbols" (a Noto Sans Symbols subset; Part of Fortune from a Noto Sans Math subset),
 * the Sun, ★, Hygiea, Astraea and Eris by the bundled Noto Sans Symbols 2. Until 0.7.0 every glyph but
 * the Sun came from the visitor's system font, and this table was Segoe UI Symbol's (Windows) - true on
 * Windows only. The ink scales linearly with the font size: re-measured at 1.7x, within 0.13 units.
 *
 * Why it matters (0.5.1, QA F1): the astrological glyphs do not sit centred on
 * that anchor, and an upright box turned 45° to the ring reaches further along it than its plain
 * width. Each glyph's ink is centred on its anchor and the whole box, its R and its disc are kept
 * inside the sector, checked corner by corner.
 */
interface Ink { l: number; r: number; u: number; d: number }
const INK: Record<string, Ink> = {
  // planets, 34px (luminaries 600)
  '☉': { l: 13.6, r: 13.6, u: 18.1, d: 9.0 },   // Noto Sans Symbols 2
  '☽': { l: 8.0, r: 7.9, u: 16.4, d: 7.2 },
  '☿': { l: 7.2, r: 7.2, u: 18.7, d: 9.0 },
  '♀': { l: 7.2, r: 7.2, u: 14.9, d: 7.6 },
  '♂': { l: 8.8, r: 8.8, u: 10.8, d: 7.4 },
  '♃': { l: 10.0, r: 10.0, u: 16.6, d: 7.5 },
  '♄': { l: 8.6, r: 8.5, u: 18.7, d: 7.5 },
  '♅': { l: 11.6, r: 11.6, u: 16.9, d: 7.8 },
  '♆': { l: 12.3, r: 12.3, u: 17.0, d: 9.3 },
  '♇': { l: 6.8, r: 6.8, u: 16.8, d: 7.5 },
  // points, 28px
  '⚷': { l: 5.9, r: 5.9, u: 14.2, d: 6.4 },
  '⚸': { l: 4.0, r: 4.0, u: 12.2, d: 6.2 },
  '☊': { l: 10.3, r: 10.3, u: 14.1, d: 5.9 },
  '⊗': { l: 9.3, r: 9.2, u: 10.9, d: 7.6 },   // Noto Sans Math
  // "Vx", 24px Poppins 600
  'Vx': { l: 14.6, r: 14.8, u: 8.4, d: 8.4 },
  // 0.7.0 asteroids. Glyphs drawn at 28, as measured (Ceres-Vesta in Amata TN Symbols; Hygiea,
  // Astraea, Eris in Noto Sans Symbols 2). Codes (Poppins 600) drawn at 22: measured
  // at 20, scaled by 1.1.
  '⚳': { l: 4.9, r: 5.9, u: 12.3, d: 6.2 },   // Cerere
  '⚴': { l: 6.1, r: 6.1, u: 12.4, d: 6.2 },   // Pallade
  '⚵': { l: 5.7, r: 5.7, u: 12.1, d: 6.2 },   // Giunone
  '⚶': { l: 9.1, r: 9.1, u: 14, d: 6.4 },   // Vesta
  '⯚': { l: 10.9, r: 10.9, u: 18.7, d: 10.6 },   // Igea
  '⯙': { l: 9.6, r: 9.6, u: 18.7, d: 10.7 },   // Astrea
  '⯰': { l: 12.6, r: 12.6, u: 17.6, d: 9.6 },   // Eris (round 3: form one)
  'Er': { l: 8.8, r: 9.79, u: 7.7, d: 7.7 },
  'Ps': { l: 11.11, r: 11.66, u: 7.7, d: 7.92 },
  'Am': { l: 18.81, r: 18.04, u: 7.7, d: 7.7 },
  'Sa': { l: 12.98, r: 12.65, u: 7.92, d: 7.92 },
  'Cu': { l: 14.96, r: 14.19, u: 7.81, d: 7.81 },
  // 0.7.2: Icaro (1566) - no glyph in any shipped font, a code like Er/Ps/Am/Sa/Cu; measured 2026-11-24
  // (build-0.7.2/verify/ink-r5/ink-k1.json: 7.4 / 8.1 / 7.0 / 7.2 at 20, the same run reproduces Er exactly), x 1.1
  'Ic': { l: 8.14, r: 8.91, u: 7.7, d: 7.92 },
  // signs, 36px
  '♈': { l: 14.9, r: 14.9, u: 18.2, d: 7.9 },
  '♉': { l: 13.8, r: 13.8, u: 18.9, d: 8.4 },
  '♊': { l: 13.5, r: 13.5, u: 19.7, d: 10.3 },
  '♋': { l: 15.1, r: 15.1, u: 17.9, d: 8.0 },
  '♌': { l: 11.9, r: 12.1, u: 17.8, d: 15.7 },
  '♍': { l: 14.1, r: 14.1, u: 17.8, d: 15.5 },
  '♎': { l: 15.0, r: 15.0, u: 17.1, d: 7.9 },
  '♏': { l: 14.8, r: 16.3, u: 17.8, d: 14.9 },
  '♐': { l: 12.4, r: 12.5, u: 17.1, d: 7.7 },
  '♑': { l: 15.5, r: 15.5, u: 17.8, d: 14.7 },
  '♒': { l: 15.1, r: 15.1, u: 14.1, d: 4.7 },
  '♓': { l: 12.8, r: 12.8, u: 19.1, d: 7.9 },
};
/** Fallback when a symbol is missing from the table (or the font failed to load). */
const INK_FALLBACK: Ink = { l: 14, r: 14, u: 18, d: 13 };
/** "R" ink (Poppins 600 capital) measured at 20 units, scaled to the size the R is
 * drawn at (0.5.3: the size follows the screen — see wheelSizesFor). */
function retroInk(retroUnits: number): { hw: number; hh: number } {
  return { hw: 5.4 * retroUnits / 20, hh: 7.0 * retroUnits / 20 };
}
/** Margin added round every ink box, and the gap between neighbouring boxes. */
const INK_PAD = 1;
const MARK_GAP = 2.5;
const RETRO_GAP = 1.5;

function inkOf(symbol: string): Ink {
  return INK[symbol] ?? INK_FALLBACK;
}

/* ------------------------------------------------------------------------- */
/* 0.7.0 — glyph sizes equalised by INK (Amata: "Venere e Marte sono molto piccoli")   */
/* ------------------------------------------------------------------------- */

/** Font size (viewBox units, desktop) each kind of mark is drawn at before equalising: the
 * stylesheet's 0.6.2 sizes, plus the asteroids (glyphs 28 like the points, codes 22 — secondary marks). */
export function baseGlyphUnits(body: BodyKey): number {
  const meta = bodyMeta(body);
  if (body === 'vertex') return 24;
  if (meta.category === 'asteroid') return /^[\x00-\x7f]+$/.test(meta.symbol) ? 22 : 28;
  if (meta.category === 'point') return 28;
  return 34;
}

/**
 * The equalising factor for one glyph, from its measured ink (INK, at its base size).
 * A glyph's visual size is read as the mean of its ink width and height: ☉ 27.2 x 27.1
 * reads 27, ♀ 15.6 x 24.2 reads 19.9, ♂ 20.4 x 20.4 reads 20.4. Each glyph is scaled up
 * toward a target (planets 25, points and asteroid glyphs 18) — never down, never more
 * than 1.45x, and never taller than a cap (planets 32, the tallest 0.6.2 glyph being
 * ☿ at 29.8; points 24), so a thin glyph grows in width without towering over the
 * others. Text codes (Vx and the asteroid codes) are not scaled.
 *   (shipped font, round 2, weight 500) ☉ 1.00 · ☽ 1.27 · ☿ 1.16 · ♀ 1.36 · ♂ 1.40 · ♃ 1.13 · ♄ 1.15 · ♅ 1.04 · ♆ 1.00 · ♇ 1.32
 */
export function glyphScale(body: BodyKey): number {
  const meta = bodyMeta(body);
  const sym = meta.symbol;
  if (/^[\x00-\x7f]+$/.test(sym)) return 1;
  const ink = INK[sym];
  if (!ink) return 1;
  const w = ink.l + ink.r;
  const h = ink.u + ink.d;
  const planet = meta.category !== 'point' && meta.category !== 'asteroid';
  const target = planet ? 25 : 18;
  const cap = planet ? 32 : 24;
  // round 2: up to 1.45x and 32 units tall (the shipped Noto Venus and Mars are thinner than
  // Segoe's were, and the bold Sun reads larger on a small phone)
  // an asteroid glyph may also step DOWN (to 0.8x): Hygiea and Astraea are drawn big in their font,
  // Ceres-Vesta small - all twelve read about the size of their two-letter codes
  const floor = meta.category === 'asteroid' ? 0.8 : 1;
  return Math.max(floor, Math.min(target / ((w + h) / 2), cap / h, 1.45));
}

/** Font size (viewBox units) of a mark: base x equalising factor x the screen factor
 * (sizes.glyph / 34) x an extra factor (the transit ring draws its glyphs at 28/34). */
export function glyphUnits(body: BodyKey, glyphK = 1, extra = 1): number {
  return baseGlyphUnits(body) * glyphScale(body) * glyphK * extra;
}

/** 0.7.0: a point is drawn at least tall enough that the R beside it (whose size has an
 * on-screen floor) stays at most 0.72x its ink height: on a phone ☊ and ⚷ grow a little; an
 * asteroid at most 15%; on a desktop nothing changes (the R is 14 units there). */
export function markBoost(body: BodyKey, retroUnits: number, glyphK = 1): number {
  const meta = bodyMeta(body);
  if (body === 'vertex' || (meta.category !== 'point' && meta.category !== 'asteroid')) return 1;
  const i = inkOf(meta.symbol);
  const h = (i.u + i.d) * glyphScale(body) * glyphK;
  const boost = Math.max(1, retroUnits / (1.03 * h));
  // an asteroid stays a step behind the planets: its code or glyph grows at most 15% (its R
  // is then capped to it instead — see markShape), so "Am" never outgrows a ☉ on a phone
  return meta.category === 'asteroid' ? Math.min(1.15, boost) : boost;
}

/** The ink box of a mark at its drawn size. */
function scaledInk(body: BodyKey, glyphK = 1, extra = 1): Ink {
  const f = glyphScale(body) * glyphK * extra;
  const i = inkOf(bodyMeta(body).symbol);
  return { l: i.l * f, r: i.r * f, u: i.u * f, d: i.d * f };
}

/** Where to put the <text> anchor so the glyph's INK is centred on point p. */
function centredAnchor(p: { x: number; y: number }, ink: Ink): { x: number; y: number } {
  return { x: p.x - (ink.r - ink.l) / 2, y: p.y + (ink.u - ink.d) / 2 };
}

/**
 * Maps an ecliptic longitude to a screen angle (radians) so that:
 *   - Ascendant is at the 9 o'clock position (left)
 *   - Increasing longitude moves counterclockwise visually — IC at the bottom,
 *     Descendant on the right, MC at the top. (Standard astrology chart orientation.)
 */
function lonToAngle(longitude: number, ascLongitude: number): number {
  const rel = ((longitude - ascLongitude) % 360 + 360) % 360;
  // SVG Y is flipped (positive y = down), so subtract `rel` to make zodiacal
  // direction go counterclockwise visually.
  const screenDeg = 180 - rel;
  return (screenDeg * Math.PI) / 180;
}

/** Inverse of lonToAngle for a point in viewBox coordinates. */
function lonOfPoint(x: number, y: number, ascLongitude: number): number {
  const screenDeg = (Math.atan2(y - CENTER, x - CENTER) * 180) / Math.PI;
  return norm360(ascLongitude + 180 - screenDeg);
}

function pointOnCircle(longitude: number, ascLongitude: number, radius: number): { x: number; y: number } {
  const a = lonToAngle(longitude, ascLongitude);
  return {
    x: CENTER + radius * Math.cos(a),
    y: CENTER + radius * Math.sin(a),
  };
}

/** Viewbox units of arc at `radius` → degrees of longitude. */
function unitsToDeg(units: number, radius: number): number {
  return (units / radius) * (180 / Math.PI);
}

let wheelSerial = 0;

/* ------------------------------------------------------------------------- */
/* Text sizes for the width the wheel is drawn at                             */
/* ------------------------------------------------------------------------- */

/** Sizes, in viewBox units, of the wheel texts that follow the screen (0.5.3). */
export interface WheelSizes {
  /** star names */
  name: number;
  /** the ★ beside a star name */
  mark: number;
  /** the R beside a retrograde glyph */
  retro: number;
  /** AC / IC / DC / MC */
  code: number;
  /** house numbers 1–12 */
  house: number;
  /** 0.7.0: the planet glyphs' font size before equalising (34 on desktop, as 0.6.2);
   * points, asteroids and the transit ring follow it in proportion */
  glyph: number;
}
const SIZE_KEYS: ReadonlyArray<keyof WheelSizes> = ['name', 'mark', 'retro', 'code', 'house', 'glyph'];

/** Desktop: exactly the sizes Amata approved in Round 3 (0.5.2); the glyphs keep 0.6.2's 34. */
export const DESKTOP_SIZES: Readonly<WheelSizes> = { name: 15, mark: 12.75, retro: 14, code: 21, house: 17, glyph: 34 };

/**
 * On-screen sizes (CSS px) the texts must reach (owner, 2026-10-12, task #2491: desktop
 * stays as Amata asked, phones get bigger): on a 390 px phone (wheel ~358 px) star
 * names 9 px, R 8.3 px, ★ 8 px — targets carry a small margin over those floors — and
 * on a 320 px phone (wheel ~288 px) nothing under 7 px. Between the two the target
 * slides; above 358 px it stays put, so a wheel only takes the desktop sizes once
 * they are already that big on screen — there is no breakpoint cliff (#2493).
 */
/* 0.7.0 (Amata: the glyphs are hard to find, the R covers them): the planet glyphs now follow
 * the screen too — 13 px on the live 390 phone, 11.5 px on the 320 one (0.6.2 drew them at
 * a fixed 34 units: 9.9 px and 7.8 px), so the R (unchanged: 8.6 / 7.4 px, the owner's 2026-10
 * floors) is always clearly the smaller of the two: its ink under 0.65x the glyph's. */
const TARGET_PX_PHONE: Readonly<WheelSizes> = { name: 9.3, mark: 8.3, retro: 8.6, code: 9.3, house: 8.4, glyph: 13 };
const TARGET_PX_SMALL: Readonly<WheelSizes> = { name: 7.6, mark: 7.4, retro: 7.4, code: 7.6, house: 7.3, glyph: 11.5 };
/* 0.6.0 (#2690): the anchors are the wheel widths of the LIVE page, not of the local
 * harness. On amatagioviale.it the widget sits in an Elementor container with 10 px
 * side padding, so a 390 px phone draws a 338 px wheel (harness: 358) and a 320 px
 * phone 268 px (harness: 288); 0.5.3-0.5.4 hit their phone targets only at 358, which
 * left the live phone ~6% under them (measured 2026-10-24: names 8.6 px, R 8.1). */
const PHONE_WHEEL_PX = 338;
const SMALL_WHEEL_PX = 268;
/** Whatever the chart — a viewBox grown by a tall star stack included — no sized text
 * is drawn under this many CSS px. */
const FLOOR_PX = 7.1;
/** 0.7.0: the planet glyphs' own floor (font px), on every chart. */
const GLYPH_FLOOR_PX = 10;
/** The targets hold on charts whose star rings grow the viewBox up to this half-side
 * (~10% smaller wheel — most charts that grow at all). Past it only FLOOR_PX holds:
 * chasing 9 px on a five-ring stack would shrink the wheel itself to nothing. */
const TARGET_HALF_CAP = 640;
/** Upper bound per size: on a very narrow screen a long name (Vindemiatrice) at a
 * big size no longer fits its sign near the wheel and is pushed out, which grows the
 * box, which asks for a bigger size... — the cap ends that chase. */
/* 0.7.0: 36 for every text (0.6.2: 34 for all but the names) — with the transit ring the 320 px
 * phone needs ~41.6 units for 7.1 px where 34 x the box factor gave 41.3 (Part H caught it). The
 * glyphs' cap is 60 (round 3: the grown zodiac widens the box; 52 left the 320 phone under 11.5 px). */
const MAX_UNITS: Readonly<WheelSizes> = { name: 36, mark: 36, retro: 36, code: 36, house: 36, glyph: 60 };
/** The stylesheet's max-width for the wheel, used only before it has been measured. */
const WHEEL_MAX_PX = 1040;

/** The sizes for a wheel drawn `wheelPx` CSS px wide whose viewBox is `half` units
 * from centre to edge (580 unless star rings grew it). Exported for the test suite. */
export function wheelSizesFor(wheelPx: number, half: number = VIEWBOX / 2, shift = 0): WheelSizes {
  const w = Math.max(1, wheelPx);
  const t = Math.min(1, Math.max(0, (w - SMALL_WHEEL_PX) / (PHONE_WHEEL_PX - SMALL_WHEEL_PX)));
  // 0.7.0: the transit ring widens the box by `shift` units by design, and everything outside it
  // (the star rings) widens in proportion, so the cap scales with the box: a chart keeps exactly
  // the on-screen sizes it had in 0.6.2, ring or no ring
  // (the star rings start at R_STAR_TICK + shift, 77 units inside the 0.6.2 box edge: that part
  // does not scale, hence the -77 / +77 — at shift 0 this is exactly 0.6.2's 640)
  const kBox = (VIEWBOX / 2 + shift) / (VIEWBOX / 2);
  const cap = (TARGET_HALF_CAP + 77) * kBox - 77;
  const perPxTarget = (2 * Math.min(half, cap)) / w; // units per CSS px
  const perPx = (2 * half) / w;    // ... in this chart's (possibly grown) box
  const out = { ...DESKTOP_SIZES } as WheelSizes;
  for (const k of SIZE_KEYS) {
    const target = TARGET_PX_SMALL[k] + (TARGET_PX_PHONE[k] - TARGET_PX_SMALL[k]) * t;
    const units = Math.max(DESKTOP_SIZES[k], target * perPxTarget, (k === 'glyph' ? GLYPH_FLOOR_PX : FLOOR_PX) * perPx);
    // quarter units: a resize redraws only on a real change
    out[k] = Math.min(maxUnits(k, shift), Math.ceil(units * 4) / 4);
  }
  out.mark = Math.min(maxUnits('mark', shift), Math.max(out.mark, Math.ceil(out.name * 0.85 * 4) / 4));
  return out;
}

/** MAX_UNITS for a wheel whose box the transit ring widened by `shift` units by design: the
 * caps grow with the box, so the ring never pushes a text under its 0.6.2 on-screen size. */
function maxUnits(k: keyof WheelSizes, shift: number): number {
  return MAX_UNITS[k] * (VIEWBOX / 2 + shift) / (VIEWBOX / 2);
}

export interface WheelLayout {
  sizes: WheelSizes;
  labels: PlacedStarLabel[];
  /** viewBox half-side, never under 580 (+ the transit ring's width when it is shown) */
  half: number;
  /** CSS px the wheel is drawn at (null: not measured — desktop) */
  wheelPx: number | null;
  /** 0.7.0: the transit ring (null: off), and how far everything outside the wheel (the star names,
   * the angle codes) is pushed out: the zodiac's growth on a phone plus the ring's width (0 on a
   * desktop with the ring off — the 0.6.2 geometry exactly) */
  ring: TransitRing | null;
  shift: number;
  /** 0.7.0 round 3: the zodiac band for the sign glyphs' size */
  zodiac: Zodiac;
}

/** 0.7.0 — what the wheel shows beyond the natal chart. */
export interface WheelOptions {
  /** the transits to ring the wheel with (null/absent: no ring, the natal wheel full size) */
  transits?: TransitSet | null;
  /** the twelve asteroids in the planet band (Amata: behind a switch, off by default) */
  asteroids?: boolean;
}

/**
 * 0.7.0 — the transit ring (Amata, point 3): a band OUTSIDE the zodiac, filled in a soft
 * blush (#F7DDE6), holding the ten transiting planets on two levels (the second outward,
 * for crowded signs), each with a rose tick at its true degree on the band's inner edge,
 * pointing out. Glyphs are drawn at 28/34 of the natal size, equalised the same way.
 */
export interface TransitRing {
  /** band inner edge = the zodiac's outer circle */
  inner: number;
  /** glyph radii, innermost first */
  levels: number[];
  /** band outer edge */
  outer: number;
  /** = outer - inner: how far everything outside the wheel moves out */
  shift: number;
  /** length of the degree tick */
  tick: number;
}
export const TRANSIT_EXTRA = 28 / 34;
export function transitRingFor(sizes: Readonly<WheelSizes>, tick: number, inner: number = R_OUTER): TransitRing {
  const k = sizes.glyph / DESKTOP_SIZES.glyph;
  // half the ink height of the tallest equalised planet (32 units at 34), at the ring's size
  const hh = (32 / 2) * k * TRANSIT_EXTRA + INK_PAD;
  const l0 = inner + tick + 3 + hh;
  const l1 = l0 + 2 * hh + 2;
  const outer = l1 + hh + 4;
  return { inner, levels: [l0, l1], outer, shift: outer - inner, tick };
}

/**
 * 0.7.0 round 3 (owner): the sign glyphs follow the screen like the planets (signFactor: the
 * planets' factor, so ~14 px on the live 390 phone, ~12.4 px at 320, 36 units on desktop as before).
 * The zodiac band grows OUTWARD to hold them: the inner edge, the 1° scale, the planet marks and the
 * star ticks (r 434-447) stay where they are, every sign glyph's paper disc starts no lower than
 * 0.6.2's lowest (r 449.2), and the outer circle moves out just enough to clear the biggest disc.
 * Everything outside the zodiac (the transit ring, the star names, the angle codes) moves out with it.
 * At k = 1 this is exactly 0.6.2's band: glyphs at r 470, outer circle 496.
 */
export interface Zodiac {
  /** sign glyph radius */
  rc: number;
  /** the zodiac's outer circle */
  outer: number;
  /** size factor of the sign glyphs */
  k: number;
}
/** Largest paper-disc radius of the twelve sign glyphs at size factor 1 (from INK). */
function signDiscMax(): number {
  let m = 0;
  for (const sign of SIGNS) { const i = inkOf(sign.symbol); m = Math.max(m, (i.l + i.r) / 2, (i.u + i.d) / 2); }
  return m;
}
/** The sign glyphs' size factor: the planets' own (never under 1): ~14 px on the live 390 phone, ~12.4 px
 * at 320 (0.6.2: ~9.8 / ~7 px). The planet band grows inward to make room (innerDrop). */
export function signFactor(sizes: Readonly<WheelSizes>): number {
  return Math.max(1, sizes.glyph / DESKTOP_SIZES.glyph);
}
export function zodiacFor(k: number): Zodiac {
  const kk = Math.max(1, k);
  const disc = signDiscMax() * kk + INK_PAD;
  const rc = Math.max(R_SIGN_GLYPH, 449.2 + disc + 0.5);
  const outer = Math.max(R_OUTER, rc + disc + 1);
  return { rc, outer, k: kk };
}

/** The planet band's glyph radii for glyphs `k` times the desktop size. 0.6.2's were
 * [412, 380, 348, 316]; 0.7.0's equalised glyphs are up to 32 units tall (0.6.2: 29.8), so
 * the first level sits 4k further in — the tallest glyph's halo then still leaves the
 * outer end of its orange degree mark visible — and the levels share what is left down to
 * the house circle (r 300). At k = 1: [408.5, 377.7, 346.8, 316]. */
/**
 * 0.7.0 round 3: on a phone the planet band also grows INWARD. With the signs, the transit ring and the
 * star names all taking their share of a 268-338 px wheel, the band (r 300-434, 134 units) held only two
 * levels of 13 px glyphs, and a busy sign (the owner's chart: Jupiter, Uranus, Neptune and their R's in
 * Sagittarius) made the whole band step its glyphs down. So the house circle, the house numbers and the
 * aspect circle move in by `innerDrop(k)` units (36 per unit of k above 1, at most 40); at k = 1
 * (desktop) nothing moves.
 */
export function innerDrop(k: number): number {
  return k > 1 ? Math.min(40, 36 * (k - 1)) : 0;
}

export function planetLevelsFor(k: number): number[] {
  const top = R_SIGN_INNER - 26 * k;
  const bottom = R_HOUSE_OUTER - innerDrop(k) + 1 + 15 * k; // the lowest glyph centre whose ink clears the house circle
  const avail = Math.max(0, top - bottom);
  // as many levels as fit at least 20k apart (the 2-D collision test keeps glyphs on
  // neighbouring levels from touching, so they stagger), up to 0.6.2's four, 32k apart at most
  const n = Math.min(PLANET_LEVELS.length, Math.floor(avail / (20 * k) + 1e-9) + 1);
  const step = n > 1 ? Math.min(32 * k, avail / (n - 1)) : 0;
  return Array.from({ length: n }, (_, i) => top - i * step);
}

/** Strokes (viewBox units) that follow the drawn size, like the texts do. */
export interface WheelStrokes {
  /** aspect lines, three tiers by the orb the table prints (0.5.4, Round 4) */
  lineTight: number;
  lineMedium: number;
  lineThin: number;
  /** the orange planet degree mark: width and length (inward from the scale) */
  markerWidth: number;
  markerLength: number;
  /** the thin orange line from a planet's degree mark to its glyph */
  connectorWidth: number;
  /** the gold star degree mark */
  starTickWidth: number;
}

/** Desktop strokes. Lines 4.2 : 2.1 : 1.05 — the thickest is the conjunction
 * bracket's weight (astro-seek draws tight aspects at the conjunction weight), each
 * tier half the one above. */
export const DESKTOP_STROKES: Readonly<WheelStrokes> = {
  lineTight: 4.2, lineMedium: 2.1, lineThin: 1.05,
  markerWidth: 2.4, markerLength: 10, connectorWidth: 1, starTickWidth: 2.4,
};

/** Thinnest on-screen widths of the two thinner line tiers on a small wheel (0.6.0,
 * #2562: the thin tier was 0.38 px, a pale hairline on a 1x phone screen, 2.4-2.7 : 1). */
export const LINE_FLOOR_PX = { thin: 0.5, medium: 0.8 } as const;
/** Each tier at least this many times the next one. */
export const TIER_RATIO = 1.6;

/** Strokes for a wheel drawn at `pxPerUnit` CSS px per viewBox unit (null: desktop).
 * On a small wheel the thin line is floored at 0.5 px and the medium at 0.8 px, and
 * each tier stays at least 1.6x the next - so on the smallest phones the thickest
 * line grows past 4.2 units (it stays about 1.3 px on screen); the conjunction bracket
 * follows it (theme/styles.css), so "thickest = the bracket weight" still holds. On a
 * desktop or tablet wheel every value is exactly the desktop one. The degree marks
 * keep a visible size. */
export function wheelStrokesFor(pxPerUnit: number | null): WheelStrokes {
  if (pxPerUnit === null || !(pxPerUnit > 0)) return { ...DESKTOP_STROKES };
  const k = 1 / pxPerUnit; // units per CSS px
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  // rounded UP, so each floor and the 1.6x spacing between the tiers survive the rounding
  const c2 = (v: number): number => Math.ceil(v * 100 - 1e-9) / 100;
  const lineThin = c2(Math.max(DESKTOP_STROKES.lineThin, LINE_FLOOR_PX.thin * k));
  const lineMedium = c2(Math.max(DESKTOP_STROKES.lineMedium, LINE_FLOOR_PX.medium * k, lineThin * TIER_RATIO));
  const lineTight = c2(Math.max(DESKTOP_STROKES.lineTight, lineMedium * TIER_RATIO));
  return {
    lineTight,
    lineMedium,
    lineThin,
    markerWidth: r2(Math.max(DESKTOP_STROKES.markerWidth, 1.1 * k)),
    // cap 17 units (0.6.0; was 16): on the live 320 px phone (wheel 268) 16 units printed 3.39 px
    // round 3: cap 19 units (0.6.0: 17) - with the zodiac grown for the bigger sign glyphs a 320 px phone
    // has ~6 units per px, and 17 units printed 2.98 px (the 3 px floor)
    markerLength: r2(Math.min(19, Math.max(DESKTOP_STROKES.markerLength, 3.5 * k))),
    connectorWidth: r2(Math.max(DESKTOP_STROKES.connectorWidth, 0.45 * k)),
    starTickWidth: r2(Math.max(DESKTOP_STROKES.starTickWidth, 1.1 * k)),
  };
}

/** Aspect-line tier from the orb AS THE TABLE PRINTS IT (rounded to the minute):
 * under 1° 00′ tight, 1° 00′–4° 59′ medium, 5° 00′ and over thin (Round 4). */
export function aspectTier(orb: number): 'tight' | 'medium' | 'thin' {
  const minutes = Math.round(orb * 60);
  if (minutes < TIGHT_ORB * 60) return 'tight';
  if (minutes < 5 * 60) return 'medium';
  return 'thin';
}

/** Sizes + star layout for a wheel `wheelPx` wide (null: not measured — desktop).
 * The star layout depends on the sizes and a grown viewBox shrinks everything, so
 * the two are settled together: sizes only ever grow, a few rounds suffice. */
export function layoutWheel(chart: Chart, wheelPx: number | null, opts: WheelOptions = {}): WheelLayout {
  const asc = chart.positions.find((p) => p.body === 'asc')!.longitude;
  const on = !!opts.transits;
  // the ring's tick has the planet marks' length, which follows the drawn size
  const zodOf = (sz: WheelSizes): Zodiac => zodiacFor(signFactor(sz));
  const ringOf = (sz: WheelSizes, h: number): TransitRing | null => (on
    ? transitRingFor(sz, wheelStrokesFor(wheelPx === null ? null : wheelPx / (2 * h)).markerLength, zodOf(sz).outer)
    : null);
  // everything outside the wheel moves out by the zodiac's growth plus the ring's width
  const shiftOf = (sz: WheelSizes, r: TransitRing | null): number => (zodOf(sz).outer - R_OUTER) + (r ? r.shift : 0);
  let sizes: WheelSizes = wheelPx === null ? { ...DESKTOP_SIZES } : wheelSizesFor(wheelPx);
  let ring = ringOf(sizes, VIEWBOX / 2 + (on ? 70 : 0));
  let shift = shiftOf(sizes, ring);
  let labels = starLabelsFor(chart, sizes, shift);
  let half = labelsHalfExtent(labels, asc, sizes.name, VIEWBOX / 2 + shift);
  if (wheelPx === null) return { sizes, labels, half, wheelPx, ring, shift, zodiac: zodOf(sizes) };
  for (let round = 0; round < 24; round++) {
    const need = wheelSizesFor(wheelPx, half, shift);
    const nextRing = ringOf(sizes, half);
    const ringMoved = shiftOf(sizes, nextRing) > shift + 0.25;
    if (SIZE_KEYS.every((k) => need[k] <= sizes[k]) && !ringMoved) break;
    // past a few rounds a tall stack is still chasing its own growth: overshoot a
    // little so it settles instead of creeping
    const push = round >= 3 ? 1.03 : 1;
    const next = { ...sizes };
    for (const k of SIZE_KEYS) {
      next[k] = need[k] > sizes[k] ? Math.min(maxUnits(k, shift), Math.ceil(need[k] * push * 4) / 4) : sizes[k];
    }
    sizes = next;
    ring = ringOf(sizes, half);
    // the shift only ever grows, like the sizes only ever grow: the loop settles
    shift = Math.max(shift, shiftOf(sizes, ring));
    labels = starLabelsFor(chart, sizes, shift);
    half = labelsHalfExtent(labels, asc, sizes.name, VIEWBOX / 2 + shift);
  }
  const zodiac = zodOf(sizes);
  // the ring fills exactly what the shift leaves outside the zodiac
  if (ring) { ring.outer = ring.inner + (shift - (zodiac.outer - R_OUTER)); ring.shift = ring.outer - ring.inner; }
  return { sizes, labels, half, wheelPx, ring, shift, zodiac };
}

/** The wheel for a chart, sized for a wheel drawn `wheelPx` CSS px wide (null: the
 * desktop sizes). */
export function renderChartWheel(chart: Chart, wheelPx: number | null = null, opts: WheelOptions = {}): SVGSVGElement {
  return drawWheel(chart, layoutWheel(chart, wheelPx, opts), opts);
}

/**
 * Puts the wheel in `wrap` and keeps its text sized for the width it is really drawn
 * at — on the live page that width comes from Elementor's container, not from a
 * breakpoint we can know in advance. Redrawn only when the sizes actually change
 * (a phone rotated, a window resized), never on every pixel.
 */
export interface WheelHandle {
  /** redraw with other options (a switch, another transit day) */
  update(opts: WheelOptions): void;
}

export function mountChartWheel(wrap: HTMLElement, chart: Chart, initial: WheelOptions = {}): WheelHandle {
  let drawnFor = '';
  let opts: WheelOptions = initial;
  const measure = (): number | null => {
    const current = wrap.querySelector<SVGSVGElement>('svg.amata-tn-wheel');
    const w = current ? current.getBoundingClientRect().width : 0;
    if (w > 0) return w;
    const cs = getComputedStyle(wrap);
    const inner = wrap.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    return inner > 0 ? Math.min(inner, WHEEL_MAX_PX) : null;
  };
  const draw = (): void => {
    const layout = layoutWheel(chart, measure(), opts);
    const key = `${SIZE_KEYS.map((k) => layout.sizes[k]).join(',')}|${Math.ceil(layout.half)}`
      + `|${opts.transits ? opts.transits.at : 'off'}|${opts.asteroids ? 'a' : ''}`;
    if (key === drawnFor) return;
    drawnFor = key;
    replaceContent(wrap, drawWheel(chart, layout, opts));
  };
  draw();
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      if (!wrap.isConnected) { ro.disconnect(); return; }
      draw();
    });
    ro.observe(wrap);
  }
  return {
    update(next: WheelOptions): void {
      opts = next;
      draw();
    },
  };
}

/** wrap.replaceChildren(node), also where the browser has no replaceChildren
 * (Chrome/Edge 80-85, Firefox 74-77, Safari 13.1 — security review 0.5.3 INFO-1, #2505). */
export function replaceContent(wrap: Element, node: Node): void {
  if (typeof (wrap as { replaceChildren?: unknown }).replaceChildren === 'function') {
    wrap.replaceChildren(node);
    return;
  }
  while (wrap.firstChild) wrap.removeChild(wrap.firstChild);
  wrap.appendChild(node);
}

function drawWheel(chart: Chart, layout: WheelLayout, opts: WheelOptions = {}): SVGSVGElement {
  const asc = chart.positions.find((p) => p.body === 'asc')!.longitude;
  const uid = `amata-tn-w${++wheelSerial}`;
  const { sizes, labels, ring } = layout;
  const glyphK = sizes.glyph / DESKTOP_SIZES.glyph;
  // Star names stack outward per sign (0.5.2); when a chart needs more rings than
  // the 1160 box holds, the box grows — the wheel draws smaller, nothing is clipped.
  const half = Math.ceil(layout.half);
  const svg = svgEl('svg', {
    viewBox: `${CENTER - half} ${CENTER - half} ${2 * half} ${2 * half}`,
    class: 'amata-tn-wheel',
    role: 'img',
    'aria-label': ring && opts.transits
      ? `Ruota del tema natale, con i transiti ${transitWhen(opts.transits)}`
      : 'Ruota del tema natale',
  }) as SVGSVGElement;
  if (ring) svg.setAttribute('data-transits', opts.transits!.date);
  if (opts.asteroids) svg.setAttribute('data-asteroids', 'on');
  // the sized texts read these (theme/styles.css); numbers only
  svg.style.setProperty('--amata-tn-name-size', `${sizes.name}px`);
  svg.style.setProperty('--amata-tn-mark-size', `${sizes.mark}px`);
  svg.style.setProperty('--amata-tn-retro-size', `${sizes.retro}px`);
  svg.style.setProperty('--amata-tn-code-size', `${sizes.code}px`);
  svg.style.setProperty('--amata-tn-house-size', `${sizes.house}px`);
  svg.style.setProperty('--amata-tn-glyph-size', `${sizes.glyph}px`);
  const strokes = wheelStrokesFor(layout.wheelPx === null ? null : layout.wheelPx / (2 * half));
  svg.style.setProperty('--amata-tn-line-tight', `${strokes.lineTight}px`);
  svg.style.setProperty('--amata-tn-line-medium', `${strokes.lineMedium}px`);
  svg.style.setProperty('--amata-tn-line-thin', `${strokes.lineThin}px`);
  svg.style.setProperty('--amata-tn-marker-w', `${strokes.markerWidth}px`);
  svg.style.setProperty('--amata-tn-connector-w', `${strokes.connectorWidth}px`);
  svg.style.setProperty('--amata-tn-star-tick-w', `${strokes.starTickWidth}px`);

  // 0.7.0: the transit band goes under everything; the axes run on across it to the codes
  if (ring) svg.appendChild(transitBand(asc, ring));
  const zod = layout.zodiac;
  const drop = innerDrop(glyphK);
  svg.appendChild(backgroundCircles(zod.outer, drop));
  svg.appendChild(degreeTicks(asc));
  svg.appendChild(signBoundaries(asc, zod.outer));
  svg.appendChild(houseLines(chart, asc, ring ? ring.outer : zod.outer, drop));
  // Sign glyphs AFTER the axes, each on a paper disc: an axis near 15° of a sign
  // now stops at the glyph instead of running through it (0.5.1, QA F2).
  svg.appendChild(signGlyphs(asc, zod));
  svg.appendChild(aspectLines(chart, asc, R_ASPECT - drop));
  const marginUnits = layout.wheelPx === null ? 0 : 0.3 * (2 * half) / layout.wheelPx;
  svg.appendChild(planetMarks(chart, asc, sizes.retro, strokes.markerLength, glyphK, !!opts.asteroids, marginUnits));
  if (ring && opts.transits) svg.appendChild(transitMarks(opts.transits, asc, ring, sizes.retro, glyphK, marginUnits));
  svg.appendChild(outerLabels(chart, asc, uid, labels, sizes, layout.shift));

  return svg;
}

function backgroundCircles(outer: number = R_OUTER, drop = 0): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__bg' }) as SVGGElement;
  g.appendChild(circle(CENTER, CENTER, outer, 'amata-tn-wheel__circle-outer'));
  g.appendChild(circle(CENTER, CENTER, R_SIGN_INNER, 'amata-tn-wheel__circle-sign-inner'));
  g.appendChild(circle(CENTER, CENTER, R_HOUSE_OUTER - drop, 'amata-tn-wheel__circle-house-outer'));
  g.appendChild(circle(CENTER, CENTER, R_ASPECT - drop, 'amata-tn-wheel__circle-aspect'));
  return g;
}

function signBoundaries(asc: number, outer: number = R_OUTER): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__signs' }) as SVGGElement;
  for (const sign of SIGNS) {
    const a = pointOnCircle(sign.startLongitude, asc, R_SIGN_INNER);
    const b = pointOnCircle(sign.startLongitude, asc, outer);
    g.appendChild(line(a.x, a.y, b.x, b.y, 'amata-tn-wheel__sign-boundary'));
  }
  return g;
}

function signGlyphs(asc: number, zod: Zodiac = zodiacFor(1)): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__sign-glyphs' }) as SVGGElement;
  for (const sign of SIGNS) {
    const p = pointOnCircle(sign.startLongitude + 15, asc, zod.rc);
    const i0 = inkOf(sign.symbol);
    const ink: Ink = { l: i0.l * zod.k, r: i0.r * zod.k, u: i0.u * zod.k, d: i0.d * zod.k };
    const disc = svgEl('circle', {
      cx: `${p.x}`, cy: `${p.y}`,
      r: `${Math.max((ink.l + ink.r) / 2, (ink.u + ink.d) / 2) + INK_PAD}`,
      class: 'amata-tn-wheel__sign-mask',
      'data-sign': sign.key,
    });
    g.appendChild(disc);
    const t = text(centredAnchor(p, ink), glyphText(sign.symbol),
      `amata-tn-wheel__sign-glyph amata-tn-wheel__sign-glyph--${sign.element}`);
    // round 3: the sign glyphs follow the screen (36 units x k), set on the element itself
    if (zod.k > 1) t.style.fontSize = `${round3(36 * zod.k)}px`;
    t.setAttribute('data-sign', sign.key);
    g.appendChild(t);
  }
  return g;
}

/** 1° scale on the INNER edge of the zodiac band (Amata, point 10a): every tick
 * starts on the inner circle and grows outward, 10° ticks longest. No numbers. */
function degreeTicks(asc: number): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__ticks' }) as SVGGElement;
  for (let deg = 0; deg < 360; deg++) {
    if (deg % 30 === 0) continue; // the sign boundary already marks it
    const isMajor = deg % 10 === 0;
    const isMedium = !isMajor && deg % 5 === 0;
    const outerR = isMajor ? R_TICK_MAJOR : isMedium ? R_TICK_MEDIUM : R_TICK_MINOR;
    const a = pointOnCircle(deg, asc, R_SIGN_INNER);
    const b = pointOnCircle(deg, asc, outerR);
    const cls = isMajor
      ? 'amata-tn-wheel__tick amata-tn-wheel__tick--major'
      : isMedium
        ? 'amata-tn-wheel__tick amata-tn-wheel__tick--medium'
        : 'amata-tn-wheel__tick';
    g.appendChild(line(a.x, a.y, b.x, b.y, cls));
  }
  return g;
}

function houseLines(chart: Chart, asc: number, axisOuter: number = R_OUTER, drop = 0): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__houses' }) as SVGGElement;
  for (const house of chart.houses) {
    const isAngular = house.house === 1 || house.house === 4 || house.house === 7 || house.house === 10;
    // The AC-DC and MC-IC axes run the full width of the wheel; the
    // intermediate cusps stop at the zodiac band, forming the planet wedges.
    const outerR = isAngular ? axisOuter : R_SIGN_INNER;
    const a = pointOnCircle(house.longitude, asc, R_ASPECT - drop);
    const b = pointOnCircle(house.longitude, asc, outerR);
    g.appendChild(line(a.x, a.y, b.x, b.y,
      isAngular ? 'amata-tn-wheel__house-cusp amata-tn-wheel__house-cusp--angular' : 'amata-tn-wheel__house-cusp'));

    // House number in the middle of THIS house's slice — i.e. between cusp N
    // and cusp N+1 (going forward in zodiacal direction). chart.houses is
    // 0-indexed with house.house 1..12, so index (house.house % 12) wraps
    // 12 → 0 = house 1 for house 12's next cusp.
    const nextCusp = chart.houses[house.house % 12]!;
    const arcSpan = (nextCusp.longitude - house.longitude + 360) % 360;
    const mid = (house.longitude + arcSpan / 2) % 360;
    const p = pointOnCircle(mid, asc, R_HOUSE_NUMBER - drop);
    g.appendChild(text(p, `${house.house}`, 'amata-tn-wheel__house-number'));
  }
  return g;
}

function aspectLines(chart: Chart, asc: number, rAspect: number = R_ASPECT): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__aspects' }) as SVGGElement;
  const lonOf = (b: BodyKey): number | undefined => chart.positions.find((p) => p.body === b)?.longitude;

  const drawn = chart.aspects.filter((a) => LINE_BODIES.has(a.body1) && LINE_BODIES.has(a.body2)
    && lonOf(a.body1) !== undefined && lonOf(a.body2) !== undefined);

  // Conjunction brackets that share a stretch of the circle are nested, one leg
  // length per level, so a stellium reads as separate brackets rather than one red
  // comb (0.5.1, QA F3).
  const conj = drawn.filter((a) => a.type === 'conjunction');
  const levels = nestBrackets(conj.map((a) => ({ lon1: lonOf(a.body1)!, lon2: lonOf(a.body2)! })));

  for (const aspect of drawn) {
    const l1 = lonOf(aspect.body1)!;
    const l2 = lonOf(aspect.body2)!;
    if (aspect.type === 'conjunction') {
      const level = levels[conj.indexOf(aspect)]!;
      g.appendChild(svgEl('path', {
        d: conjunctionBracketPath(l1, l2, asc, level, rAspect),
        class: 'amata-tn-wheel__aspect amata-tn-wheel__aspect--conjunction',
        fill: 'none',
        'data-bodies': `${aspect.body1} ${aspect.body2}`,
        'data-nest': `${level}`,
      }));
      continue;
    }
    const a = pointOnCircle(l1, asc, rAspect);
    const b = pointOnCircle(l2, asc, rAspect);
    // Width by exactness, three tiers since 0.5.4 (Round 4), judged on the orb as
    // the aspects table prints it: under 1° the conjunction mark's weight, 1°–4°59′
    // medium, from 5° thin. Every line solid (Round 3).
    const tier = aspectTier(aspect.orb);
    const node = line(a.x, a.y, b.x, b.y,
      `amata-tn-wheel__aspect amata-tn-wheel__aspect--${aspect.type} amata-tn-wheel__aspect--${tier}`);
    node.setAttribute('data-tier', tier);
    node.setAttribute('data-bodies', `${aspect.body1} ${aspect.body2}`);
    node.setAttribute('data-orb', aspect.orb.toFixed(3));
    g.appendChild(node);
  }
  return g;
}

/** Orb under which an aspect line is drawn thick (astro-seek: thick up to 0.88°,
 * thin from 1.08° in 142 sampled lines → the threshold is 1°). */
export const TIGHT_ORB = 1;

/** Thick exactly when the aspects table PRINTS an orb under 1°00′: the table rounds
 * the orb to the minute, so 0°59′30″ reads "1° 00′" there and is drawn thin here
 * (0.5.3; before, a line could be thick beside a table that said 1° 00′). */
export function isTightOrb(orb: number): boolean {
  return Math.round(orb * 60) < TIGHT_ORB * 60;
}

/**
 * Nesting level of each conjunction bracket: brackets whose arcs overlap or touch
 * (within NEST_MARGIN°) never share a level, so their chords sit CONJ_NEST apart.
 * Narrow brackets are seated first, so the tightest conjunction stays outermost.
 */
const NEST_MARGIN = 1.5;
export function nestBrackets(brackets: ReadonlyArray<{ lon1: number; lon2: number }>): number[] {
  const spans = brackets.map((b, i) => {
    const d = ((b.lon2 - b.lon1 + 540) % 360) - 180; // signed short arc
    const start = d >= 0 ? b.lon1 : b.lon2;
    return { i, start: norm360(start), width: Math.abs(d) };
  });
  const overlaps = (a: { start: number; width: number }, b: { start: number; width: number }): boolean => {
    // arcs [s, s+w] on the circle, padded by the margin
    const rel = norm360(b.start - a.start);
    return rel <= a.width + NEST_MARGIN || norm360(a.start - b.start) <= b.width + NEST_MARGIN;
  };
  const order = [...spans].sort((a, b) => a.width - b.width || a.start - b.start);
  const level: number[] = new Array(brackets.length).fill(0);
  const seated: Array<{ start: number; width: number; level: number }> = [];
  for (const s of order) {
    let k = 0;
    while (seated.some((o) => o.level === k && overlaps(o, s))) k++;
    level[s.i] = k;
    seated.push({ start: s.start, width: s.width, level: k });
  }
  return level;
}

/**
 * The conjunction mark (Amata, point 2 — drawn after the owner's astro-seek crop): a
 * thick red bracket ON the aspect circle. A radial leg rises inward from the circle
 * at each body's longitude, and a chord joins the two legs' inner ends — the ⊓
 * shape; a very tight conjunction reads as astro-seek's L / single thick tick.
 * `nest` pushes the chord further in for brackets that share a stretch of circle.
 */
export function conjunctionBracketPath(lon1: number, lon2: number, asc: number, nest = 0, rAspect: number = R_ASPECT): string {
  const leg = CONJ_LEG + nest * CONJ_NEST;
  const a0 = pointOnCircle(lon1, asc, rAspect);
  const a1 = pointOnCircle(lon1, asc, rAspect - leg);
  const b1 = pointOnCircle(lon2, asc, rAspect - leg);
  const b0 = pointOnCircle(lon2, asc, rAspect);
  const f = (n: number): string => n.toFixed(2);
  return `M${f(a0.x)} ${f(a0.y)} L${f(a1.x)} ${f(a1.y)} L${f(b1.x)} ${f(b1.y)} L${f(b0.x)} ${f(b0.y)}`;
}

/* ------------------------------------------------------------------------- */
/* Planet band                                                                */
/* ------------------------------------------------------------------------- */

export interface MarkInput {
  body: BodyKey;
  longitude: number;
  retrograde: boolean;
  /** 0.7.0: an extra size factor (the transit ring: 28/34) */
  extra?: number;
}

interface Box { cx: number; cy: number; hw: number; hh: number; /** the R's font size (units) */ size?: number }

/** Everything one mark puts on paper, in viewBox coordinates. */
export interface MarkShape {
  glyph: Box;
  /** paper disc under the glyph */
  disc: { cx: number; cy: number; r: number };
  retro?: Box;
}

export interface PlacedMark extends MarkInput {
  /** where the glyph is drawn; equals `longitude` unless the sign edge or a full
   * band forced it along the ring */
  displayLongitude: number;
  level: number;
  radius: number;
  shape: MarkShape;
  /** 0.7.0: the glyph size factor the mark was laid out (and is drawn) at */
  glyphK?: number;
  /** 0.7.0: true when its sign was physically full and the mark had to overlap */
  forced?: boolean;
}

/** Shape of `m` drawn at `lon` on ring `radius`. Since 0.5.2 the R sits at the
 * glyph's BOTTOM RIGHT on screen, like a subscript, wherever the glyph is on the
 * wheel (Amata: "più piccola ed in basso a destra del simbolo"). */
export function markShape(m: MarkInput, lon: number, radius: number, asc: number,
  retroUnits: number = DESKTOP_SIZES.retro, glyphK = 1): MarkShape {
  const ink = scaledInk(m.body, glyphK, m.extra ?? 1);
  const p = pointOnCircle(lon, asc, radius);
  const glyph: Box = { cx: p.x, cy: p.y, hw: (ink.l + ink.r) / 2 + INK_PAD, hh: (ink.u + ink.d) / 2 + INK_PAD };
  const disc = { cx: p.x, cy: p.y, r: Math.max(glyph.hw, glyph.hh) };
  if (!m.retrograde) return { glyph, disc };

  // 0.7.0 (Amata: "la R è troppo grande, copre il glifo"): the R's size is capped at 1.03x its
  // glyph's ink height, so its ink (0.7x its size) is never more than 0.72x the glyph's — the
  // points (☊, ⚷, drawn at 28) and the small asteroid codes included. The ten planets are under
  // 0.65x at every width without the cap (their glyphs now follow the screen, sizes.glyph).
  const size = Math.min(retroUnits, 1.03 * (ink.u + ink.d));
  const ri = retroInk(size);
  const r = { hw: ri.hw + INK_PAD, hh: ri.hh + INK_PAD };
  // just right of the glyph's ink, its centre a little above the glyph's foot, so
  // the R hangs below the glyph's baseline the way a subscript does
  return {
    glyph, disc,
    retro: { cx: p.x + glyph.hw + RETRO_GAP + r.hw, cy: p.y + glyph.hh - r.hh * 0.35, hw: r.hw, hh: r.hh, size },
  };
}

/** Longitude range covered by a shape, as signed offsets from `ref` (degrees). */
function shapeLonRange(s: MarkShape, ref: number, asc: number): { lo: number; hi: number } {
  let lo = Infinity;
  let hi = -Infinity;
  const take = (x: number, y: number): void => {
    let d = norm360(lonOfPoint(x, y, asc) - ref);
    if (d > 180) d -= 360;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  };
  const corners = (b: Box): void => {
    take(b.cx - b.hw, b.cy - b.hh); take(b.cx + b.hw, b.cy - b.hh);
    take(b.cx - b.hw, b.cy + b.hh); take(b.cx + b.hw, b.cy + b.hh);
  };
  corners(s.glyph);
  if (s.retro) corners(s.retro);
  // disc: centre ± its angular half-width
  const dc = Math.hypot(s.disc.cx - CENTER, s.disc.cy - CENTER);
  const half = (Math.asin(Math.min(1, s.disc.r / dc)) * 180) / Math.PI;
  take(s.disc.cx, s.disc.cy);
  let mid = norm360(lonOfPoint(s.disc.cx, s.disc.cy, asc) - ref);
  if (mid > 180) mid -= 360;
  lo = Math.min(lo, mid - half);
  hi = Math.max(hi, mid + half);
  return { lo, hi };
}

function boxesOverlap(a: Box, b: Box, gap: number): boolean {
  return Math.abs(a.cx - b.cx) < a.hw + b.hw + gap && Math.abs(a.cy - b.cy) < a.hh + b.hh + gap;
}

function shapesCollide(a: MarkShape, b: MarkShape, gap: number = MARK_GAP): boolean {
  const boxesA = a.retro ? [a.glyph, a.retro] : [a.glyph];
  const boxesB = b.retro ? [b.glyph, b.retro] : [b.glyph];
  return boxesA.some((x) => boxesB.some((y) => boxesOverlap(x, y, gap)));
}

/** Smallest move of `lon` (on this ring) that keeps the whole shape inside
 * [lo, hi]; null when the shape is wider than the sector at this radius. */
function clampIntoSector(m: MarkInput, lon: number, radius: number, asc: number, lo: number, hi: number,
  retroUnits: number, glyphK = 1): number | null {
  let at = lon;
  for (let i = 0; i < 8; i++) {
    // offsets are measured from `at` itself, so a sector straddling 0°/180° is fine
    const r = shapeLonRange(markShape(m, at, radius, asc, retroUnits, glyphK), at, asc);
    const min = at + r.lo;
    const max = at + r.hi;
    if (min < lo - 1e-9) { at += lo - min + 1e-6; continue; }
    if (max > hi + 1e-9) { at -= max - hi + 1e-6; continue; }
    return at;
  }
  const r = shapeLonRange(markShape(m, at, radius, asc, retroUnits, glyphK), at, asc);
  return at + r.lo >= lo - 1e-6 && at + r.hi <= hi + 1e-6 ? at : null;
}

/** Longitude span [lo, hi] (absolute, unwrapped around the mark) that a placed
 * mark's ink, disc and R cover. Exported for the test suite and the gate. */
export function markLonSpan(p: PlacedMark, asc: number): { lo: number; hi: number } {
  const base = p.displayLongitude;
  const r = shapeLonRange(p.shape, base, asc);
  return { lo: base + r.lo, hi: base + r.hi };
}

/**
 * Where each glyph in the planet band is drawn (Amata, point 3).
 *
 * Hard rule: a mark — glyph INK, its paper disc and its R — never leaves the 30°
 * sector of its own sign; drawn one sector over it reads as the wrong sign. Each
 * sign is laid out on its own. Inside it a glyph sits at its TRUE longitude on the
 * outermost level where it touches nothing; one that would touch a neighbour drops a
 * level toward the centre (conjunct planets stack inward). Only when every level is
 * blocked there does it slide along the ring, by the smallest step that clears; the
 * pointer tick in `planetMarks` still marks the true longitude. Collisions are tested
 * between the real (upright, 2-D) ink boxes, not an angular width.
 */
/** How far inside its sign line a glyph, its R and its paper disc are kept (degrees). */
export const SECTOR_MARGIN_DEG = 0.05;

export function layoutPlanetMarks(items: readonly MarkInput[], asc: number,
  retroUnits: number = DESKTOP_SIZES.retro, glyphK = 1, levels: readonly number[] = planetLevelsFor(glyphK),
  marginUnits = 0): PlacedMark[] {
  // 0.7.0: on a small wheel one CSS px is several units, so the hair kept inside the sign line
  // follows the pixel too (0.3 px), or a disc's anti-aliased rim can still touch the line
  const margin = Math.max(SECTOR_MARGIN_DEG, unitsToDeg(marginUnits, Math.min(...levels)));
  // ... and so does the gap between two marks (0.6 px: anti-aliased rims of glyphs drawn 1.7x
  // bigger on a 320 px phone touched at 2.5 units, Tromso 1995 Venus/Mars)
  const gap = Math.max(MARK_GAP, 2 * marginUnits);
  const bySign = new Map<number, MarkInput[]>();
  for (const m of items) {
    const index = Math.floor(norm360(m.longitude) / 30) % 12;
    const bucket = bySign.get(index);
    if (bucket) bucket.push(m);
    else bySign.set(index, [m]);
  }

  const out: PlacedMark[] = [];
  for (const [signIndex, group] of bySign) {
    // 0.6.0: a hair inside the sign line (SECTOR_MARGIN_DEG), so the rasterised edge of a paper
    // disc clamped against the line never bleeds a sub-pixel across it (0.019° at 320 px measured)
    const lo = signIndex * 30 + margin;
    const hi = signIndex * 30 + 30 - margin;
    group.sort((a, b) => norm360(a.longitude) - norm360(b.longitude)
      || bodyMeta(a.body).order - bodyMeta(b.body).order);

    const placed: PlacedMark[] = [];
    for (const raw of group) {
      const m: MarkInput = { ...raw, longitude: norm360(raw.longitude) };
      const lon = m.longitude;
      let best: { level: number; at: number; shift: number } | null = null;

      for (let level = 0; level < levels.length; level++) {
        const radius = levels[level]!;
        const base = clampIntoSector(m, lon, radius, asc, lo, hi, retroUnits, glyphK);
        if (base === null) continue;
        const fits = (at: number): boolean => {
          const s = markShape(m, at, radius, asc, retroUnits, glyphK);
          return placed.every((o) => !shapesCollide(s, o.shape, gap));
        };
        if (best && Math.abs(base - lon) >= best.shift - 1e-9) continue; // cannot improve
        if (fits(base)) {
          best = { level, at: base, shift: Math.abs(base - lon) };
          if (best.shift < 1e-9) break;
          continue;
        }
        // blocked at the true spot: nearest free place on this ring, in 0.1° steps
        for (let step = 1; step <= 300; step++) {
          const found = [1, -1].map((sgn) => base + sgn * step * 0.1).find((at) => {
            if (best && Math.abs(at - lon) >= best.shift - 1e-9) return false;
            const c = clampIntoSector(m, at, radius, asc, lo, hi, retroUnits, glyphK);
            return c !== null && Math.abs(c - at) < 1e-6 && fits(at);
          });
          if (found !== undefined) {
            best = { level, at: found, shift: Math.abs(found - lon) };
            break;
          }
          if (best && step * 0.1 >= best.shift) break;
        }
      }

      let forced = false;
      if (!best) {
        forced = true;
        // The sector is physically full (an extreme stellium at a sign's edge): keep
        // the glyph inside its sign on the least crowded level, overlapping if it must.
        let level = 0;
        let fewest = Infinity;
        for (let l = 0; l < levels.length; l++) {
          const n = placed.filter((p) => p.level === l).length;
          if (n < fewest) { fewest = n; level = l; }
        }
        const at = clampIntoSector(m, lon, levels[level]!, asc, lo, hi, retroUnits, glyphK) ?? signIndex * 30 + 15;
        best = { level, at, shift: Math.abs(at - lon) };
      }

      const radius = levels[best.level]!;
      placed.push({
        ...m,
        displayLongitude: norm360(best.at),
        level: best.level,
        radius,
        shape: markShape(m, best.at, radius, asc, retroUnits, glyphK),
        glyphK,
        ...(forced ? { forced } : {}),
      });
    }
    out.push(...placed);
  }

  return out;
}

/** (x, y) as a multiple of the ellipse inscribed in a glyph's ink box: < 1 inside. The
 * glyphs are round-ish, so the ellipse follows their ink far better than the box's
 * corners do (a box turned 45° to the ring reaches ~40% further along it than the ink). */
function inkEllipse(b: Box, x: number, y: number): number {
  return Math.hypot((x - b.cx) / b.hw, (y - b.cy) / b.hh);
}

/** Where the short tick-to-glyph line of a sideways-nudged glyph ends (0.6.0, #2560),
 * or null when none is needed: the glyph already has its connector (it is not under
 * its tick at all), or the planet's true degree, on the glyph's own ring, falls inside
 * the glyph's ink. The line runs from the tick's inner end toward the glyph's centre
 * and stops at the edge of its ink. Exported for the test suite. */
export function nearLinkEnd(m: PlacedMark, inner: { x: number; y: number }, asc: number): { x: number; y: number } | null {
  const d = m.shape.disc;
  if (Math.hypot(inner.x - d.cx, inner.y - d.cy) - d.r > 2) return null; // the far connector covers it
  const b = m.shape.glyph;
  const truePoint = pointOnCircle(m.longitude, asc, m.radius);
  if (inkEllipse(b, truePoint.x, truePoint.y) <= 1) return null;
  const k = inkEllipse(b, inner.x, inner.y);
  if (k <= 1) return null; // the tick itself already reaches into the ink
  const end = { x: b.cx + (inner.x - b.cx) / k, y: b.cy + (inner.y - b.cy) / k };
  return Math.hypot(end.x - inner.x, end.y - inner.y) >= 0.5 ? end : null;
}

/** The natal planet band exactly as the wheel draws it for `layout` (the same sizes, levels,
 * boosts and margins): exported so the test suite checks what is drawn, not a reconstruction. */
export function placeNatalMarks(chart: Chart, layout: WheelLayout, opts: WheelOptions = {}): PlacedMark[] {
  const asc = chart.positions.find((p) => p.body === 'asc')!.longitude;
  const half = Math.ceil(layout.half);
  const marginUnits = layout.wheelPx === null ? 0 : 0.3 * (2 * half) / layout.wheelPx;
  return natalMarks(chart, asc, layout.sizes.retro, layout.sizes.glyph / DESKTOP_SIZES.glyph, !!opts.asteroids, marginUnits);
}

function natalMarks(chart: Chart, asc: number, retroUnits: number, glyphK: number, withAsteroids: boolean, marginUnits: number): PlacedMark[] {
  const renderable = chart.positions.filter((p: Position) => !WHEEL_BODIES_EXCLUDED.has(p.body));
  // 0.7.0: the asteroids join the planet band when the visitor switches them on (only the
  // available ones: an asteroid outside its file's years has no place to be drawn)
  if (withAsteroids) {
    for (const a of chart.asteroids) if (a.position) renderable.push(a.position);
  }
  const layoutAt = (k: number): PlacedMark[] => layoutPlanetMarks(renderable.map((p) => ({
    body: p.body,
    longitude: p.longitude,
    // derived points carry no real motion and never show an R
    retrograde: p.retrograde && bodyMeta(p.body).seId !== null,
    extra: markBoost(p.body, retroUnits, k),
  })), asc, retroUnits, k, planetLevelsFor(k), marginUnits);
  // 0.7.0: on a phone the glyphs grow; a sign crowded past what the band holds at that size
  // (Tromsø 1995: six bodies in Capricorn, 320 px) would make two glyphs overlap. Then the whole
  // band steps down in 3% steps until every mark has its own place again — never below the
  // 0.6.2 size (k = 1), where 0.6.2's own "full sector" rule still applies.
  let k = glyphK;
  let placed = layoutAt(k);
  for (let i = 0; i < 30 && k > 1 && placed.some((m) => m.forced); i++) {
    k = Math.max(1, k * 0.97);
    placed = layoutAt(k);
  }
  return placed;
}

function planetMarks(chart: Chart, asc: number, retroUnits: number, markerLength: number = DESKTOP_STROKES.markerLength,
  glyphK = 1, withAsteroids = false, marginUnits = 0): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__planets' }) as SVGGElement;
  const placed = natalMarks(chart, asc, retroUnits, glyphK, withAsteroids, marginUnits);

  // Each planet's TRUE degree is marked on the 1° scale (0.5.4, Round 4 — Amata:
  // "per facilitare la lettura dei gradi"): an orange tick at the scale's inner edge
  // pointing in, toward the planet. Where the glyph does not sit right under it
  // (stacked inward, or nudged along the ring to stay in its sign), a thin orange line
  // runs on from the tick to the glyph's paper disc.
  // Order: lines, then every paper disc, then the ticks, then every glyph, then every
  // R — a disc never hides a tick, and no tick or line is drawn over a glyph's ink.
  const marks = placed.map((m) => {
    const outer = pointOnCircle(m.longitude, asc, R_SIGN_INNER);
    const inner = pointOnCircle(m.longitude, asc, R_SIGN_INNER - markerLength);
    return { m, outer, inner };
  });
  for (const { m, inner } of marks) {
    const d = m.shape.disc;
    const dx = inner.x - d.cx;
    const dy = inner.y - d.cy;
    const dist = Math.hypot(dx, dy);
    if (dist - d.r <= 2) continue; // the glyph is right under its tick
    const end = { x: d.cx + (dx / dist) * (d.r + 1), y: d.cy + (dy / dist) * (d.r + 1) };
    const c = line(inner.x, inner.y, end.x, end.y, 'amata-tn-wheel__planet-connector');
    c.setAttribute('data-body', m.body);
    g.appendChild(c);
  }

  for (const m of placed) {
    g.appendChild(svgEl('circle', {
      cx: `${m.shape.disc.cx}`, cy: `${m.shape.disc.cy}`, r: `${m.shape.disc.r}`,
      class: 'amata-tn-wheel__planet-mask',
      'data-body': m.body,
    }));
  }

  for (const { m, outer, inner } of marks) {
    // 0.6.0 (#2560): a glyph nudged sideways on its own ring can sit beside its tick,
    // the tick still over the glyph's paper disc, so no connector was drawn - yet the
    // true degree is outside the glyph's ink. A short line now runs from the tick to
    // the glyph's ink box, drawn over the disc (so it shows) and stopping at the box
    // (so it never touches the ink).
    const near = nearLinkEnd(m, inner, asc);
    if (near) {
      const l = line(inner.x, inner.y, near.x, near.y, 'amata-tn-wheel__planet-link');
      l.setAttribute('data-body', m.body);
      g.appendChild(l);
    }
    const t = line(outer.x, outer.y, inner.x, inner.y, 'amata-tn-wheel__planet-marker');
    t.setAttribute('data-body', m.body);
    g.appendChild(t);
  }

  for (const m of placed) {
    const meta = bodyMeta(m.body);
    const symbol = meta.symbol;
    const code = meta.category === 'asteroid' && /^[A-Za-z]+$/.test(symbol);
    const cls = m.body === 'vertex'
      ? 'amata-tn-wheel__planet-glyph amata-tn-wheel__planet-glyph--vertex'
      : `amata-tn-wheel__planet-glyph amata-tn-wheel__planet-glyph--${meta.category}${code ? ' amata-tn-wheel__planet-glyph--code' : ''}`;
    const mk = m.glyphK ?? glyphK;
    const node = text(centredAnchor({ x: m.shape.glyph.cx, y: m.shape.glyph.cy }, scaledInk(m.body, mk, m.extra ?? 1)), glyphText(symbol), cls);
    // 0.7.0: each glyph at its equalised size (glyphUnits), set on the element itself
    node.style.fontSize = `${round3(glyphUnits(m.body, mk, m.extra ?? 1))}px`;
    node.setAttribute('data-body', m.body);
    node.setAttribute('data-level', `${m.level}`);
    const title = svgEl('title');
    title.textContent = meta.nameIt + (m.retrograde ? ' (retrogrado)' : '');
    node.appendChild(title);
    g.appendChild(node);
  }

  for (const m of placed) {
    if (!m.shape.retro) continue;
    // "R" ink is centred on its anchor already (Poppins capital, central baseline)
    const r = text({ x: m.shape.retro.cx, y: m.shape.retro.cy }, 'R', 'amata-tn-wheel__planet-retro');
    if (m.shape.retro.size !== undefined && m.shape.retro.size < retroUnits - 1e-6) r.style.fontSize = `${round3(m.shape.retro.size)}px`;
    r.setAttribute('data-body', m.body);
    g.appendChild(r);
  }

  return g;
}

/* ------------------------------------------------------------------------- */
/* Outside the wheel: angle codes + fixed stars                               */
/* ------------------------------------------------------------------------- */

/** The stars the wheel draws: every star the "Congiunzioni con Stelle Fisse" table
 * lists — conjunct (≤1°) a planet, a point or an angle — once each, however many
 * bodies it touches (Amata, point 10b). */
export function wheelStars(chart: Chart): FixedStarPosition[] {
  const names = new Set(chart.fixedStarAspects.map((a) => a.star));
  return chart.fixedStars
    .filter((s) => names.has(s.name))
    .sort((a, b) => a.longitude - b.longitude || a.name.localeCompare(b.name));
}

const STAR = '★';
/** Name size the pure layout functions assume when the caller gives none (the 0.5.2
 * phone size); the renderer always passes the size it draws at. */
const DEFAULT_NAME_UNITS = 24;

/**
 * Ring geometry, proportional to the name size `u` (viewBox units) since 0.5.3, so a
 * desktop name (15 units) hugs the wheel and a phone name (~30) gets the room it needs:
 *  - ring 0: a descender (0.62 u below the central baseline) clears the star ticks
 *    (R_STAR_TICK) by 3 units;
 *  - rings step 1.17 u: stacked names read as separate lines.
 */
export function starRingRadius(tier: number, u: number = DEFAULT_NAME_UNITS, shift = 0): number {
  return R_STAR_TICK + shift + 3 + 0.62 * u + tier * 1.17 * u;
}
/** Angle codes sit just outside the outer circle, at the axis ends. */
const R_CODE = 515;
/** Extra radial clearance kept between a code's box and a name's ink. */
const CODE_CLEAR = 4;

/** Rough advance width of a Poppins label, in viewBox units: names at `fontSize`,
 * the ★ at `markSize`. */
export function estimateLabelWidth(label: string, fontSize: number = DEFAULT_NAME_UNITS, markSize: number = fontSize): number {
  let w = 0;
  for (const ch of label) {
    if (ch === STAR) w += 0.95 * markSize;
    else if (ch === ' ') w += 0.3 * fontSize;
    else if (ch >= 'A' && ch <= 'Z') w += 0.7 * fontSize;
    else w += 0.58 * fontSize;
  }
  return w;
}

export interface FixedLabel {
  id: string;
  longitude: number;
  width: number;
  /** The code is written upright, so how far it reaches ACROSS the rings and ALONG
   * them depends on where it sits: AC/DC lie on the horizontal axis, where the
   * code's width runs radially. Defaults: 12 across, width/2 along. */
  radialHalf?: number;
  alongHalf?: number;
}
export interface StarLabelInput {
  id: string;
  longitude: number;
  width: number;
  /** the name has a descender (g, j, p, q, y): on the lower half of the wheel it
   * reaches further out. Unknown = assume it does. */
  descender?: boolean;
}
export interface PlacedStarLabel extends StarLabelInput {
  /** centre of the label, in longitude */
  center: number;
  /** 0 = the ring nearest the wheel; each further ring sits 1.17 em outward */
  tier: number;
  radius: number;
  /** +1: the ★ is at the label's low-longitude end; -1: at its high end — always
   * the end nearer the star */
  dir: 1 | -1;
}

/**
 * Places the star names OUTSIDE the outer circle, each one INSIDE the 30° arc of the
 * sign its star is in (0.5.2, Round 3 point 2 — Amata: "l'importante è che i nomi
 * siano visibilmente dentro il segno"), for names `u` units high.
 *
 *  - One name per ring inside a sign: several stars in the same sign stack outward,
 *    one above the other, in order of longitude (the first ring is nearest the wheel).
 *  - Each name takes the first ring, from the one after the previous name of its sign,
 *    where it fits inside its sign and clears the angle codes; on it, it sits as near
 *    its star as the sign's edges and the codes allow (the tick on the outer circle
 *    keeps the exact degree).
 *  - An angle code (AC/IC/DC/MC) sits at its axis just outside the wheel: a name it
 *    blocks slides along the free part of its sign beside the code — so it still
 *    reads as part of that arc (0.5.3, #2492) — or, when that is 2° or more further
 *    from its star, takes ring 1 if the code leaves ring 1 free. Rings 0 and 1 never
 *    grow the viewBox; a name never goes further out just to sit nearer its star.
 *  - Names in neighbouring signs cannot collide: each one stays inside its own sign.
 * The caller grows the viewBox when a chart needs more rings than fit (rare: four or
 * more conjunct stars in one sign) — the wheel then draws a little smaller, nothing
 * is ever clipped.
 */
export function layoutStarLabels(
  stars: readonly StarLabelInput[],
  codes: readonly FixedLabel[] = [],
  u: number = DEFAULT_NAME_UNITS,
  shift = 0,
): PlacedStarLabel[] {
  const signPad = 0.25 * u;   // room between a name and its sign's line
  const gap = 0.5 * u;        // room between a name and an angle code, along the ring
  const halfH = 0.5 * u;      // half the height of a name's ink across its ring
  const bySign = new Map<number, StarLabelInput[]>();
  for (const s of stars) {
    const k = Math.floor(norm360(s.longitude) / 30) % 12;
    const list = bySign.get(k);
    if (list) list.push(s); else bySign.set(k, [s]);
  }
  const out: PlacedStarLabel[] = [];
  for (const [sign, list] of bySign) {
    list.sort((a, b) => norm360(a.longitude) - norm360(b.longitude) || a.id.localeCompare(b.id));
    let tier = 0;
    for (const s of list) {
      const lon = norm360(s.longitude);
      let best: { tier: number; radius: number; center: number; miss: number } | null = null;
      for (let t = tier; t < tier + 40; t++) {
        if (best && !(best.tier === 0 && t === 1)) break;
        const radius = starRingRadius(t, u, shift);
        const half = unitsToDeg(s.width / 2, radius);
        const lo = sign * 30 + unitsToDeg(signPad, radius) + half;
        const hi = sign * 30 + 30 - unitsToDeg(signPad, radius) - half;
        if (lo > hi) continue; // the name is wider than its sign at this radius
        const blockers = codes
          .filter((c) => Math.abs(radius - (R_CODE + shift)) < (c.radialHalf ?? 12) + halfH + CODE_CLEAR)
          .map((c) => ({ c: norm360(c.longitude), h: unitsToDeg((c.alongHalf ?? c.width / 2) + gap, radius) }));
        const free = (c: number): boolean => blockers.every((b) => angularDistance(c, b.c) >= b.h + half - 1e-9);
        const candidates = [Math.min(hi, Math.max(lo, lon))];
        for (const b of blockers) candidates.push(b.c + b.h + half + 1e-6, b.c - b.h - half - 1e-6);
        const ok = candidates
          .map((c) => unwrapNear(c, lon))
          .filter((c) => c >= lo - 1e-9 && c <= hi + 1e-9 && free(c))
          .sort((a, b) => Math.abs(a - lon) - Math.abs(b - lon));
        if (!ok.length) continue;
        const miss = Math.abs(ok[0]! - lon);
        if (!best || miss < best.miss - 2) best = { tier: t, radius, center: ok[0]!, miss };
      }
      if (!best) continue; // unreachable: some ring always fits
      out.push({ ...s, longitude: lon, center: norm360(best.center), tier: best.tier, radius: best.radius,
        dir: lon <= best.center ? 1 : -1 });
      tier = best.tier + 1;
    }
  }
  return out;
}

/** `v` (degrees) re-expressed within 180° of `near`. */
function unwrapNear(v: number, near: number): number {
  let x = v;
  while (x - near > 180) x -= 360;
  while (near - x > 180) x += 360;
  return x;
}

/** Half the side of the square viewBox the labels need (never less than the
 * wheel's own 580): the outer edge of every name's arc, along x and along y. How far
 * a name's ink reaches OUTWARD from its ring (Poppins, central baseline): on the upper
 * half the letter tops face out (ascenders ~0.39 em); on the lower half the feet do
 * (baseline 0.35 em, descenders ~0.6 em). */
/** Room between a star name's ink and the edge of the viewBox (0.6.0, #2561: 2 units
 * left the bigger phone names touching the svg edge on ~3% of charts, clipping a
 * letter by 0.17 px). 2 units at the desktop name size (15), ~5 at the phone size. */
export function labelEdgePad(u: number): number {
  return Math.max(2, 0.2 * u - 1);
}

export function labelsHalfExtent(labels: readonly PlacedStarLabel[], asc: number, u: number = DEFAULT_NAME_UNITS,
  minHalf: number = VIEWBOX / 2): number {
  let half = minHalf;
  for (const l of labels) {
    const w = unitsToDeg(l.width, l.radius);
    // the same upright rule outerLabels() writes the name with
    const upper = Math.sin(lonToAngle(l.center, asc)) < 0;
    const out = u * (upper ? 0.42 : l.descender === false ? 0.4 : 0.62);
    for (let k = 0; k <= 8; k++) {
      const lon = l.center - w / 2 + (w * k) / 8;
      const a = lonToAngle(lon, asc);
      const r = l.radius + out + labelEdgePad(u);
      half = Math.max(half, Math.abs(r * Math.cos(a)), Math.abs(r * Math.sin(a)));
    }
  }
  return half;
}

function angleCodes(chart: Chart, asc: number, codeUnits: number = DESKTOP_SIZES.code): Array<FixedLabel & { code: string }> {
  const ANGLE_CODES: Record<number, string> = { 1: 'AC', 4: 'IC', 7: 'DC', 10: 'MC' };
  const capHalf = 0.4 * codeUnits; // half the cap height + pad
  return chart.houses
    .filter((h) => ANGLE_CODES[h.house])
    .map((h) => {
      const code = ANGLE_CODES[h.house]!;
      const width = estimateLabelWidth(code, codeUnits) + 4;
      // the upright code box, projected across and along the rings at its angle
      const a = lonToAngle(h.longitude, asc);
      const cos = Math.abs(Math.cos(a));
      const sin = Math.abs(Math.sin(a));
      return {
        id: code, code, longitude: h.longitude, width,
        radialHalf: cos * (width / 2) + sin * capHalf,
        alongHalf: sin * (width / 2) + cos * capHalf,
      };
    });
}

/** Star labels for a chart drawn at `sizes`, laid out (shared by the renderer and
 * the viewBox). */
export function starLabelsFor(chart: Chart, sizes: Readonly<WheelSizes> = DESKTOP_SIZES, shift = 0): PlacedStarLabel[] {
  const asc = chart.positions.find((p) => p.body === 'asc')!.longitude;
  return layoutStarLabels(wheelStars(chart).map((s) => ({
    id: s.name,
    longitude: s.longitude,
    width: estimateLabelWidth(`${STAR} ${s.nameIt}`, sizes.name, sizes.mark),
    descender: /[gjpqyQ]/.test(s.nameIt),
  })), angleCodes(chart, asc, sizes.code), sizes.name, shift);
}

function outerLabels(chart: Chart, asc: number, uid: string, labels: readonly PlacedStarLabel[], sizes: Readonly<WheelSizes>,
  shift = 0): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__cusps' }) as SVGGElement;

  // The four angle codes. No degree readouts (Amata: "togliamo i gradi").
  for (const c of angleCodes(chart, asc, sizes.code)) {
    g.appendChild(text(pointOnCircle(c.longitude, asc, R_CODE + shift), c.code, 'amata-tn-wheel__cusp-code'));
  }

  if (!labels.length) return g;
  const sg = svgEl('g', { class: 'amata-tn-wheel__stars' }) as SVGGElement;
  const byName = new Map(wheelStars(chart).map((s) => [s.name, s]));
  labels.forEach((label, i) => {
    const star = byName.get(label.id)!;

    // exact longitude: a gold tick on the 1° scale pointing OUT, toward the name
    // (0.5.4, Round 4; it replaces 0.5.3's tick on the outer circle)
    const t0 = pointOnCircle(label.longitude, asc, R_STAR_MARK_IN);
    const t1 = pointOnCircle(label.longitude, asc, R_STAR_MARK_OUT);
    const tick = line(t0.x, t0.y, t1.x, t1.y, 'amata-tn-wheel__star-tick');
    tick.setAttribute('data-star', star.name);
    sg.appendChild(tick);

    // the name, written along its ring, upright wherever it sits
    const W = unitsToDeg(label.width, label.radius);
    const from = label.center - W / 2;
    const to = label.center + W / 2;
    const upper = Math.sin(lonToAngle(label.center, asc)) < 0;
    // Upper half: the circle read left→right runs toward DEcreasing longitude.
    const start = upper ? to : from;
    const end = upper ? from : to;
    const pathId = `${uid}-star-${i}`;
    sg.appendChild(svgEl('path', {
      id: pathId,
      d: arcPath(start, end, label.radius, asc),
      fill: 'none',
      stroke: 'none',
    }));

    const readsTowardIncreasing = !upper;
    const starFirst = (label.dir === 1) === readsTowardIncreasing;
    const txt = svgEl('text', {
      class: `amata-tn-wheel__star-label amata-tn-wheel__star-label--${star.category}`,
      'dominant-baseline': 'central',
      'data-star': star.name,
      'data-sign': `${Math.floor(norm360(label.longitude) / 30) % 12}`,
      'data-tier': `${label.tier}`,
      'data-ring': label.radius.toFixed(1),
    });
    const tp = svgEl('textPath', { href: `#${pathId}`, startOffset: '50%', 'text-anchor': 'middle' });
    const starSpan = svgEl('tspan', { class: 'amata-tn-wheel__star-mark' });
    starSpan.textContent = STAR;
    const nameSpan = svgEl('tspan');
    nameSpan.textContent = starFirst ? ` ${star.nameIt}` : `${star.nameIt} `;
    if (starFirst) { tp.appendChild(starSpan); tp.appendChild(nameSpan); }
    else { tp.appendChild(nameSpan); tp.appendChild(starSpan); }
    txt.appendChild(tp);
    const title = svgEl('title');
    title.textContent = `${star.nameIt} — stella fissa`;
    txt.appendChild(title);
    sg.appendChild(txt);
  });

  g.appendChild(sg);
  return g;
}

/** Arc of radius `r` from longitude `fromLon` to `toLon`, the short way round,
 * drawn in that direction (it matters for textPath). */
function arcPath(fromLon: number, toLon: number, r: number, asc: number): string {
  const a = pointOnCircle(fromLon, asc, r);
  const b = pointOnCircle(toLon, asc, r);
  const delta = ((toLon - fromLon + 540) % 360) - 180; // signed, -180..180
  // Increasing longitude runs counter-clockwise on screen = SVG sweep-flag 0.
  const sweep = delta > 0 ? 0 : 1;
  const f = (n: number): string => n.toFixed(2);
  return `M${f(a.x)} ${f(a.y)} A${r} ${r} 0 0 ${sweep} ${f(b.x)} ${f(b.y)}`;
}

/* ------------------------------------------------------------------------- */
/* 0.7.0 — the transit ring                                                   */
/* ------------------------------------------------------------------------- */

/** "di oggi, 23/11/2026" / "del 12/03/2027" (aria label and captions). */
export function transitWhen(t: TransitSet): string {
  const [y, m, d] = t.date.split('-');
  return t.now ? `di oggi, ${d}/${m}/${y}` : `del ${d}/${m}/${y}`;
}

/** The blush band (an annulus) and its sign lines, under everything else. */
function transitBand(asc: number, ring: TransitRing): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__transit-band' }) as SVGGElement;
  const c = CENTER;
  const f = (n: number): string => n.toFixed(2);
  const ann = (r: number): string => `M${f(c + r)} ${f(c)} A${f(r)} ${f(r)} 0 1 0 ${f(c - r)} ${f(c)} A${f(r)} ${f(r)} 0 1 0 ${f(c + r)} ${f(c)} Z`;
  g.appendChild(svgEl('path', {
    d: `${ann(ring.outer)} ${ann(ring.inner)}`,
    'fill-rule': 'evenodd',
    class: 'amata-tn-wheel__transit-fill',
  }));
  g.appendChild(circle(CENTER, CENTER, ring.outer, 'amata-tn-wheel__transit-edge'));
  for (const sign of SIGNS) {
    const a = pointOnCircle(sign.startLongitude, asc, ring.inner);
    const b = pointOnCircle(sign.startLongitude, asc, ring.outer);
    g.appendChild(line(a.x, a.y, b.x, b.y, 'amata-tn-wheel__transit-sign-line'));
  }
  return g;
}

/** The ten transiting planets in the band: laid out like the natal ones (inside their sign,
 * stacked outward when crowded, never touching), a rose tick at the true degree on the band's
 * inner edge pointing out, a thin line on to a glyph that is not right over it, and the R. */
function transitMarks(t: TransitSet, asc: number, ring: TransitRing, retroUnits: number, glyphK: number, marginUnits = 0): SVGGElement {
  const g = svgEl('g', { class: 'amata-tn-wheel__transits' }) as SVGGElement;
  // the R of a transit glyph at the ring's own scale, so it stays smaller than its glyph
  const retro = retroUnits * TRANSIT_EXTRA;
  const layoutAt = (k: number): PlacedMark[] => layoutPlanetMarks(t.positions.map((p) => ({
    body: p.body, longitude: p.longitude, retrograde: p.retrograde, extra: TRANSIT_EXTRA,
  })), asc, retro, k, ring.levels, marginUnits);
  // as in the planet band: a sky crowded past what the ring holds steps its glyphs down (to 75%)
  let k = glyphK;
  let placed = layoutAt(k);
  for (let i = 0; i < 8 && placed.some((m) => m.forced); i++) {
    k *= 0.96;
    placed = layoutAt(k);
  }
  const marks = placed.map((m) => ({
    m,
    inner: pointOnCircle(m.longitude, asc, ring.inner),
    outer: pointOnCircle(m.longitude, asc, ring.inner + ring.tick),
  }));
  for (const { m, outer } of marks) {
    const d = m.shape.disc;
    const dx = outer.x - d.cx;
    const dy = outer.y - d.cy;
    const dist = Math.hypot(dx, dy);
    if (dist - d.r <= 2) continue;
    const end = { x: d.cx + (dx / dist) * (d.r + 1), y: d.cy + (dy / dist) * (d.r + 1) };
    const c = line(outer.x, outer.y, end.x, end.y, 'amata-tn-wheel__transit-connector');
    c.setAttribute('data-body', m.body);
    g.appendChild(c);
  }
  for (const { m, inner, outer } of marks) {
    const tk = line(inner.x, inner.y, outer.x, outer.y, 'amata-tn-wheel__transit-marker');
    tk.setAttribute('data-body', m.body);
    g.appendChild(tk);
  }
  for (const m of placed) {
    const meta = bodyMeta(m.body);
    const node = text(centredAnchor({ x: m.shape.glyph.cx, y: m.shape.glyph.cy }, scaledInk(m.body, m.glyphK ?? glyphK, TRANSIT_EXTRA)),
      glyphText(meta.symbol), `amata-tn-wheel__transit-glyph${meta.category === 'luminary' ? ' amata-tn-wheel__transit-glyph--luminary' : ''}`);
    node.style.fontSize = `${round3(glyphUnits(m.body, m.glyphK ?? glyphK, TRANSIT_EXTRA))}px`;
    node.setAttribute('data-body', m.body);
    node.setAttribute('data-level', `${m.level}`);
    const title = svgEl('title');
    title.textContent = `${meta.nameIt} di transito${m.retrograde ? ' (retrogrado)' : ''}`;
    node.appendChild(title);
    g.appendChild(node);
  }
  for (const m of placed) {
    if (!m.shape.retro) continue;
    const r = text({ x: m.shape.retro.cx, y: m.shape.retro.cy }, 'R', 'amata-tn-wheel__transit-retro');
    r.style.fontSize = `${round3(m.shape.retro.size ?? retro)}px`;
    r.setAttribute('data-body', m.body);
    g.appendChild(r);
  }
  return g;
}

/* ------------------------------------------------------------------------- */
/* helpers                                                                    */
/* ------------------------------------------------------------------------- */

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function angularDistance(a: number, b: number): number {
  const d = Math.abs(norm360(a - b));
  return d > 180 ? 360 - d : d;
}


/** 0.6.2 (QA' 0.6.1 observation): the wheel's sign and planet glyphs in text presentation
 * (U+FE0E), as the tables and cards are since 0.6.1, so no phone draws ♈–♓, ♀ or ♂ as a colour emoji
 * and WordPress's emoji script never swaps them for an s.w.org image. ASCII labels ("Vx", "R") are
 * left alone. Layout keeps keying on the bare symbol (inkOf), so no box moves. */
function glyphText(symbol: string): string {
  return /^[\x00-\x7f]*$/.test(symbol) ? symbol : textGlyph(symbol);
}

function text(p: { x: number; y: number }, content: string, cls: string): SVGTextElement {
  const node = svgEl('text', {
    x: `${p.x}`,
    y: `${p.y}`,
    class: cls,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
  }) as SVGTextElement;
  node.textContent = content;
  return node;
}

function circle(cx: number, cy: number, r: number, cls: string): SVGCircleElement {
  return svgEl('circle', {
    cx: `${cx}`, cy: `${cy}`, r: `${r}`, class: cls, fill: 'none',
  }) as SVGCircleElement;
}

function line(x1: number, y1: number, x2: number, y2: number, cls: string): SVGLineElement {
  return svgEl('line', {
    x1: `${x1}`, y1: `${y1}`, x2: `${x2}`, y2: `${y2}`, class: cls,
  }) as SVGLineElement;
}

function svgEl(tag: string, attrs: Record<string, string> = {}): SVGElement {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  return node;
}
