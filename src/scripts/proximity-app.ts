import { escapeHtml, formatNumber } from './format';
import { loadJson } from './data-store';
import { whenNearViewport } from './lazy';
import { MAP_CONFIG, mapBaseOptions } from '../config/map';
import { removePlaceLayers } from '../config/basemap';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Map as MapLibreMap, GeoJSONSource } from 'maplibre-gl';

type Level = 'barris' | 'districtes';
type AgeKey = 'all' | '0-4' | '5-14' | '15-19' | '20-34' | '35-74' | '75+';
type MetricKey = 'pct_15_plus' | 'count_15_plus' | 'pct_any' | 'count_any';

interface AgeEntry {
  population: number;
  count_5_10: number;
  count_10_15: number;
  count_15_plus: number;
  count_any: number;
  pct_5_10: number | null;
  pct_10_15: number | null;
  pct_15_plus: number | null;
  pct_any: number | null;
}

interface ProximityRow {
  codi: string;
  nom: string;
  codi_districte?: string;
  nom_districte?: string;
  population: number;
  age_groups: Record<AgeKey, AgeEntry>;
}

interface AgeGroupMeta {
  key: AgeKey;
  label: string;
  vulnerable: boolean;
  min_age: number;
  max_age: number;
}

interface PopulationAdjustment {
  codi_barri: string;
  nom_barri: string;
  age_group: string;
  raw_exposed: number;
  population: number;
  factor: number;
}

interface ProximityTotals {
  city: {
    population: number;
    age_groups: Record<AgeKey, AgeEntry>;
  };
  source_stats: Record<
    string,
    {
      rows: number;
      illes: number;
      fragment_area_m2: number;
      block_area_m2: number;
      covered_population: number;
      nrisc: string;
    }
  >;
  population_stats: {
    rows: number;
    missing_values: number;
    references: string[];
    total: number;
  };
  population_adjustments: PopulationAdjustment[];
  validation_ok: boolean;
  validation_errors: string[];
}

interface ProximityData {
  meta: {
    source: string;
    source_dataset: string;
    source_year: number;
    license: string;
    population_source: string;
    population_reference: string;
    age_groups: AgeGroupMeta[];
    bands: Array<{ key: string; label: string; codes: string[] }>;
    method: string;
    note: string;
    totals: ProximityTotals;
  };
  barris: Record<string, ProximityRow>;
  districtes: Record<string, ProximityRow>;
}

interface FeatureCollectionLike {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: GeoJSON.Geometry;
  }>;
}

const AGE_KEYS: AgeKey[] = ['all', '0-4', '5-14', '15-19', '20-34', '35-74', '75+'];
const METRIC_KEYS: MetricKey[] = [
  'pct_15_plus',
  'count_15_plus',
  'pct_any',
  'count_any',
];

const LEVEL_LABELS: Record<Level, string> = {
  barris: 'Barris',
  districtes: 'Districtes',
};

const AGE_PHRASES: Record<AgeKey, string> = {
  all: 'totes les edats',
  '0-4': '0–4 anys',
  '5-14': '5–14 anys',
  '15-19': '15–19 anys',
  '20-34': '20–34 anys',
  '35-74': '35–74 anys',
  '75+': '75 anys o més',
};

const METRIC_LABELS: Record<MetricKey, string> = {
  pct_15_plus: '% en dèficit alt (>15 min)',
  count_15_plus: 'persones en dèficit alt (>15 min)',
  pct_any: '% a més de 5 min',
  count_any: 'persones a més de 5 min',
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

function fmtPct(value: number | null | undefined): string {
  return isNumber(value) ? `${fmtDec(value, 1)} %` : '—';
}

function fmtMetric(metric: MetricKey, value: number | null | undefined): string {
  if (!isNumber(value)) return '—';
  if (metric === 'pct_15_plus' || metric === 'pct_any') return fmtPct(value);
  return formatNumber(value);
}

function countWithPct(count: number, pct: number | null | undefined): string {
  return `${formatNumber(count)} (${fmtPct(pct)})`;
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

function entryFor(row: ProximityRow, age: AgeKey): AgeEntry | undefined {
  return row.age_groups[age];
}

function metricValue(row: ProximityRow, age: AgeKey, metric: MetricKey): number | null {
  const entry = entryFor(row, age);
  if (!entry) return null;
  const value = entry[metric];
  return isNumber(value) ? value : null;
}

function renderSummary(data: ProximityData) {
  const totals = data.meta.totals;
  const city = totals.city;
  const cityAge = city.age_groups;
  const eldest = cityAge['75+'];
  const youngest = cityAge['0-4'];
  const all = cityAge.all;
  const ageCount = data.meta.age_groups.filter((group) => group.key !== 'all').length;
  const adjustments = totals.population_adjustments?.length ?? 0;

  const intro = document.getElementById('proximity-summary-intro');
  const headline = document.getElementById('proximity-headline');
  const stats = document.getElementById('proximity-stats');
  const status = document.getElementById('proximity-status');
  const sources = document.getElementById('proximity-sources');
  if (!headline || !stats) return;

  if (intro) {
    intro.textContent = `Dades de ${data.meta.source_year} · padró ${data.meta.population_reference} · ${ageCount} grups d’edat · ${Object.keys(data.barris).length} barris`;
  }
  if (headline) {
    headline.textContent = `El 2018, ${formatNumber(eldest.count_15_plus)} persones de 75 anys o més (${fmtPct(eldest.pct_15_plus)}) i ${formatNumber(youngest.count_15_plus)} infants de 0 a 4 anys (${fmtPct(youngest.pct_15_plus)}) vivien a més de 15 minuts a peu d’un espai verd públic.`;
  }
  if (status) {
    status.textContent = `Validació de les agregacions: ${totals.validation_ok ? 'correcta' : 'amb errors'}. ${Object.keys(data.barris).length} barris i ${Object.keys(data.districtes).length} districtes; suma de barris = districtes = ciutat.${adjustments ? ` ${adjustments} ajustos de població documentats a quality_report.json.` : ''}`;
  }
  if (sources) {
    sources.textContent = `Font: ${data.meta.source} (${data.meta.source_year}), llicència ${data.meta.license}. Població: ${data.meta.population_source} (${data.meta.population_reference}).`;
  }

  const statItems: Array<[string, string]> = [
    ['75 anys o més en >15 min', countWithPct(eldest.count_15_plus, eldest.pct_15_plus)],
    ['0–4 anys en >15 min', countWithPct(youngest.count_15_plus, youngest.pct_15_plus)],
    ['Totes les edats en >15 min', countWithPct(all.count_15_plus, all.pct_15_plus)],
    ['Població a més de 5 min', countWithPct(all.count_any, all.pct_any)],
    ['Població 2018', formatNumber(city.population)],
    ['Grups d’edat', formatNumber(ageCount)],
  ];
  stats.innerHTML = statItems
    .map(
      ([label, value]) =>
        `<li class="proximity-stat"><span class="proximity-stat__label">${escapeHtml(label)}</span><strong class="proximity-stat__value">${escapeHtml(value)}</strong></li>`,
    )
    .join('');
}

function setupMap(data: ProximityData) {
  const levelSelect = document.getElementById('proximity-level') as HTMLSelectElement | null;
  const ageSelect = document.getElementById('proximity-age') as HTMLSelectElement | null;
  const metricSelect = document.getElementById('proximity-metric') as HTMLSelectElement | null;
  const legend = document.getElementById('proximity-legend');
  const mapContainer = document.getElementById('proximity-map');
  const mapWrap = mapContainer?.closest<HTMLElement>('.territory-metrics__map-wrap');
  const tooltip = document.getElementById('proximity-tooltip');
  const status = document.getElementById('proximity-map-status');
  const headline = document.getElementById('proximity-map-headline');
  const tableContainer = document.getElementById('proximity-table');
  const intro = document.getElementById('proximity-map-intro');
  if (!levelSelect || !ageSelect || !metricSelect || !legend || !mapContainer || !tableContainer) {
    return;
  }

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
  const currentAge = () => ageSelect.value as AgeKey;
  const currentMetric = () => metricSelect.value as MetricKey;

  const rowsFor = (level: Level): ProximityRow[] => Object.values(data[level]);

  const mergeCollection = (collection: FeatureCollectionLike, level: Level) => {
    const rows = data[level];
    for (const feature of collection.features) {
      const code = String(feature.properties.codi ?? '');
      const row = rows[code];
      if (!row) continue;
      Object.assign(feature.properties, row);
      for (const age of AGE_KEYS) {
        for (const metric of METRIC_KEYS) {
          feature.properties[`${age}|${metric}`] = metricValue(row, age, metric);
        }
      }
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

  const renderLegend = (
    rows: ProximityRow[],
    age: AgeKey,
    metric: MetricKey,
    breaks: number[],
  ) => {
    const values = rows
      .map((row) => metricValue(row, age, metric))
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
      items.push({ color: colors[0], label: fmtMetric(metric, min) });
    } else {
      items.push({
        color: colors[0],
        label: `${fmtMetric(metric, min)} – ${fmtMetric(metric, breaks[0])}`,
      });
      for (let index = 1; index < breaks.length; index++) {
        items.push({
          color: colors[index],
          label: `${fmtMetric(metric, breaks[index - 1])} – ${fmtMetric(metric, breaks[index])}`,
        });
      }
      items.push({
        color: colors[colors.length - 1],
        label: `${fmtMetric(metric, breaks[breaks.length - 1])} – ${fmtMetric(metric, max)}`,
      });
    }
    legend.innerHTML = items
      .map(
        (item) =>
          `<li class="territory-metrics__legend-item"><span class="territory-metrics__swatch" style="background:${item.color}" aria-hidden="true"></span><span>${escapeHtml(item.label)}</span></li>`,
      )
      .join('');
  };

  const activeMetricField = (metric: MetricKey): string => {
    if (metric === 'pct_15_plus') return 'pct_15_plus';
    if (metric === 'count_15_plus') return 'count_15_plus';
    if (metric === 'pct_any') return 'pct_any';
    return 'count_any';
  };

  const renderTable = (rows: ProximityRow[], level: Level, age: AgeKey, metric: MetricKey) => {
    const sorted = [...rows].sort((a, b) => {
      const aValue = metricValue(a, age, metric) ?? -Infinity;
      const bValue = metricValue(b, age, metric) ?? -Infinity;
      return bValue - aValue;
    });
    const active = activeMetricField(metric);
    const header = (label: string, key?: string) =>
      `<th scope="col"${key === active ? ' class="is-active-metric"' : ''}>${escapeHtml(label)}</th>`;
    const body = sorted
      .map((row) => {
        const entry = entryFor(row, age);
        if (!entry) return '';
        const cell = (value: string, key?: string) =>
          `<td${key === active ? ' class="is-active-metric"' : ''}>${escapeHtml(value)}</td>`;
        return (
          `<tr><th scope="row">${escapeHtml(row.nom)}</th>` +
          (level === 'barris' ? `<td>${escapeHtml(row.nom_districte ?? '')}</td>` : '') +
          `<td>${escapeHtml(formatNumber(entry.population))}</td>` +
          cell(formatNumber(entry.count_5_10), 'count_5_10') +
          cell(formatNumber(entry.count_10_15), 'count_10_15') +
          cell(formatNumber(entry.count_15_plus), 'count_15_plus') +
          cell(formatNumber(entry.count_any), 'count_any') +
          cell(fmtDec(entry.pct_15_plus ?? 0, 1), 'pct_15_plus') +
          cell(fmtDec(entry.pct_any ?? 0, 1), 'pct_any') +
          '</tr>'
        );
      })
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Proximitat a l’espai verd per ${level === 'barris' ? 'barris' : 'districtes'} (${escapeHtml(AGE_PHRASES[age])}, ${escapeHtml(String(data.meta.source_year))})</caption><thead><tr>${header(level === 'barris' ? 'Barri' : 'Districte')}${level === 'barris' ? header('Districte') : ''}${header('Població')}${header('5–10 min (pers.)', 'count_5_10')}${header('10–15 min (pers.)', 'count_10_15')}${header('>15 min (pers.)', 'count_15_plus')}${header('>5 min (pers.)', 'count_any')}${header('% >15 min', 'pct_15_plus')}${header('% >5 min', 'pct_any')}</tr></thead><tbody>${body}</tbody></table></div>`;
  };

  const renderHeadline = (rows: ProximityRow[], level: Level, age: AgeKey, metric: MetricKey) => {
    if (!headline) return;
    const sorted = rows
      .filter((row) => isNumber(metricValue(row, age, metric)))
      .sort(
        (a, b) =>
          (metricValue(b, age, metric) as number) - (metricValue(a, age, metric) as number),
      );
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
    headline.textContent = `${high.nom} té el valor més alt de ${METRIC_LABELS[metric]} per a ${AGE_PHRASES[age]} (${fmtMetric(metric, metricValue(high, age, metric))}); ${low.nom}, el més baix (${fmtMetric(metric, metricValue(low, age, metric))}).`;
  };

  const renderSection = () => {
    const level = currentLevel();
    const age = currentAge();
    const metric = currentMetric();
    const rows = rowsFor(level);
    const values = rows
      .map((row) => metricValue(row, age, metric))
      .filter((value): value is number => isNumber(value));
    const breaks = quantileBreaks(values, FILL_COLORS.length);
    renderLegend(rows, age, metric, breaks);
    renderTable(rows, level, age, metric);
    renderHeadline(rows, level, age, metric);
    mapContainer.setAttribute(
      'aria-label',
      `Mapa de ${METRIC_LABELS[metric]} per ${level === 'barris' ? 'barris' : 'districtes'} (${AGE_PHRASES[age]})`,
    );
    if (intro) {
      intro.textContent = `${LEVEL_LABELS[level]} · dades de ${data.meta.source_year} · padró ${data.meta.population_reference.slice(0, 4)} · ${AGE_PHRASES[age]}. Passa el punter per sobre d’un territori o fes-hi clic per veure’n els valors.`;
    }
  };

  let lastTooltipKey = '';
  let tooltipWidth = 0;
  let tooltipHeight = 0;

  const showTooltip = (clientX: number, clientY: number, props: Record<string, unknown>) => {
    if (!tooltip || !mapWrap) return;
    const level = currentLevel();
    const age = currentAge();
    const key = `${level}|${age}|${String(props.codi ?? '')}`;
    if (key !== lastTooltipKey) {
      lastTooltipKey = key;
      const row = rowsFor(level).find((item) => item.codi === String(props.codi ?? ''));
      const entry = row ? entryFor(row, age) : undefined;
      if (!row || !entry) return;
      const district = level === 'barris' && row.nom_districte ? ` (${row.nom_districte})` : '';
      tooltip.innerHTML =
        `<div class="timeline__tooltip-title">${escapeHtml(row.nom)}${escapeHtml(district)}</div>` +
        `<div class="timeline__tooltip-row"><span>Grup</span><strong>${escapeHtml(AGE_PHRASES[age])}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Població</span><strong>${escapeHtml(formatNumber(entry.population))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>5–10 min</span><strong>${escapeHtml(countWithPct(entry.count_5_10, entry.pct_5_10))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>10–15 min</span><strong>${escapeHtml(countWithPct(entry.count_10_15, entry.pct_10_15))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Més de 15 min</span><strong>${escapeHtml(countWithPct(entry.count_15_plus, entry.pct_15_plus))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Total &gt;5 min</span><strong>${escapeHtml(countWithPct(entry.count_any, entry.pct_any))}</strong></div>`;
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

  const paintExpression = (age: AgeKey, metric: MetricKey) => {
    const rows = rowsFor(currentLevel());
    const values = rows
      .map((row) => metricValue(row, age, metric))
      .filter((value): value is number => isNumber(value));
    const breaks = quantileBreaks(values, FILL_COLORS.length);
    const colors = FILL_COLORS.slice(0, breaks.length + 1);
    const key = `${age}|${metric}`;
    const expression: unknown[] = ['step', ['coalesce', ['get', key], 0], colors[0]];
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
    const source = map.getSource('proximity-territories') as GeoJSONSource | undefined;
    if (source && renderedLevel !== level) {
      source.setData(collection as never);
      renderedLevel = level;
    }
    if (map.getLayer('proximity-fill')) {
      map.setPaintProperty(
        'proximity-fill',
        'fill-color',
        paintExpression(currentAge(), currentMetric()) as never,
      );
    }
  };

  const setupMapLayers = () => {
    if (!map) return;
    map.addSource('proximity-territories', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    const styleLayers = map.getStyle().layers ?? [];
    const beforeId = styleLayers.find((layer) => layer.type === 'symbol')?.id;
    map.addLayer(
      {
        id: 'proximity-fill',
        type: 'fill',
        source: 'proximity-territories',
        paint: { 'fill-color': FILL_COLORS[0], 'fill-opacity': 0.82 },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: 'proximity-outline',
        type: 'line',
        source: 'proximity-territories',
        paint: { 'line-color': '#333333', 'line-width': 0.7, 'line-opacity': 0.6 },
      },
      beforeId,
    );
    map.on('mousemove', 'proximity-fill', (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      map!.getCanvas().style.cursor = 'pointer';
      showTooltip(event.originalEvent.clientX, event.originalEvent.clientY, feature.properties ?? {});
    });
    map.on('mouseleave', 'proximity-fill', () => {
      map!.getCanvas().style.cursor = '';
      if (tooltip) tooltip.hidden = true;
      lastTooltipKey = '';
    });
    map.on('click', 'proximity-fill', (event) => {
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
  ageSelect.addEventListener('change', () => {
    renderSection();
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
  const headline = document.getElementById('proximity-headline');
  try {
    const data = await loadJson<ProximityData>('proximity_metrics.json');
    renderSummary(data);
    setupMap(data);
  } catch (error) {
    console.error(error);
    if (headline) headline.textContent = 'No s’han pogut carregar les dades de proximitat.';
    const status = document.getElementById('proximity-map-status');
    if (status) status.textContent = 'Torna-ho a provar més tard.';
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void init());
} else {
  void init();
}
