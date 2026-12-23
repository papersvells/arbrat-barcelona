// Configuració única del mapa. Per canviar l'estil base (CARTO Positron,
// o un altre estil vectorial) només cal tocar `basemapStyleUrl`.
//
// Si CARTO demana una clau, no l'escriguis en cap fitxer versionat: posa la
// URL completa amb la clau a `.env` (ignorat per Git) com a
// `PUBLIC_MAP_STYLE_URL`, o com a variable d'entorn del servei de publicació.
import { dataUrl } from './paths';

const DEFAULT_BASEMAP_STYLE_URL =
  'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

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
