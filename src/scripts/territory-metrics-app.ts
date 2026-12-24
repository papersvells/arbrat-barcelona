import { loadJson } from './data-store';
import { whenNearViewport } from './lazy';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { MAP_CONFIG, mapPerformanceOptions } from '../config/map';
import { removePlaceLayers } from '../config/basemap';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

type Level = 'barris' | 'districtes';
type MetricKey = 'trees_per_1000_inhabitants' | 'trees_per_km2';

interface MetricRow {
  codi: string;
  nom: string;
  codi_districte?: string;
  nom_districte?: string;
  trees: number;
  population: number;
  area_km2: number;
  trees_per_1000_inhabitants: number | null;
  trees_per_km2: number | null;
}

interface MetricsData {
  meta: {
    quarter: string;
    population_reference: string;
    totals: {
      city: {
        population: number;
        area_km2: number;
        trees: number;
        trees_per_1000_inhabitants: number | null;
        trees_per_km2: number | null;
      };
      known_territory_trees: number;
      excluded_unknown_trees: number;
    };
  };
  barris: Record<string, MetricRow>;
  districtes: Record<string, MetricRow>;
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
  trees_per_1000_inhabitants: 'Arbres per 1.000 habitants',
  trees_per_km2: 'Arbres per km²',
};

const FILL_COLORS = ['#efefef', '#c9c9c9', '#9d9d9d', '#6c6c6c', '#333333'];

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('ca-ES');
}

function formatMetric(value: number | null, metric: MetricKey): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (metric === 'trees_per_1000_inhabitants') {
    return value.toLocaleString('ca-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  return value.toLocaleString('ca-ES', { maximumFractionDigits: 0 });
}

function quarterLabel(quarter: string): string {
  return quarter.replace('_', ' ');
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

async function initTerritoryMetrics() {
  const root = document.getElementById('territory-metrics');
  const levelSelect = document.getElementById('territory-metrics-level') as HTMLSelectElement | null;
  const metricSelect = document.getElementById('territory-metrics-metric') as HTMLSelectElement | null;
  const legend = document.getElementById('territory-metrics-legend');
  const mapContainer = document.getElementById('territory-metrics-map');
  const mapWrap = mapContainer?.closest<HTMLElement>('.territory-metrics__map-wrap');
  const tooltip = document.getElementById('territory-metrics-tooltip');
  const status = document.getElementById('territory-metrics-status');
  const subtitle = document.getElementById('territory-metrics-subtitle');
  const tableContainer = document.getElementById('territory-metrics-table');
  if (!root || !levelSelect || !metricSelect || !legend || !mapContainer || !tableContainer) {
    return;
  }

  const setStatus = (message: string) => {
    if (!status) return;
    status.textContent = message;
    status.hidden = !message;
  };

  let metrics: MetricsData | null = null;
  let datasets: Partial<Record<Level, FeatureCollectionLike>> = {};
  let loading: Partial<Record<Level, Promise<void>>> = {};
  let ready: Promise<void> | null = null;
  let map: maplibregl.Map | null = null;
  let mapReady = false;

  const GEO_FILES: Record<Level, string> = {
    barris: 'territoris_barris.geojson',
    districtes: 'territoris_districtes.geojson',
  };

  const currentLevel = () => levelSelect.value as Level;
  const currentMetric = () => metricSelect.value as MetricKey;

  const mergeCollection = (collection: FeatureCollectionLike, level: Level) => {
    if (!metrics) return collection;
    const rows = metrics[level];
    for (const feature of collection.features) {
      const code = String(feature.properties.codi ?? '');
      const row = rows[code];
      if (row) Object.assign(feature.properties, row);
    }
    return collection;
  };

  const ensureLevelData = (level: Level): Promise<void> => {
    if (!metrics || datasets[level]) return Promise.resolve();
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
    return loading[level];
  };

  const renderLegend = (rows: MetricRow[], metric: MetricKey) => {
    const values = rows
      .map((row) => row[metric])
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    if (!values.length) {
      legend.innerHTML = '';
      return;
    }
    const breaks = quantileBreaks(values, FILL_COLORS.length);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const colors = FILL_COLORS.slice(0, breaks.length + 1);
    const items: Array<{ color: string; label: string }> = [];
    if (!breaks.length) {
      items.push({ color: colors[0], label: formatMetric(min, metric) });
    } else {
      items.push({
        color: colors[0],
        label: `${formatMetric(min, metric)} – ${formatMetric(breaks[0], metric)}`,
      });
      for (let index = 1; index < breaks.length; index++) {
        items.push({
          color: colors[index],
          label: `${formatMetric(breaks[index - 1], metric)} – ${formatMetric(breaks[index], metric)}`,
        });
      }
      items.push({
        color: colors[colors.length - 1],
        label: `${formatMetric(breaks[breaks.length - 1], metric)} – ${formatMetric(max, metric)}`,
      });
    }
    legend.innerHTML = items
      .map(
        (item) =>
          `<li class="territory-metrics__legend-item"><span class="territory-metrics__swatch" style="background:${item.color}" aria-hidden="true"></span><span>${escapeHtml(item.label)}</span></li>`,
      )
      .join('');
  };

  const renderTable = (rows: MetricRow[], level: Level, metric: MetricKey) => {
    const sorted = [...rows].sort((a, b) => {
      const aValue = a[metric] ?? -Infinity;
      const bValue = b[metric] ?? -Infinity;
      return bValue - aValue;
    });
    const metricHeader = (key: MetricKey) =>
      `<th scope="col"${key === metric ? ' class="is-active-metric"' : ''}>${escapeHtml(METRIC_LABELS[key])}</th>`;
    const body = sorted
      .map(
        (row) =>
          `<tr><th scope="row">${escapeHtml(row.nom)}</th>${level === 'barris' ? `<td>${escapeHtml(row.nom_districte ?? '')}</td>` : ''}<td>${escapeHtml(formatNumber(row.trees))}</td><td>${escapeHtml(formatNumber(row.population))}</td><td>${escapeHtml(row.area_km2.toLocaleString('ca-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))}</td><td${metric === 'trees_per_1000_inhabitants' ? ' class="is-active-metric"' : ''}>${escapeHtml(formatMetric(row.trees_per_1000_inhabitants, 'trees_per_1000_inhabitants'))}</td><td${metric === 'trees_per_km2' ? ' class="is-active-metric"' : ''}>${escapeHtml(formatMetric(row.trees_per_km2, 'trees_per_km2'))}</td></tr>`,
      )
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Arbrat per població i superfície per ${level === 'barris' ? 'barris' : 'districtes'}</caption><thead><tr><th scope="col">${level === 'barris' ? 'Barri' : 'Districte'}</th>${level === 'barris' ? '<th scope="col">Districte</th>' : ''}<th scope="col">Exemplars</th><th scope="col">Població</th><th scope="col">Àrea (km²)</th>${metricHeader('trees_per_1000_inhabitants')}${metricHeader('trees_per_km2')}</tr></thead><tbody>${body}</tbody></table></div>`;
  };

  const renderMapData = () => {
    if (!metrics || !map || !mapReady) return;
    const level = currentLevel();
    const collection = datasets[level];
    if (!collection) return;
    const metric = currentMetric();
    const rows = Object.values(metrics[level]);
    const values = rows
      .map((row) => row[metric])
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const breaks = quantileBreaks(values, FILL_COLORS.length);
    const colors = FILL_COLORS.slice(0, breaks.length + 1);
    const expression: unknown[] = ['step', ['coalesce', ['get', metric], 0], colors[0]];
    breaks.forEach((value, index) => {
      expression.push(value, colors[index + 1] ?? colors[colors.length - 1]);
    });
    const source = map.getSource('territory-metrics') as maplibregl.GeoJSONSource | undefined;
    if (source) source.setData(collection as any);
    if (map.getLayer('territory-metrics-fill')) {
      map.setPaintProperty('territory-metrics-fill', 'fill-color', expression as any);
    }
    renderLegend(rows, metric);
    renderTable(rows, level, metric);
    if (subtitle) {
      const city = metrics.meta.totals.city;
      const excluded = metrics.meta.totals.excluded_unknown_trees;
      subtitle.textContent = `${LEVEL_LABELS[level]} · ${quarterLabel(metrics.meta.quarter)} · padró ${metrics.meta.population_reference.slice(0, 4)} · ${formatNumber(city.trees)} exemplars a la ciutat${excluded ? ` (${excluded} sense territori conegut exclosos)` : ''}.`;
    }
    if (mapContainer) {
      mapContainer.setAttribute(
        'aria-label',
        `Mapa temàtic de ${METRIC_LABELS[metric].toLowerCase()} per ${level === 'barris' ? 'barris' : 'districtes'}`,
      );
    }
  };

  let lastTooltipKey = '';
  let tooltipWidth = 0;
  let tooltipHeight = 0;

  const showTooltip = (clientX: number, clientY: number, props: Record<string, unknown>) => {
    if (!tooltip || !mapWrap) return;
    const metric = currentMetric();
    const level = currentLevel();
    const key = `${level}|${metric}|${String(props.codi ?? '')}|${String(props.nom ?? '')}`;
    if (key !== lastTooltipKey) {
      lastTooltipKey = key;
      const name = String(props.nom ?? '');
      const district = props.nom_districte ? ` (${String(props.nom_districte)})` : '';
      const per1000 = props.trees_per_1000_inhabitants as number | null;
      const perKm2 = props.trees_per_km2 as number | null;
      const active = (key: MetricKey, label: string, value: number | null) =>
        `<div class="timeline__tooltip-row${metric === key ? ' timeline__tooltip-total' : ''}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(formatMetric(value, key))}</strong></div>`;
      tooltip.innerHTML = `<div class="timeline__tooltip-title">${escapeHtml(name)}${level === 'barris' ? escapeHtml(district) : ''}</div><div class="timeline__tooltip-row"><span>Exemplars</span><strong>${escapeHtml(formatNumber(Number(props.trees ?? 0)))}</strong></div><div class="timeline__tooltip-row"><span>Població</span><strong>${escapeHtml(formatNumber(Number(props.population ?? 0)))}</strong></div><div class="timeline__tooltip-row"><span>Àrea</span><strong>${escapeHtml(Number(props.area_km2 ?? 0).toLocaleString('ca-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} km²</strong></div>${active('trees_per_1000_inhabitants', 'Arbres per 1.000 hab.', per1000)}${active('trees_per_km2', 'Arbres per km²', perKm2)}`;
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

  const setupMapLayers = () => {
    if (!map) return;
    map.addSource('territory-metrics', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    const styleLayers = map.getStyle().layers ?? [];
    const firstSymbol = styleLayers.find((layer) => layer.type === 'symbol');
    const beforeId = firstSymbol?.id;
    map.addLayer(
      {
        id: 'territory-metrics-fill',
        type: 'fill',
        source: 'territory-metrics',
        paint: {
          'fill-color': FILL_COLORS[0],
          'fill-opacity': 0.82,
        },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: 'territory-metrics-outline',
        type: 'line',
        source: 'territory-metrics',
        paint: {
          'line-color': '#333333',
          'line-width': 0.7,
          'line-opacity': 0.6,
        },
      },
      beforeId,
    );
    map.on('mousemove', 'territory-metrics-fill', (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      map!.getCanvas().style.cursor = 'pointer';
      showTooltip(event.originalEvent.clientX, event.originalEvent.clientY, feature.properties ?? {});
    });
    map.on('mouseleave', 'territory-metrics-fill', () => {
      map!.getCanvas().style.cursor = '';
      if (tooltip) tooltip.hidden = true;
    });
    map.on('click', 'territory-metrics-fill', (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      showTooltip(event.originalEvent.clientX, event.originalEvent.clientY, feature.properties ?? {});
    });
    mapReady = true;
    renderMapData();
  };

  levelSelect.addEventListener('change', async () => {
    if (ready) await ready;
    if (!metrics) return;
    const level = currentLevel();
    if (!datasets[level]) {
      setStatus('Carregant cartografia…');
      try {
        await ensureLevelData(level);
      } catch (error) {
        console.error(error);
        setStatus('No s’ha pogut carregar la cartografia. Torna-ho a provar més tard.');
        return;
      }
      setStatus('');
    }
    if (currentLevel() !== level) return;
    renderMapData();
  });
  metricSelect.addEventListener('change', renderMapData);

  ready = (async () => {
    try {
      const activeLevel = currentLevel();
      const [metricsData, styleResponse, activeCollection] = await Promise.all([
        loadJson<MetricsData>('territory_metrics.json'),
        fetch(MAP_CONFIG.basemapStyleUrl, { headers: { Accept: 'application/json' } }),
        loadJson<FeatureCollectionLike>(GEO_FILES[activeLevel]),
      ]);
      if (!styleResponse.ok) {
        throw new Error('No s’ha pogut carregar l’estil del mapa');
      }
      metrics = metricsData;
      datasets = {
        [activeLevel]: mergeCollection(activeCollection, activeLevel),
      };
      const basemapStyle = removePlaceLayers(await styleResponse.json());

      map = new maplibregl.Map({
        container: mapContainer,
        style: basemapStyle,
        center: MAP_CONFIG.center,
        zoom: 11.5,
        minZoom: 10,
        maxZoom: 16,
        maxPitch: 0,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        bounds: MAP_CONFIG.bounds,
        maxBounds: MAP_CONFIG.maxBounds,
        fitBoundsOptions: { padding: 16, maxZoom: 11.5 },
        ...mapPerformanceOptions(),
      });
      map.touchZoomRotate.disableRotation();
      map.addControl(
        new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }),
        'top-right',
      );
      map.on('load', setupMapLayers);
      map.on('error', (event) => console.error('MapLibre error:', event.error));

      setStatus('');
      const level = currentLevel();
      if (level !== activeLevel) {
        await ensureLevelData(level);
        if (mapReady) renderMapData();
      }
    } catch (error) {
      console.error(error);
      setStatus('No s’han pogut carregar el mapa temàtic. Torna-ho a provar més tard.');
    }
  })();
  await ready;
}

const start = () =>
  whenNearViewport(document.getElementById('territory-metrics'), () => void initTerritoryMetrics());
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
