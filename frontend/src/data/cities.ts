/**
 * City dataset is shipped as a compact JSON next to the bundle and fetched on
 * demand. The runtime expands the tuple form into typed City objects on first
 * load and caches them in memory.
 */

export interface City {
  name: string;
  region: string;
  country: string;
  lat: number;
  lng: number;
  tz: string;
  pop: number;
}

interface CompactDataset {
  tzs: string[];
  cities: ReadonlyArray<readonly [string, string, string, number, number, number, number]>;
}

let _cache: readonly City[] | null = null;
let _pending: Promise<readonly City[]> | null = null;

export function loadCities(): Promise<readonly City[]> {
  if (_cache) return Promise.resolve(_cache);
  if (_pending) return _pending;

  _pending = (async () => {
    const url = new URL('./cities.json', import.meta.url).href;
    const response = await fetch(url);
    if (!response.ok) {
      _pending = null;
      throw new Error(`Cities load failed (${response.status})`);
    }
    const data = (await response.json()) as CompactDataset;
    const tzs = data.tzs;
    const cities: City[] = new Array(data.cities.length);
    for (let i = 0; i < data.cities.length; i++) {
      const [name, region, country, lat, lng, tzIndex, pop] = data.cities[i]!;
      cities[i] = { name, region, country, lat, lng, tz: tzs[tzIndex] ?? 'UTC', pop };
    }
    _cache = cities;
    _pending = null;
    return cities;
  })();

  return _pending;
}

export function citiesSnapshot(): readonly City[] {
  return _cache ?? [];
}

export function citiesReady(): boolean {
  return _cache !== null;
}
