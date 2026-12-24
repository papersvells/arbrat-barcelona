import { escapeHtml, formatNumber } from './format';
import { loadJson } from './data-store';
import { whenNearViewport } from './lazy';
import { MAP_CONFIG, mapBaseOptions } from '../config/map';
import { removePlaceLayers } from '../config/basemap';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Map as MapLibreMap, GeoJSONSource } from 'maplibre-gl';

type Level = 'barris' | 'districtes';
type MetricKey = 'green_m2_per_inhabitant' | 'green_m2_per_km2' | 'green_m2' | 'green_spaces';

interface GreenRow {
  codi: string;
  nom: string;
  codi_districte?: string;
  nom_districte?: string;
  population: number;
  area_km2: number;
  green_spaces: number;
  green_m2: number;
  green_m2_per_inhabitant: number | null;
  green_m2_per_km2: number | null;
}

interface GreenTotals {
  city: {
    population: number;
    area_km2: number;
    green_m2: number;
    green_m2_per_inhabitant: number | null;
    green_m2_per_km2: number | null;
  };
  parks_total: number;
  parks_barcelona: number;
  parks_outside_barcelona: number;
  parks_outside_by_municipi: Record<string, number>;
  parks_barcelona_gross_area_m2: number;
  parks_barcelona_geom_area_m2: number;
  parks_barcelona_intersected_area_m2: number;
  parks_barcelona_unmatched: string[];
  validation_ok: boolean;
  validation_errors: string[];
}

interface GreenData {
  meta: {
    source: string;
    source_year: number;
    license: string;
    min_area_ha: number;
    population_reference: string;
    population_source: string;
    area_method: string;
    note: string;
    totals: GreenTotals;
  };
  barris: Record<string, GreenRow>;
  districtes: Record<string, GreenRow>;
}

interface TerritoryRow {
  trees_per_1000_inhabitants: number | null;
}

interface TerritoryData {
  barris: Record<string, TerritoryRow>;
  districtes: Record<string, TerritoryRow>;
}

interface MapRow extends GreenRow {
  trees_per_1000_inhabitants: number | null;
}

interface FeatureCollectionLike {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: GeoJSON.Geometry;
  }>;
}

const LEVEL_LABELS: Record<Level, string> = {
  barris: 'Barris',
  districtes: 'Districtes',
};

const METRIC_LABELS: Record<MetricKey, string> = {
  green_m2_per_inhabitant: 'm² de verd per habitant',
  green_m2_per_km2: 'm² de verd per km²',
  green_m2: 'superfície de verd públic',
  green_spaces: 'nombre d’espais verds',
};

const METRIC_UNITS: Record<MetricKey, string> = {
  green_m2_per_inhabitant: ' m²/hab',
  green_m2_per_km2: ' m²/km²',
  green_m2: ' ha',
  green_spaces: ' espais',
};

const FILL_COLORS = ['#efefef', '#c9c9c9', '#9d9d9d', '#6c6c6c', '#333333'];

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function fmtDec(value: number, digits: number): string {
  return value.toLocaleString('ca-ES', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtHa(m2: number): string {
  return fmtDec(m2 / 10000, 1);
}

function fmtMetric(metric: MetricKey, value: number | null | undefined): string {
  if (!isNumber(value)) return '—';
  if (metric === 'green_m2_per_inhabitant') return fmtDec(value, 2);
  if (metric === 'green_m2_per_km2') return formatNumber(value);
  if (metric === 'green_m2') return fmtHa(value);
  return formatNumber(value);
}

function metricWithUnit(metric: MetricKey, value: number | null | undefined): string {
  if (!isNumber(value)) return '—';
  return `${fmtMetric(metric, value)}${METRIC_UNITS[metric]}`;
}

function quantileBreaks(values: number[], classes: number): number[] {
  const sorted = [...values].filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return [];
  const breaks: number[] = [];
  for (let index = 1; index < classes; index++) {
    const position = (index / classes) * (sorted.length - 1);
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    const value = sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
    if (!breaks.length || value > breaks[breaks.length - 1]) breaks.push(value);
  }
  return breaks;
}

function renderSummary(data: GreenData) {
  const totals = data.meta.totals;
  const city = totals.city;
  const rows = Object.values(data.barris);
  const zeroBarris = rows.filter((row) => row.green_m2 === 0).length;
  const ranked = [...rows]
    .filter((row) => isNumber(row.green_m2_per_inhabitant))
    .sort((a, b) => (b.green_m2_per_inhabitant as number) - (a.green_m2_per_inhabitant as number));
  const top = ranked[0];

  const intro = document.getElementById('green-summary-intro');
  const headline = document.getElementById('green-headline');
  const stats = document.getElementById('green-stats');
  const status = document.getElementById('green-status');
  const sources = document.getElementById('green-sources');
  if (!headline || !stats) return;

  if (intro) {
    intro.textContent = `Verd públic de més de ${data.meta.min_area_ha} ha (${data.meta.source_year}) · padró ${data.meta.population_reference.slice(0, 4)} · ${totals.parks_barcelona} espais dins de Barcelona`;
  }
  if (headline) {
    headline.textContent = top
      ? `Barcelona té ${metricWithUnit('green_m2_per_inhabitant', city.green_m2_per_inhabitant)} de verd públic de més de ${data.meta.min_area_ha} ha per habitant. ${top.nom} és el barri amb més (${metricWithUnit('green_m2_per_inhabitant', top.green_m2_per_inhabitant)}), i ${zeroBarris} barris no tenen cap espai inventariat de més de ${data.meta.min_area_ha} ha.`
      : 'No hi ha dades de verd públic per mostrar.';
  }
  if (status) {
    status.textContent = `Validació de les agregacions: ${totals.validation_ok ? 'correcta' : 'amb errors'}. ${totals.parks_outside_barcelona} espais de fora de Barcelona queden exclosos del càlcul.`;
  }
  if (sources) {
    sources.textContent = `Font: ${data.meta.source} (${data.meta.source_year}), llicència ${data.meta.license}. Població: ${data.meta.population_source}. Àrea: ${data.meta.area_method}`;
  }

  const statItems: Array<[string, string]> = [
    ['Verd públic > 0,5 ha', `${fmtHa(city.green_m2)} ha`],
    ['Per habitant', metricWithUnit('green_m2_per_inhabitant', city.green_m2_per_inhabitant)],
    ['Per km²', metricWithUnit('green_m2_per_km2', city.green_m2_per_km2)],
    ['Espais a Barcelona', formatNumber(totals.parks_barcelona)],
    ['Barris sense espai > 0,5 ha', formatNumber(zeroBarris)],
    ['Població', formatNumber(city.population)],
  ];
  stats.innerHTML = statItems
    .map(
      ([label, value]) =>
        `<li class="green-stat"><span class="green-stat__label">${escapeHtml(label)}</span><strong class="green-stat__value">${escapeHtml(value)}</strong></li>`,
    )
    .join('');
}

function setupMap(data: GreenData, territory: TerritoryData | null) {
  const levelSelect = document.getElementById('green-level') as HTMLSelectElement | null;
  const metricSelect = document.getElementById('green-metric') as HTMLSelectElement | null;
  const legend = document.getElementById('green-legend');
  const mapContainer = document.getElementById('green-map');
  const mapWrap = mapContainer?.closest<HTMLElement>('.territory-metrics__map-wrap');
  const tooltip = document.getElementById('green-tooltip');
  const status = document.getElementById('green-map-status');
  const headline = document.getElementById('green-map-headline');
  const tableContainer = document.getElementById('green-table');
  const intro = document.getElementById('green-map-intro');
  if (!levelSelect || !metricSelect || !legend || !mapContainer || !tableContainer) return;

  const setStatus = (message: string) => {
    if (!status) return;
    status.textContent = message;
    status.hidden = !message;
  };

  let map: MapLibreMap | null = null;
  let mapReady = false;
  let renderedLevel: Level | null = null;
  const datasets: Partial<Record<Level, FeatureCollectionLike>> = {};
  const loading: Partial<Record<Level, Promise<void>>> = {};

  const GEO_FILES: Record<Level, string> = {
    barris: 'territoris_barris.geojson',
    districtes: 'territoris_districtes.geojson',
  };

  const currentLevel = () => levelSelect.value as Level;
  const currentMetric = () => metricSelect.value as MetricKey;

  const rowsFor = (level: Level): MapRow[] =>
    Object.values(data[level]).map((row) => ({
      ...row,
      trees_per_1000_inhabitants:
        territory?.[level]?.[row.codi]?.trees_per_1000_inhabitants ?? null,
    }));

  const mergeCollection = (collection: FeatureCollectionLike, level: Level) => {
    const rows = data[level];
    for (const feature of collection.features) {
      const code = String(feature.properties.codi ?? '');
      const row = rows[code];
      if (!row) continue;
      Object.assign(feature.properties, row, {
        trees_per_1000_inhabitants:
          territory?.[level]?.[code]?.trees_per_1000_inhabitants ?? null,
      });
    }
    return collection;
  };

  const ensureLevelData = (level: Level): Promise<void> => {
    if (datasets[level]) return Promise.resolve();
    if (!loading[level]) {
      loading[level] = loadJson<FeatureCollectionLike>(GEO_FILES[level])
        .then((collection) => {
          datasets[level] = mergeCollection(collection, level);
        })
        .catch((error) => {
          delete loading[level];
          throw error;
        });
    }
    return loading[level] as Promise<void>;
  };

  const renderLegend = (rows: MapRow[], metric: MetricKey, breaks: number[]) => {
    const values = rows
      .map((row) => row[metric])
      .filter((value): value is number => isNumber(value));
    if (!values.length) {
      legend.innerHTML = '';
      return;
    }
    const min = Math.min(...values);
    const max = Math.max(...values);
    const colors = FILL_COLORS.slice(0, breaks.length + 1);
    const items: Array<{ color: string; label: string }> = [];
    if (!breaks.length) {
      items.push({ color: colors[0], label: metricWithUnit(metric, min) });
    } else {
      items.push({
        color: colors[0],
        label: `${fmtMetric(metric, min)} – ${metricWithUnit(metric, breaks[0])}`,
      });
      for (let index = 1; index < breaks.length; index++) {
        items.push({
          color: colors[index],
          label: `${fmtMetric(metric, breaks[index - 1])} – ${metricWithUnit(metric, breaks[index])}`,
        });
      }
      items.push({
        color: colors[colors.length - 1],
        label: `${fmtMetric(metric, breaks[breaks.length - 1])} – ${metricWithUnit(metric, max)}`,
      });
    }
    legend.innerHTML = items
      .map(
        (item) =>
          `<li class="territory-metrics__legend-item"><span class="territory-metrics__swatch" style="background:${item.color}" aria-hidden="true"></span><span>${escapeHtml(item.label)}</span></li>`,
      )
      .join('');
  };

  const renderTable = (rows: MapRow[], level: Level, metric: MetricKey) => {
    const sorted = [...rows].sort((a, b) => {
      const aValue = a[metric] ?? -Infinity;
      const bValue = b[metric] ?? -Infinity;
      return bValue - aValue;
    });
    const header = (label: string, active = false) =>
      `<th scope="col"${active ? ' class="is-active-metric"' : ''}>${escapeHtml(label)}</th>`;
    const body = sorted
      .map(
        (row) =>
          `<tr><th scope="row">${escapeHtml(row.nom)}</th>${level === 'barris' ? `<td>${escapeHtml(row.nom_districte ?? '')}</td>` : ''}<td>${escapeHtml(formatNumber(row.population))}</td><td>${escapeHtml(fmtHa(row.green_m2))}</td><td>${escapeHtml(formatNumber(row.green_spaces))}</td><td${metric === 'green_m2_per_inhabitant' ? ' class="is-active-metric"' : ''}>${escapeHtml(fmtMetric('green_m2_per_inhabitant', row.green_m2_per_inhabitant))}</td><td${metric === 'green_m2_per_km2' ? ' class="is-active-metric"' : ''}>${escapeHtml(fmtMetric('green_m2_per_km2', row.green_m2_per_km2))}</td><td>${escapeHtml(isNumber(row.trees_per_1000_inhabitants) ? fmtDec(row.trees_per_1000_inhabitants, 1) : '—')}</td></tr>`,
      )
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Verd públic per ${level === 'barris' ? 'barris' : 'districtes'} (${escapeHtml(String(data.meta.source_year))})</caption><thead><tr>${header(level === 'barris' ? 'Barri' : 'Districte')}${level === 'barris' ? header('Districte') : ''}${header('Població')}${header('Verd públic (ha)', metric === 'green_m2')}${header('Espais > 0,5 ha', metric === 'green_spaces')}${header('m²/hab', metric === 'green_m2_per_inhabitant')}${header('m²/km²', metric === 'green_m2_per_km2')}${header('Arbres/1.000 hab')}</tr></thead><tbody>${body}</tbody></table></div>`;
  };

  const renderHeadline = (rows: MapRow[], level: Level, metric: MetricKey) => {
    if (!headline) return;
    const sorted = rows
      .filter((row) => isNumber(row[metric]))
      .sort((a, b) => (b[metric] as number) - (a[metric] as number));
    if (!sorted.length) {
      headline.textContent = '';
      return;
    }
    const high = sorted[0];
    const low = sorted[sorted.length - 1];
    const unitLabel = level === 'barris' ? 'barri' : 'districte';
    if (high.codi === low.codi) {
      headline.textContent = `${high.nom} és l’únic ${unitLabel} amb dades.`;
      return;
    }
    const zeroBarris =
      level === 'barris' ? rows.filter((row) => row.green_m2 === 0).length : 0;
    const zeroNote =
      level === 'barris' && zeroBarris && metric !== 'green_spaces'
        ? ` ${zeroBarris} barris no tenen cap espai inventariat de més de 0,5 ha.`
        : '';
    headline.textContent = `${high.nom} té el valor més alt de ${METRIC_LABELS[metric]} (${metricWithUnit(metric, high[metric])}); ${low.nom} té el més baix (${metricWithUnit(metric, low[metric])}).${zeroNote}`;
  };

  const renderSection = () => {
    const level = currentLevel();
    const metric = currentMetric();
    const rows = rowsFor(level);
    const values = rows
      .map((row) => row[metric])
      .filter((value): value is number => isNumber(value));
    const breaks = quantileBreaks(values, FILL_COLORS.length);
    renderLegend(rows, metric, breaks);
    renderTable(rows, level, metric);
    renderHeadline(rows, level, metric);
    mapContainer.setAttribute(
      'aria-label',
      `Mapa de ${METRIC_LABELS[metric]} per ${level === 'barris' ? 'barris' : 'districtes'}`,
    );
    if (intro) {
      intro.textContent = `${LEVEL_LABELS[level]} · verd públic de més de ${data.meta.min_area_ha} ha (${data.meta.source_year}) · padró ${data.meta.population_reference.slice(0, 4)}. Passa el punter per sobre d’un territori o fes-hi clic per veure’n els valors.`;
    }
  };

  let lastTooltipKey = '';
  let tooltipWidth = 0;
  let tooltipHeight = 0;

  const showTooltip = (clientX: number, clientY: number, props: Record<string, unknown>) => {
    if (!tooltip || !mapWrap) return;
    const level = currentLevel();
    const key = `${level}|${String(props.codi ?? '')}`;
    if (key !== lastTooltipKey) {
      lastTooltipKey = key;
      const row = rowsFor(level).find((item) => item.codi === String(props.codi ?? ''));
      if (!row) return;
      const district =
        level === 'barris' && row.nom_districte ? ` (${row.nom_districte})` : '';
      const treeRate = isNumber(row.trees_per_1000_inhabitants)
        ? fmtDec(row.trees_per_1000_inhabitants, 1)
        : '—';
      tooltip.innerHTML =
        `<div class="timeline__tooltip-title">${escapeHtml(row.nom)}${escapeHtml(district)}</div>` +
        `<div class="timeline__tooltip-row"><span>Verd públic</span><strong>${escapeHtml(fmtHa(row.green_m2))} ha</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Espais &gt; 0,5 ha</span><strong>${escapeHtml(formatNumber(row.green_spaces))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>m² per habitant</span><strong>${escapeHtml(fmtMetric('green_m2_per_inhabitant', row.green_m2_per_inhabitant))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>m² per km²</span><strong>${escapeHtml(fmtMetric('green_m2_per_km2', row.green_m2_per_km2))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Població</span><strong>${escapeHtml(formatNumber(row.population))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Arbres/1.000 hab</span><strong>${escapeHtml(treeRate)}</strong></div>`;
      tooltip.hidden = false;
      tooltipWidth = tooltip.offsetWidth;
      tooltipHeight = tooltip.offsetHeight;
    } else {
      tooltip.hidden = false;
    }
    const rect = mapWrap.getBoundingClientRect();
    let left = clientX - rect.left + 12;
    let top = clientY - rect.top + 12;
    if (left + tooltipWidth > rect.width - 4) left = clientX - rect.left - tooltipWidth - 12;
    if (top + tooltipHeight > rect.height - 4) top = clientY - rect.top - tooltipHeight - 12;
    tooltip.style.left = `${Math.max(4, left)}px`;
    tooltip.style.top = `${Math.max(4, top)}px`;
  };

  const paintExpression = (metric: MetricKey) => {
    const rows = rowsFor(currentLevel());
    const values = rows
      .map((row) => row[metric])
      .filter((value): value is number => isNumber(value));
    const breaks = quantileBreaks(values, FILL_COLORS.length);
    const colors = FILL_COLORS.slice(0, breaks.length + 1);
    const expression: unknown[] = ['step', ['coalesce', ['get', metric], 0], colors[0]];
    breaks.forEach((value, index) => {
      expression.push(value, colors[index + 1] ?? colors[colors.length - 1]);
    });
    return expression;
  };

  const updateMap = () => {
    if (!map || !mapReady) return;
    const level = currentLevel();
    const collection = datasets[level];
    if (!collection) return;
    const source = map.getSource('green-territories') as GeoJSONSource | undefined;
    if (source && renderedLevel !== level) {
      source.setData(collection as never);
      renderedLevel = level;
    }
    if (map.getLayer('green-fill')) {
      map.setPaintProperty('green-fill', 'fill-color', paintExpression(currentMetric()) as never);
    }
  };

  const setupMapLayers = () => {
    if (!map) return;
    map.addSource('green-territories', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    const styleLayers = map.getStyle().layers ?? [];
    const beforeId = styleLayers.find((layer) => layer.type === 'symbol')?.id;
    map.addLayer(
      {
        id: 'green-fill',
        type: 'fill',
        source: 'green-territories',
        paint: { 'fill-color': FILL_COLORS[0], 'fill-opacity': 0.82 },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: 'green-outline',
        type: 'line',
        source: 'green-territories',
        paint: { 'line-color': '#333333', 'line-width': 0.7, 'line-opacity': 0.6 },
      },
      beforeId,
    );
    map.on('mousemove', 'green-fill', (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      map!.getCanvas().style.cursor = 'pointer';
      showTooltip(event.originalEvent.clientX, event.originalEvent.clientY, feature.properties ?? {});
    });
    map.on('mouseleave', 'green-fill', () => {
      map!.getCanvas().style.cursor = '';
      if (tooltip) tooltip.hidden = true;
      lastTooltipKey = '';
    });
    map.on('click', 'green-fill', (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      showTooltip(event.originalEvent.clientX, event.originalEvent.clientY, feature.properties ?? {});
    });
    mapReady = true;
    renderedLevel = null;
    updateMap();
  };

  const initMap = async () => {
    try {
      setStatus('Carregant el mapa temàtic…');
      const activeLevel = currentLevel();
      const [maplibregl, response, activeCollection] = await Promise.all([
        import('maplibre-gl'),
        fetch(MAP_CONFIG.basemapStyleUrl, { headers: { Accept: 'application/json' } }),
        loadJson<FeatureCollectionLike>(GEO_FILES[activeLevel]),
      ]);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      maplibregl.setWorkerUrl(maplibreWorkerUrl);
      datasets[activeLevel] = mergeCollection(activeCollection, activeLevel);
      const basemapStyle = removePlaceLayers(await response.json());

      map = new maplibregl.Map({
        container: mapContainer,
        style: basemapStyle,
        ...mapBaseOptions({
          maxZoom: 16,
          fitBoundsOptions: { padding: 16, maxZoom: 11.5 },
        }),
      });
      map.touchZoomRotate.disableRotation();
      map.addControl(
        new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }),
        'top-right',
      );
      map.on('load', setupMapLayers);
      map.on('error', (event) => console.error('MapLibre error:', event.error));
      setStatus('');
    } catch (error) {
      console.error(error);
      setStatus('No s’ha pogut carregar el mapa temàtic. Torna-ho a provar més tard.');
    }
  };

  levelSelect.addEventListener('change', async () => {
    renderSection();
    const level = currentLevel();
    try {
      await ensureLevelData(level);
    } catch (error) {
      console.error(error);
      if (!map) setStatus('No s’ha pogut carregar la cartografia. Torna-ho a provar més tard.');
      return;
    }
    if (currentLevel() !== level) return;
    updateMap();
  });
  metricSelect.addEventListener('change', () => {
    renderSection();
    updateMap();
  });

  renderSection();
  whenNearViewport(mapContainer, () => void initMap());
}

async function init() {
  const headline = document.getElementById('green-headline');
  try {
    const data = await loadJson<GreenData>('green_metrics.json');
    const territory = await loadJson<TerritoryData>('territory_metrics.json').catch((error) => {
      console.error(error);
      return null;
    });
    renderSummary(data);
    setupMap(data, territory);
  } catch (error) {
    console.error(error);
    if (headline) headline.textContent = 'No s’han pogut carregar les dades de verd públic.';
    const status = document.getElementById('green-map-status');
    if (status) status.textContent = 'Torna-ho a provar més tard.';
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void init());
} else {
  void init();
}
