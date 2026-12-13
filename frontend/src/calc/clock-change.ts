import type { BirthData, ClockOverlap } from './types';
import { formatUtcOffset } from './timezone';

/**
 * The doubled hour (0.6.0, task #2485). When the clocks go back, the hour before the
 * change happens twice and the birth time alone cannot say which. 0.5.1 computed the
 * first one and said so; this adds the visitor's way to pick the second — which moves
 * the Ascendant by roughly 15° (a whole hour of sky), so for the ascendant calculator
 * it is not a footnote.
 */
export function overlapNote(o: ClockOverlap): string {
  const first = `UTC${formatUtcOffset(o.first)}`;
  const second = `UTC${formatUtcOffset(o.second)}`;
  const lead = `Alle ${o.when} ${o.where} gli orologi sono stati riportati indietro, quindi quell'orario si è verificato due volte. `;
  return o.chosen === 'first'
    ? `${lead}Il calcolo usa la prima volta (${first}); se la nascita è avvenuta dopo il cambio dell'ora, `
      + `l'orario giusto corrisponde a ${second}.`
    : `${lead}Il calcolo usa la seconda volta (${second}), dopo il cambio dell'ora; se la nascita è avvenuta prima, `
      + `l'orario giusto corrisponde a ${first}.`;
}

/** Label of the button that switches to the OTHER occurrence. */
export function overlapSwitchLabel(o: ClockOverlap): string {
  return o.chosen === 'first'
    ? `Usa la seconda volta (UTC${formatUtcOffset(o.second)})`
    : `Usa la prima volta (UTC${formatUtcOffset(o.first)})`;
}

/** The same birth on the other occurrence of a doubled hour. Unchanged when the
 * time did not happen twice. */
export function switchOccurrence(birth: BirthData): BirthData {
  const o = birth.overlap;
  if (!o) return birth;
  const chosen: ClockOverlap['chosen'] = o.chosen === 'first' ? 'second' : 'first';
  const next: ClockOverlap = { ...o, chosen };
  return {
    ...birth,
    tzOffset: chosen === 'first' ? o.first : o.second,
    overlap: next,
    timeNote: overlapNote(next),
  };
}
