import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Protocol } from 'pmtiles';
import { MAP_CONFIG } from '../config/map';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

const EMPTY_FC = { type: 'FeatureCollection', features: [] } as const;

type TreeFeature = maplibregl.MapGeoJSONFeature & {
  geometry: GeoJSON.Point;
  properties: Record<string, unknown>;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
}

function sanitizeBasemapStyle(rawStyle: any, treesUrl: string): any {
  const style = structuredClone(rawStyle);
  const nonSymbolLayers: any[] = [];
  const symbolLayers: any[] = [];

  for (const layer of style.layers || []) {
    if (layer.type === 'symbol') {
      symbolLayers.push(layer);
      continue;
    }

    // Positron porta una capa `building-top` desplaçada que simula un lleuger
    // relleu. La treiem perquè els edificis quedin completament plans.
    if (layer.id === 'building-top') continue;

    if (layer.type === 'fill-extrusion') {
      const paint = layer.paint || {};
      nonSymbolLayers.push({
        ...layer,
        type: 'fill',
        paint: {
          'fill-color': paint['fill-extrusion-color'] || '#dfdfdf',
          'fill-opacity': 1,
          ...(paint['fill-outline-color']
            ? { 'fill-outline-color': paint['fill-outline-color'] }
            : {}),
        },
      });
      continue;
    }

    if (layer.type === 'fill' && layer.paint && 'fill-translate' in layer.paint) {
      layer.paint = { ...layer.paint, 'fill-translate': [0, 0] };
    }
    nonSymbolLayers.push(layer);
  }

  const treeLayers = [
    {
      id: 'trees',
      type: 'circle',
      source: 'trees',
      'source-layer': MAP_CONFIG.treesSourceLayer,
      minzoom: MAP_CONFIG.minZoomFloor,
      paint: {
        'circle-color': MAP_CONFIG.treeColor,
        'circle-opacity': 0.78,
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          11,
          1.1,
          13,
          1.5,
          15,
          2.3,
          17,
          3.4,
          19,
          4.5,
        ],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          11,
          0,
          14,
          0.35,
          16,
          0.8,
        ],
      },
    },
    {
      id: 'selected-tree',
      type: 'circle',
      source: 'selected-tree',
      paint: {
        'circle-color': '#ffffff',
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          11,
          4,
          15,
          7,
          19,
          10,
        ],
        'circle-stroke-color': '#000000',
        'circle-stroke-width': 2,
      },
    },
  ];

  style.sources = {
    ...style.sources,
    trees: {
      type: 'vector',
      url: `pmtiles://${treesUrl}`,
      minzoom: MAP_CONFIG.minZoomFloor,
      maxzoom: 15,
      attribution: MAP_CONFIG.treeAttribution,
    },
    'selected-tree': {
      type: 'geojson',
      data: EMPTY_FC,
    },
  };
  // Els arbres queden per sobre de vies i edificis, i per sota de tots els rètols.
  style.layers = [...nonSymbolLayers, ...treeLayers, ...symbolLayers];
  return style;
}

async function loadBasemapStyle(url: string, treesUrl: string): Promise<any> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`No s'ha pogut carregar l'estil del mapa (${response.status})`);
  }
  return sanitizeBasemapStyle(await response.json(), treesUrl);
}

function setupTreeSheet(map: maplibregl.Map) {
  const sheet = document.querySelector<HTMLElement>('.tree-sheet');
  if (!sheet) return;

  const eyebrow = document.getElementById('tree-sheet-eyebrow');
  const empty = document.getElementById('tree-sheet-empty');
  const details = document.getElementById('tree-details');
  const fields: Record<string, HTMLElement | null> = {
    codi: document.getElementById('tree-field-codi'),
    especie: document.getElementById('tree-field-especie'),
    cientific: document.getElementById('tree-field-cientific'),
    ambit: document.getElementById('tree-field-ambit'),
    territori: document.getElementById('tree-field-territori'),
    adreca: document.getElementById('tree-field-adreca'),
    plantacio: document.getElementById('tree-field-plantacio'),
    categoria: document.getElementById('tree-field-categoria'),
    catalogacio: document.getElementById('tree-field-catalogacio'),
    espai: document.getElementById('tree-field-espai'),
    tipusReg: document.getElementById('tree-field-tipus-reg'),
    tipusAigua: document.getElementById('tree-field-tipus-aigua'),
    coordenades: document.getElementById('tree-field-coordenades'),
  };

  const setField = (name: string, value: unknown) => {
    const element = fields[name];
    if (!element) return;
    const result = text(value);
    const missing = !result || /^(no informat|sense informar)$/i.test(result);
    element.textContent = missing ? '' : result;
    const row = element.closest<HTMLElement>('.fact-list__row');
    if (row) row.hidden = missing;
  };

  let selectedSource: maplibregl.GeoJSONSource | null = null;
  const updateSelectedSource = (data: any) => {
    if (!selectedSource) {
      const source = map.getSource('selected-tree');
      if (source && 'setData' in source) selectedSource = source as maplibregl.GeoJSONSource;
    }
    selectedSource?.setData(data);
  };

  const clearSelection = () => {
    if (eyebrow) eyebrow.textContent = 'Cap arbre seleccionat';
    if (empty) empty.hidden = false;
    if (details) details.hidden = true;
    delete sheet.dataset.hasSelection;
    updateSelectedSource(EMPTY_FC);
  };

  const selectTree = (feature: TreeFeature) => {
    const props = feature.properties || {};
    setField('codi', props.codi);
    setField('especie', text(props.catala) || text(props.castella));
    setField('cientific', props.cientific);
    setField('ambit', MAP_CONFIG.scopeLabels[text(props.ambit)] || props.ambit);
    setField('territori', [text(props.barri), text(props.districte)].filter(Boolean).join(' · '));
    setField('adreca', props.adreca);
    setField('plantacio', props.plantacio);
    setField('categoria', props.categoria);
    setField('catalogacio', props.catalogacio);
    setField('espai', props.espai);
    setField('tipusReg', props.tipus_reg);
    setField('tipusAigua', props.tipus_aigua);

    const coords = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : null;
    if (coords && Number.isFinite(coords[0]) && Number.isFinite(coords[1])) {
      setField('coordenades', `${coords[1].toFixed(6)}, ${coords[0].toFixed(6)}`);
      updateSelectedSource({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [coords[0], coords[1]] },
        properties: {},
      });
    } else {
      setField('coordenades', '');
      updateSelectedSource(EMPTY_FC);
    }

    if (eyebrow) eyebrow.textContent = 'Arbre seleccionat';
    if (empty) empty.hidden = true;
    if (details) details.hidden = false;
    sheet.dataset.hasSelection = 'true';
  };

  const findTreeAt = (point: maplibregl.Point): TreeFeature | null => {
    const radius = 10;
    const box: [maplibregl.PointLike, maplibregl.PointLike] = [
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ];
    const features = map.queryRenderedFeatures(box, { layers: ['trees'] }) as TreeFeature[];
    if (!features.length) return null;
    let best: TreeFeature = features[0];
    let bestDistance = Infinity;
    for (const feature of features) {
      const coords = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : null;
      if (!coords) continue;
      const projected = map.project([coords[0], coords[1]]);
      const distance = Math.hypot(projected.x - point.x, projected.y - point.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = feature;
      }
    }
    return best;
  };

  map.on('click', (event) => {
    const feature = findTreeAt(event.point);
    if (feature) {
      selectTree(feature);
    } else {
      clearSelection();
    }
  });

  map.on('mousemove', 'trees', () => {
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'trees', () => {
    map.getCanvas().style.cursor = '';
  });
  clearSelection();
}

function setupLocateButton(map: maplibregl.Map) {
  const button = document.getElementById('locate-button') as HTMLButtonElement | null;
  const note = document.getElementById('locate-button-note');
  if (!button) return;

  const setNote = (message: string) => {
    if (note) note.textContent = message;
  };
  let visitorMarker: maplibregl.Marker | null = null;

  const placeVisitor = (lon: number, lat: number, accuracy: number) => {
    if (visitorMarker) {
      visitorMarker.setLngLat([lon, lat]);
    } else {
      const element = document.createElement('div');
      element.className = 'visitor-marker';
      element.setAttribute('role', 'img');
      element.setAttribute('aria-label', 'La teva ubicació');
      visitorMarker = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat([lon, lat])
        .addTo(map);
    }
    const roundedAccuracy = Number.isFinite(accuracy) ? Math.round(accuracy) : null;
    setNote(
      roundedAccuracy
        ? `Ubicació mostrada al mapa (precisió ±${roundedAccuracy} m). No s’ha enviat enlloc.`
        : 'Ubicació mostrada al mapa. No s’ha enviat enlloc.',
    );
  };

  button.addEventListener('click', () => {
    if (!('geolocation' in navigator)) {
      setNote('Aquest navegador no permet obtenir la ubicació.');
      return;
    }
    button.disabled = true;
    setNote('Calculant la ubicació al teu dispositiu…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        button.disabled = false;
        const { latitude, longitude, accuracy } = position.coords;
        const [[minLon, minLat], [maxLon, maxLat]] = MAP_CONFIG.bounds;
        if (longitude < minLon || longitude > maxLon || latitude < minLat || latitude > maxLat) {
          setNote('La teva ubicació és fora de la zona de Barcelona. No s’ha enviat enlloc.');
          return;
        }
        placeVisitor(longitude, latitude, accuracy);
        map.flyTo({
          center: [longitude, latitude],
          zoom: Math.max(map.getZoom(), 15),
          duration: 900,
          essential: true,
        });
      },
      (error) => {
        button.disabled = false;
        if (error.code === error.PERMISSION_DENIED) {
          setNote('No s’ha permès l’accés a la ubicació.');
        } else if (error.code === error.TIMEOUT) {
          setNote('No s’ha pogut obtenir la ubicació a temps.');
        } else {
          setNote('No s’ha pogut obtenir la ubicació.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });

}

function setupStreetSearch(map: maplibregl.Map) {
  const form = document.getElementById('street-search-form') as HTMLFormElement | null;
  const input = document.getElementById('street-search-input') as HTMLInputElement | null;
  const results = document.getElementById('street-search-results');
  const note = document.getElementById('street-search-note');
  if (!form || !input || !results) return;

  let controller: AbortController | null = null;
  const setNote = (message: string) => {
    if (note) note.textContent = message;
  };
  const closeResults = () => {
    results.hidden = true;
    results.replaceChildren();
  };

  const chooseResult = (item: any) => {
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    const bbox = Array.isArray(item.boundingbox)
      ? item.boundingbox.map((value: string) => Number(value))
      : null;
    if (bbox && bbox.length === 4 && bbox.every(Number.isFinite)) {
      const [south, north, west, east] = bbox;
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding: 60, maxZoom: 17, duration: 800, essential: true },
      );
    } else if (Number.isFinite(lat) && Number.isFinite(lon)) {
      map.flyTo({ center: [lon, lat], zoom: 16, duration: 800, essential: true });
    }
    const shortName = text(item.name) || text(item.display_name).split(',')[0] || text(item.display_name);
    input.value = shortName;
    closeResults();
    setNote(`Adreça trobada: ${shortName}`);
  };

  const renderResults = (items: any[]) => {
    results.replaceChildren();
    if (!items.length) {
      results.hidden = true;
      setNote('Cap adreça trobada dins de Barcelona.');
      return;
    }
    for (const item of items) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      button.textContent = text(item.display_name);
      button.addEventListener('click', () => chooseResult(item));
      li.appendChild(button);
      results.appendChild(li);
    }
    results.hidden = false;
    setNote(`${items.length} resultat${items.length === 1 ? '' : 's'}. Tria’n un.`);
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (query.length < 3) {
      closeResults();
      setNote('Escriu almenys 3 caràcters per cercar una adreça.');
      return;
    }
    controller?.abort();
    controller = new AbortController();
    const [[minLon, minLat], [maxLon, maxLat]] = MAP_CONFIG.bounds;
    const params = new URLSearchParams({
      q: query,
      format: 'jsonv2',
      limit: '5',
      countrycodes: 'es',
      viewbox: `${minLon},${maxLat},${maxLon},${minLat}`,
      bounded: '1',
      'accept-language': 'ca',
    });
    setNote('Cercant adreces…');
    closeResults();
    try {
      const response = await fetch(`${MAP_CONFIG.geocoderEndpoint}?${params}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const items = await response.json();
      if (!Array.isArray(items)) throw new Error('Resposta inesperada');
      renderResults(items);
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
      setNote('No s’ha pogut cercar ara mateix. Torna-ho a provar.');
    }
  });

  input.addEventListener('input', () => {
    if (results && !results.hidden) closeResults();
    if (!input.value.trim()) setNote('Cerca una adreça de Barcelona (carrer i número)');
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeResults();
  });
}

async function initMap() {
  const container = document.getElementById('map');
  const status = document.getElementById('map-status');
  if (!container) return;

  const protocol = new Protocol();
  maplibregl.addProtocol('pmtiles', protocol.tile);

  try {
    const treesUrl = new URL(MAP_CONFIG.treesPmtilesUrl, document.baseURI).href;
    const style = await loadBasemapStyle(MAP_CONFIG.basemapStyleUrl, treesUrl);
    const map = new maplibregl.Map({
      container,
      style,
      center: MAP_CONFIG.center,
      zoom: 12.5,
      minZoom: MAP_CONFIG.minZoomFloor,
      maxZoom: MAP_CONFIG.maxZoom,
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: true,
      bounds: MAP_CONFIG.bounds,
      fitBoundsOptions: {
        padding: MAP_CONFIG.fitPadding,
        maxZoom: MAP_CONFIG.initialMaxZoom,
      },
    });
    // El zoom mínim s'ajusta a la mida de la finestra perquè tot Barcelona
    // quedi visible sense poder-se allunyar més enllà dels límits municipals.
    map.setMinZoom(MAP_CONFIG.minZoomFloor);
    map.touchZoomRotate.disableRotation();
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }),
      'top-right',
    );

    setupTreeSheet(map);
    setupLocateButton(map);
    setupStreetSearch(map);

    const reportState = () => {
      container.dataset.zoom = map.getZoom().toFixed(2);
      const center = map.getCenter();
      container.dataset.center = `${center.lng.toFixed(5)},${center.lat.toFixed(5)}`;
    };
    map.on('load', () => {
      container.dataset.mapLoaded = 'true';
      reportState();
    });
    map.on('idle', () => {
      if (status) status.hidden = true;
      container.dataset.mapReady = 'true';
      container.dataset.mapIdle = String(Date.now());
      reportState();
    });
    map.on('error', (event) => {
      console.error('MapLibre error:', event.error);
    });
  } catch (error) {
    console.error(error);
    if (status) {
      status.hidden = false;
      status.textContent =
        'No s’ha pogut carregar el mapa. Comprova la connexió i la configuració de l’estil.';
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void initMap());
} else {
  void initMap();
}
