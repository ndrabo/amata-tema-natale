/**
 * 0.8.2: emoji handling for the couple calculator, in one place (security review NEW-3, QA N1, the reviewer's ruling).
 *
 * WordPress's emoji script (wp-emoji / twemoji) swaps emoji for images fetched from s.w.org, which tells
 * WordPress.org what the visitor typed or which reading they got. The plugin removes that script from the page that
 * carries the widget (belt 1). These functions are belt 2, so that the tool's own output holds nothing the script
 * would swap even where belt 1 does not reach (measured on the rig with the script deliberately kept on):
 *
 *  - NAMES (what the visitor types): every emoji is REMOVED — pictographs, flags (regional indicators and tag
 *    sequences), keycaps, skin tones, joiners and variation selectors. A name is letters; this also ends the split
 *    rendering of family emoji (N1) and keeps the shared text free of them.
 *  - HER TEXTS (testi.json): BMP symbols such as ♈ keep their place with U+FE0E (WordPress honours it on BMP
 *    symbols, measured); emoji outside the BMP, flags, keycaps and the joiners/modifiers glued to them are dropped
 *    (WordPress does NOT honour U+FE0E on those, measured). The texts are prose.
 *
 * Code points are built with String.fromCodePoint (no escape sequences in this file's source text: the build
 * tooling has turned such escapes into raw bytes before).
 */
const cp = (...n: number[]): string => String.fromCodePoint(...n);
const range = (a: number, b: number): string => `${cp(a)}-${cp(b)}`;

const VS15 = cp(0xfe0e);
const VS16 = cp(0xfe0f);
const ZWJ = cp(0x200d);
const KEYCAP = cp(0x20e3);
const SKIN = range(0x1f3fb, 0x1f3ff);
const TAGS = range(0xe0020, 0xe007f); // subdivision flags (England, Scotland, Wales)

/** keycap: [#*0-9] + optional VS16 + U+20E3 */
const KEYCAP_SEQ = `[#*0-9]${VS16}?${KEYCAP}`;
/** every emoji-ish piece a name must not carry */
const NAME_EMOJI = new RegExp(
  `${KEYCAP_SEQ}|\\p{Extended_Pictographic}|\\p{Regional_Indicator}|[${SKIN}${TAGS}${VS15}${VS16}${ZWJ}${KEYCAP}]`,
  'gu',
);
/** in her texts: what WordPress swaps despite U+FE0E (astral pictographs, flags, keycaps) and what is glued to them */
const TEXT_DROP = new RegExp(
  `${KEYCAP_SEQ}|[${range(0x1f000, 0x1faff)}][${VS15}${VS16}${ZWJ}${SKIN}${TAGS}]*|\\p{Regional_Indicator}|[${TAGS}${KEYCAP}]`,
  'gu',
);
/** a BMP pictograph not already followed by U+FE0E (an existing U+FE0F is replaced) */
const BMP_PICTO = new RegExp(`(\\p{Extended_Pictographic})${VS16}?(?!${VS15})`, 'gu');

const squeeze = (s: string): string => s.replace(/\s{2,}/g, ' ').trim();

/** A visitor's name with every emoji removed. */
export function nameSafe(s: string): string {
  return squeeze(s.replace(NAME_EMOJI, ''));
}

/** U+FE0E after every pictograph that remains (BMP symbols). */
export function textSafe(s: string): string {
  return s.replace(BMP_PICTO, `$1${VS15}`);
}

/** One of her texts: swappable emoji dropped, BMP symbols marked as text. */
export function readingSafe(s: string): string {
  return textSafe(squeeze(s.replace(TEXT_DROP, '')));
}
