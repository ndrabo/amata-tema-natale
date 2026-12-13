import type { City } from './cities';
import { CITY_ALIASES } from './city-aliases';

/**
 * City search that forgives accents and accepts other names (0.5.1, QA F8).
 * "Korce" finds Korçë, "Zurich" finds Zürich, "Tromso" Tromsø, "Reykjavik" Reykjavík,
 * and "London" / "Paris" find Londra / Parigi through CITY_ALIASES.
 */

/** Lower-case, accents removed, the letters NFD cannot split mapped by hand,
 * apostrophes / hyphens / dots treated as spaces, spaces collapsed. */
export function foldName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[øǿ]/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ł/g, 'l')
    .replace(/[đð]/g, 'd')
    .replace(/ı/g, 'i')
    .replace(/þ/g, 'th')
    .replace(/[’‘'`´.\-‐–]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface IndexedCity {
  city: City;
  /** folded names: [0] is the dataset name, then the aliases */
  keys: string[];
  /** the aliases in their display form, same order as keys[1..] */
  aliases: string[];
}

export interface CityMatch {
  city: City;
  /** set when the visitor's text matched another name, e.g. "London" for Londra */
  via?: string;
}

export function buildCityIndex(cities: readonly City[]): IndexedCity[] {
  const aliasMap = new Map<string, string[]>();
  for (const [name, country, ...aliases] of CITY_ALIASES) aliasMap.set(`${name}|${country}`, aliases);
  return cities.map((city) => {
    const aliases = aliasMap.get(`${city.name}|${city.country}`) ?? [];
    return { city, keys: [foldName(city.name), ...aliases.map(foldName)], aliases };
  });
}

export function searchCities(index: readonly IndexedCity[], query: string, max = 10): CityMatch[] {
  const q = foldName(query);
  if (q.length < 2) return [];
  const scored: Array<{ match: CityMatch; score: number }> = [];
  for (const entry of index) {
    let best = 0;
    let via: string | undefined;
    entry.keys.forEach((key, k) => {
      let s = 0;
      if (key === q) s = 10000;
      else if (key.startsWith(q)) s = 5000;
      else if (key.includes(q)) s = 1000;
      if (s > best) { best = s; via = k === 0 ? undefined : entry.aliases[k - 1]; }
    });
    if (!best) continue;
    const pop = Math.log10(entry.city.pop + 10);
    let score = best + pop * (best >= 5000 ? 100 : 50);
    if (entry.city.country === 'IT') score += 500;
    scored.push({ match: via ? { city: entry.city, via } : { city: entry.city }, score });
  }
  scored.sort((a, b) => b.score - a.score || b.match.city.pop - a.match.city.pop);
  return scored.slice(0, max).map((s) => s.match);
}
