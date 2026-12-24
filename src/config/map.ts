// Configuració única del mapa. Per canviar l'estil base (CARTO Positron,
// o un altre estil vectorial) només cal tocar `basemapStyleUrl`.
//
// Si CARTO demana una clau, no l'escriguis en cap fitxer versionat: posa la
// URL completa amb la clau a `.env` (ignorat per Git) com a
// `PUBLIC_MAP_STYLE_URL`, o com a variable d'entorn del servei de publicació.
import { dataUrl } from './paths';

const DEFAULT_BASEMAP_STYLE_URL =
  'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

// Opcions de rendiment compartides pels mapes MapLibre. En mòbil es limita el
// pixel ratio (evita renderitzar a 3x), es redueix la memòria de tessel·les i
// es desactiven efectes que no aporten res en una vista estàtica.
export function mapPerformanceOptions(): {
  pixelRatio: number;
  maxTileCacheSize: number;
  fadeDuration: number;
  antialias: boolean;
  refreshExpiredTiles: boolean;
} {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const isMobile =
    typeof window !== 'undefined' &&
    (window.matchMedia('(max-width: 47.999rem)').matches ||
      window.matchMedia('(pointer: coarse)').matches);
  return {
    pixelRatio: Math.min(dpr, 2),
    maxTileCacheSize: isMobile ? 40 : 100,
    fadeDuration: 0,
    antialias: false,
    refreshExpiredTiles: false,
  };
}

export const MAP_CONFIG = {
  basemapStyleUrl:
    (import.meta.env.PUBLIC_MAP_STYLE_URL as string | undefined) ||
    DEFAULT_BASEMAP_STYLE_URL,

  treesPmtilesUrl: dataUrl('trees.pmtiles'),
  treesSourceLayer: 'trees',

  // Límit de la ciutat (bretxa dels polígons oficials de Barcelona).
  bounds: [
    [2.0523, 41.317],
    [2.2281, 41.4684],
  ] as [[number, number], [number, number]],
  // Límit de desplaçament: una mica més ampli que la ciutat per poder-ne veure
  // la vora, però prou ajustat per evitar que un gest accidental surti de Barcelona.
  maxBounds: [
    [2.0323, 41.297],
    [2.2481, 41.4884],
  ] as [[number, number], [number, number]],
  center: [2.14, 41.3927] as [number, number],
  minZoomFloor: 10,
  maxZoom: 19,
  initialMaxZoom: 13.5,
  fitPadding: 20,

  geocoderEndpoint: 'https://nominatim.openstreetmap.org/search',

  scopeLabels: {
    viari: 'Viari',
    zona: 'Zona',
    parcs: 'Parcs',
  } as Record<string, string>,

  treeColor: '#333333',
  treeAttribution:
    'Dades: <a href="https://opendata-ajuntament.barcelona.cat/data/ca/dataset/arbrat-viari" target="_blank" rel="noreferrer">Ajuntament de Barcelona</a> (CC BY 4.0)',
};

export function mapBaseOptions(
  overrides: {
    zoom?: number;
    maxZoom?: number;
    fitBoundsOptions?: { padding: number; maxZoom?: number };
  } = {},
) {
  return {
    center: MAP_CONFIG.center,
    zoom: overrides.zoom ?? 11.5,
    minZoom: MAP_CONFIG.minZoomFloor,
    maxZoom: overrides.maxZoom ?? MAP_CONFIG.maxZoom,
    maxPitch: 0,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    bounds: MAP_CONFIG.bounds,
    maxBounds: MAP_CONFIG.maxBounds,
    fitBoundsOptions: overrides.fitBoundsOptions ?? {
      padding: MAP_CONFIG.fitPadding,
      maxZoom: MAP_CONFIG.initialMaxZoom,
    },
    ...mapPerformanceOptions(),
  };
}
