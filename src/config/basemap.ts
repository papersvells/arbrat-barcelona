// Filtra l'estil base de CARTO Positron per treure les etiquetes de ciutats,
// pobles, països, estats i continents, mantenint els barris (place_suburbs) i
// els noms de carrers (roadname_*).
export function removePlaceLayers<T extends { layers?: any[] }>(style: T): T {
  if (!style || !Array.isArray(style.layers)) return style;
  style.layers = style.layers.filter((layer: any) => {
    if (!layer || typeof layer !== 'object') return true;
    if (layer['source-layer'] !== 'places') return true;
    return layer.id === 'place_suburbs';
  });
  return style;
}
