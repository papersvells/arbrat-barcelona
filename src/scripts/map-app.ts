import { loadSpeciesData } from './data-store';
import { BASE_URL, dataUrl } from '../config/paths';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Protocol } from 'pmtiles';
import { MAP_CONFIG, mapPerformanceOptions } from '../config/map';
import { removePlaceLayers } from '../config/basemap';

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
  const style = removePlaceLayers(structuredClone(rawStyle));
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
      id: 'notables',
      type: 'circle',
      source: 'notables',
      paint: {
        'circle-color': '#8a4b08',
        'circle-opacity': 0.95,
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          10,
          4.5,
          14,
          6,
          17,
          8,
        ],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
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
    notables: {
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

  const notable = document.getElementById('tree-notable');
  const notableName = document.getElementById('tree-notable-name');
  const notableMeta = document.getElementById('tree-notable-meta');
  const notablePhoto = document.getElementById('tree-notable-photo') as HTMLImageElement | null;
  const notableDescription = document.getElementById('tree-notable-description');
  const notableLink = document.getElementById('tree-notable-link') as HTMLAnchorElement | null;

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
    if (notable) notable.hidden = true;
    delete sheet.dataset.hasSelection;
    updateSelectedSource(EMPTY_FC);
  };

  const selectTree = (feature: TreeFeature) => {
    const props = feature.properties || {};
    if (notable) notable.hidden = true;
    if (details) details.hidden = false;
    setField('codi', props.codi);
    setField('especie', text(props.catala) || text(props.cientific));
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

  const showNotable = (tree: any) => {
    if (!notable) return;
    updateSelectedSource(EMPTY_FC);
    if (eyebrow) eyebrow.textContent = 'Arbre notable seleccionat';
    if (empty) empty.hidden = true;
    if (details) details.hidden = true;
    notable.hidden = false;
    if (notableName) notableName.textContent = text(tree.nom) || 'Arbre notable';
    const metaParts = [
      [text(tree.catala), text(tree.cientific)].filter(Boolean).join(' · '),
      [text(tree.adreca), text(tree.barri), text(tree.districte)].filter(Boolean).join(' · '),
      text(tree.proteccio),
    ].filter(Boolean);
    if (notableMeta) notableMeta.textContent = metaParts.join(' — ');
    const description = text(tree.descripcio);
    if (notableDescription) {
      notableDescription.textContent =
        description.length > 280 ? `${description.slice(0, 277).trimEnd()}…` : description;
      notableDescription.hidden = !description;
    }
    const photo = Array.isArray(tree.fotos) && tree.fotos.length ? tree.fotos[0] : null;
    if (notablePhoto) {
      const src = photo ? text(photo.thumb) || text(photo.url) : '';
      if (src) {
        notablePhoto.src = src;
        notablePhoto.alt = text(tree.nom);
        notablePhoto.hidden = false;
        notablePhoto.onerror = () => {
          notablePhoto.hidden = true;
        };
      } else {
        notablePhoto.hidden = true;
        notablePhoto.removeAttribute('src');
      }
    }
    if (notableLink) {
      notableLink.href = `${BASE_URL}arbres-notables/#${encodeURIComponent(text(tree.id))}`;
    }
    sheet.dataset.hasSelection = 'true';
  };

  return { showNotable };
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

interface SpeciesFilterEntry {
  key: string;
  name: string;
  scientific: string;
  search: string;
  total: number;
}

const SCIENTIFIC_SYNONYMS: Record<string, string[]> = {
  'platanus x acerifolia': ['platanus x hispanica', 'platanus hispanica', 'platanus acerifolia'],
  'melia azedarach': ['melia azederach'],
};

function normalizeSearch(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function scientificAliases(entry: SpeciesFilterEntry): string[] {
  const raw = [
    entry.scientific,
    entry.key,
    ...(SCIENTIFIC_SYNONYMS[entry.key] ?? []),
  ];
  const aliases = new Set<string>();
  for (const value of raw) {
    const base = value.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!base) continue;
    aliases.add(base.replaceAll('×', 'x'));
    aliases.add(base.replace(/(^|\s)x(?=\s|$)/g, '$1×'));
  }
  return [...aliases];
}

function setupSpeciesFilter(map: maplibregl.Map) {
  const group = document.querySelector<HTMLElement>('.species-filter-group');
  const input = document.getElementById('species-filter-input') as HTMLInputElement | null;
  const clearButton = document.getElementById('species-filter-clear') as HTMLButtonElement | null;
  const results = document.getElementById('species-filter-results');
  const note = document.getElementById('species-filter-note');
  if (!group || !input || !results) return;

  const DEFAULT_NOTE = 'Filtra el mapa per una espècie';
  let entries: SpeciesFilterEntry[] = [];
  let matches: SpeciesFilterEntry[] = [];
  let activeIndex = -1;
  let activeAliases: string[] | null = null;

  const setNote = (message: string) => {
    if (note) note.textContent = message;
  };

  const syncFilter = () => {
    if (!map.getLayer('trees')) return;
    map.setFilter(
      'trees',
      activeAliases ? (['in', ['downcase', ['get', 'cientific']], ['literal', activeAliases]] as any) : null,
    );
  };
  map.on('load', syncFilter);

  const closeResults = () => {
    results.hidden = true;
    results.replaceChildren();
    matches = [];
    activeIndex = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };

  const updateActiveOption = () => {
    const buttons = results.querySelectorAll<HTMLButtonElement>('.search-result');
    buttons.forEach((button, index) => {
      const isActive = index === activeIndex;
      button.setAttribute('aria-selected', String(isActive));
      button.classList.toggle('is-active', isActive);
    });
    const active = buttons[activeIndex];
    if (active) {
      input.setAttribute('aria-activedescendant', active.id);
      active.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  };

  const choose = (entry: SpeciesFilterEntry) => {
    activeAliases = scientificAliases(entry);
    syncFilter();
    input.value = entry.name;
    if (clearButton) clearButton.hidden = false;
    setNote(`Filtrat: ${entry.name}. Es mostren només els punts d’aquesta espècie.`);
    closeResults();
  };

  const clearFilter = () => {
    activeAliases = null;
    syncFilter();
    input.value = '';
    if (clearButton) clearButton.hidden = true;
    setNote(DEFAULT_NOTE);
    closeResults();
  };

  const renderMatches = (queryValue: string) => {
    if (!entries.length) return;
    const query = normalizeSearch(queryValue);
    if (!query) {
      matches = [...entries].sort((a, b) => b.total - a.total).slice(0, 12);
    } else {
      const tokens = query.split(/\s+/).filter(Boolean);
      matches = entries
        .filter((entry) => tokens.every((token) => entry.search.includes(token)))
        .sort((a, b) => {
          const aStarts = normalizeSearch(a.name).startsWith(query) ? 0 : 1;
          const bStarts = normalizeSearch(b.name).startsWith(query) ? 0 : 1;
          return aStarts - bStarts || b.total - a.total || a.name.localeCompare(b.name, 'ca');
        })
        .slice(0, 12);
    }
    activeIndex = matches.length ? 0 : -1;
    results.replaceChildren();
    if (!matches.length) {
      const li = document.createElement('li');
      li.className = 'control-note species-filter-empty';
      li.textContent = 'Cap espècie trobada.';
      results.appendChild(li);
      results.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      return;
    }
    matches.forEach((entry, index) => {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `species-filter-option-${index}`;
      button.className = 'search-result';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', 'false');
      const name = document.createElement('span');
      name.textContent = entry.name;
      button.appendChild(name);
      if (entry.scientific && normalizeSearch(entry.scientific) !== normalizeSearch(entry.name)) {
        const sci = document.createElement('span');
        sci.className = 'search-result__sci';
        sci.textContent = entry.scientific;
        button.appendChild(sci);
      }
      button.addEventListener('click', () => choose(entry));
      button.addEventListener('mouseenter', () => {
        activeIndex = index;
        updateActiveOption();
      });
      li.appendChild(button);
      results.appendChild(li);
    });
    results.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    updateActiveOption();
  };

  input.addEventListener('focus', () => renderMatches(input.value));
  input.addEventListener('input', () => renderMatches(input.value));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeResults();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.hidden) renderMatches(input.value);
      if (!matches.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      activeIndex = (activeIndex + step + matches.length) % matches.length;
      updateActiveOption();
      return;
    }
    if (event.key === 'Enter' && !results.hidden && matches.length) {
      event.preventDefault();
      choose(matches[activeIndex >= 0 ? activeIndex : 0]);
    }
  });
  clearButton?.addEventListener('click', () => {
    clearFilter();
    input.focus();
  });
  document.addEventListener('click', (event) => {
    if (!group.contains(event.target as Node)) closeResults();
  });

  void (async () => {
    try {
      const data = await loadSpeciesData<{
        species: Record<
          string,
          {
            scientific?: string;
            catalan?: string;
            castella?: string;
            values?: { total?: Array<number | null> };
          }
        >;
      }>();
      entries = Object.entries(data.species).map(([key, entry]) => {
        const scientific = text(entry.scientific) || key;
        const catalan = text(entry.catalan);
        const name = (catalan && catalan !== '-' ? catalan : '') || scientific;
        const totals = entry.values?.total ?? [];
        const last = totals[totals.length - 1];
        return {
          key,
          name,
          scientific,
          search: normalizeSearch([catalan, scientific, key].join(' ')),
          total: typeof last === 'number' && Number.isFinite(last) ? last : 0,
        };
      });
      const requested = new URLSearchParams(window.location.search).get('especie');
      if (requested) {
        const match = entries.find((entry) => entry.key === requested);
        if (match) choose(match);
      }
    } catch (error) {
      console.error(error);
      setNote('No s’ha pogut carregar la llista d’espècies. Torna-ho a provar més tard.');
    }
  })();
}

function setupNotables(
  map: maplibregl.Map,
  sheet: { showNotable: (tree: any) => void } | null,
) {
  const toggle = document.getElementById('notables-toggle') as HTMLButtonElement | null;
  const note = document.getElementById('notables-toggle-note');
  let visible = true;
  let byId = new Map<string, any>();
  let loaded = false;
  let loading: Promise<void> | null = null;

  const setNote = (message: string) => {
    if (note) note.textContent = message;
  };
  const setVisible = (value: boolean) => {
    visible = value;
    if (map.getLayer('notables')) {
      map.setLayoutProperty('notables', 'visibility', value ? 'visible' : 'none');
    }
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(value));
      toggle.textContent = value ? 'Arbres notables' : 'Mostra els arbres notables';
    }
    setNote(value ? 'Capa de punts notables activada' : 'Capa de punts notables amagada');
  };
  toggle?.addEventListener('click', () => {
    const next = !visible;
    setVisible(next);
    if (next) void loadNotables();
  });

  const findNotableAt = (point: maplibregl.Point) => {
    if (!visible || !map.getLayer('notables')) return null;
    const radius = 12;
    const box: [maplibregl.PointLike, maplibregl.PointLike] = [
      [point.x - radius, point.y - radius],
      [point.x + radius, point.y + radius],
    ];
    const features = map.queryRenderedFeatures(box, { layers: ['notables'] }) as any[];
    if (!features.length) return null;
    let best = features[0];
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
    const id = text(best.properties?.id);
    return byId.get(id) || best.properties || null;
  };

  map.on('click', (event) => {
    const tree = findNotableAt(event.point);
    if (tree) sheet?.showNotable(tree);
  });
  map.on('mousemove', (event) => {
    if (!visible || !map.getLayer('notables')) return;
    const tree = findNotableAt(event.point);
    if (tree) map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', 'notables', () => {
    map.getCanvas().style.cursor = '';
  });

  function loadNotables(): Promise<void> {
    if (loaded) return Promise.resolve();
    if (loading) return loading;
    loading = (async () => {
      try {
        const response = await fetch(dataUrl('notable_trees.json'), {
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const trees = Array.isArray(data.trees) ? data.trees : [];
        byId = new Map(trees.map((tree: any) => [text(tree.id), tree]));
        const fc = {
          type: 'FeatureCollection',
          features: trees
            .filter((tree: any) => Number.isFinite(tree.lat) && Number.isFinite(tree.lon))
            .map((tree: any) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [tree.lon, tree.lat] },
              properties: { id: tree.id, nom: tree.nom },
            })),
        };
        const apply = () => {
          const source = map.getSource('notables');
          if (source && 'setData' in source) (source as maplibregl.GeoJSONSource).setData(fc as any);
          else map.once('load', apply);
          if (map.getLayer('notables')) {
            map.setLayoutProperty('notables', 'visibility', visible ? 'visible' : 'none');
          }
        };
        if (map.isStyleLoaded()) apply();
        else map.once('load', apply);
        loaded = true;

        const requested = new URLSearchParams(window.location.search).get('notable');
        if (requested && byId.has(requested)) {
          const tree = byId.get(requested);
          const go = () => {
            map.flyTo({ center: [tree.lon, tree.lat], zoom: 16, duration: 900, essential: true });
            sheet?.showNotable(tree);
          };
          if (map.isStyleLoaded()) go();
          else map.once('load', go);
        }
      } catch (error) {
        console.error(error);
        loading = null;
        setNote('No s’han pogut carregar els arbres notables.');
      }
    })();
    return loading;
  }

  const requestedNotable = new URLSearchParams(window.location.search).get('notable');
  const scheduleNotables = () => {
    if (requestedNotable) {
      void loadNotables();
      return;
    }
    const idle = () => void loadNotables();
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(idle, { timeout: 2500 });
    } else {
      window.setTimeout(idle, 600);
    }
  };
  if (map.isStyleLoaded()) scheduleNotables();
  else map.once('load', scheduleNotables);

  setVisible(true);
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
      ...mapPerformanceOptions(),
    });
    // El zoom mínim s'ajusta a la mida de la finestra perquè tot Barcelona
    // quedi visible sense poder-se allunyar més enllà dels límits municipals.
    map.setMinZoom(MAP_CONFIG.minZoomFloor);
    map.touchZoomRotate.disableRotation();
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }),
      'top-right',
    );

    const sheet = setupTreeSheet(map);
    setupNotables(map, sheet);
    setupLocateButton(map);
    setupStreetSearch(map);
    setupSpeciesFilter(map);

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
