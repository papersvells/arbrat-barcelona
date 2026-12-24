import { dataUrl } from '../config/paths';

const cache = new Map<string, Promise<unknown>>();

export function loadJson<T = any>(file: string): Promise<T> {
  const url = dataUrl(file);
  let promise = cache.get(url);
  if (!promise) {
    promise = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .catch((error) => {
        cache.delete(url);
        throw error;
      });
    cache.set(url, promise);
  }
  return promise as Promise<T>;
}

export function loadSpeciesData<T = any>(): Promise<T> {
  return loadJson<T>('species_timeseries.json').then((data) => {
    const species = (data as { species?: Record<string, { marker?: unknown }> } | null)?.species;
    if (!species || typeof species !== 'object') return data;
    for (const [key, entry] of Object.entries(species)) {
      if (entry && typeof entry === 'object' && entry.marker) delete species[key];
    }
    return data;
  });
}

export function loadScopeData<T = any>(): Promise<T> {
  return loadJson<T>('scope_timeseries.json');
}
