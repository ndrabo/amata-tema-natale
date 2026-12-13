/** "14° 51′" — a degree within its sign, rounded to the minute (as the positions
 * table rounds to the second). A value that would round up to 30° 00′ prints
 * 29° 59′: rounding must never move a point into the next sign on paper. */
export function formatDegreeMinute(signDegree: number): string {
  let total = Math.round(signDegree * 60);
  if (total >= 30 * 60) total = 30 * 60 - 1;
  if (total < 0) total = 0;
  const deg = Math.floor(total / 60);
  const min = total % 60;
  return `${deg}° ${String(min).padStart(2, '0')}′`;
}

/** U+FE0E VARIATION SELECTOR-15 (text presentation). After a zodiac sign (U+2648-2653) or the
 * planet signs that are also emoji (U+2640 Venere, U+2642 Marte) it makes WordPress's emoji script
 * (twemoji) leave the character alone, so it is never swapped for an image fetched from s.w.org
 * (which would tell WordPress.org the visitor's signs), and phones draw the text glyph instead of
 * a colour emoji (0.6.1, task #3133; security review LOW-3). The class wp-exclude-emoji does NOT work for
 * nodes added after load. Invisible: a default-ignorable code point. */
export const TEXT_PRESENTATION = String.fromCharCode(0xfe0e);
export function textGlyph(symbol: string): string {
  return symbol + TEXT_PRESENTATION;
}

/** URL slug of each sign, as Amata's articles write their anchors
 * ("#sole-in-ariete", "#luna-in-pesci"). */
export const SIGN_SLUG_IT: Readonly<Record<string, string>> = {
  aries: 'ariete', taurus: 'toro', gemini: 'gemelli', cancer: 'cancro',
  leo: 'leone', virgo: 'vergine', libra: 'bilancia', scorpio: 'scorpione',
  sagittarius: 'sagittario', capricorn: 'capricorno', aquarius: 'acquario', pisces: 'pesci',
};
