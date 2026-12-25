import { escapeHtml, formatNumber } from './format';
import { loadJson } from './data-store';
import { whenNearViewport } from './lazy';
import { MAP_CONFIG, mapBaseOptions } from '../config/map';
import { removePlaceLayers } from '../config/basemap';
import { withBase } from '../config/paths';
import { speciesSlug } from '../lib/species-slug';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Map as MapLibreMap, GeoJSONSource } from 'maplibre-gl';

type Level = 'barris' | 'districtes';
type MetricKey =
  | 'air_no2_mean'
  | 'air_pm10_mean'
  | 'air_pm25_mean'
  | 'noise_traffic_day_high_pct'
  | 'noise_traffic_night_high_pct'
  | 'traffic_imd_mean';
type SpeciesMetricKey =
  | 'air_no2_mean'
  | 'air_pm10_mean'
  | 'air_pm25_mean'
  | 'noise_traffic_day_high_pct'
  | 'noise_traffic_night_high_pct';

interface AirNoiseRow {
  codi: string;
  nom: string;
  codi_districte?: string;
  nom_districte?: string;
  population_2026: number;
  population_2022: number;
  trees: number;
  trees_per_1000_inhabitants: number | null;
  green_m2_per_inhabitant: number | null;
  air_no2_mean: number | null;
  air_no2_high_pct: number | null;
  air_pm10_mean: number | null;
  air_pm10_high_pct: number | null;
  air_pm25_mean: number | null;
  air_pm25_high_pct: number | null;
  noise_traffic_day_high_pct: number | null;
  noise_traffic_night_high_pct: number | null;
  noise_traffic_lden_high_pct: number | null;
  noise_all_day_high_pct: number | null;
  noise_all_night_high_pct: number | null;
  noise_traffic_day_exposed: number | null;
  noise_traffic_night_exposed: number | null;
  traffic_gauges: number;
  traffic_imd_mean: number | null;
  traffic_imd_max: number | null;
}

interface CityRow {
  population_2026: number;
  population_2022: number;
  trees: number;
  trees_per_1000_inhabitants: number | null;
  green_m2_per_inhabitant: number | null;
  air_no2_mean: number | null;
  air_no2_high_pct: number | null;
  air_pm10_mean: number | null;
  air_pm10_high_pct: number | null;
  air_pm25_mean: number | null;
  air_pm25_high_pct: number | null;
  noise_traffic_day_high_pct: number | null;
  noise_traffic_night_high_pct: number | null;
  noise_traffic_lden_high_pct: number | null;
  noise_all_day_high_pct: number | null;
  noise_all_night_high_pct: number | null;
  noise_traffic_day_exposed: number | null;
  noise_traffic_night_exposed: number | null;
  traffic_gauges: number;
  traffic_imd_mean: number | null;
  traffic_imd_max: number | null;
}

interface SpeciesExposureRow {
  key: string;
  scientific: string;
  catalan: string;
  trees: number;
  barris: number;
  air_no2_mean: number | null;
  air_pm10_mean: number | null;
  air_pm25_mean: number | null;
  noise_traffic_day_high_pct: number | null;
  noise_traffic_night_high_pct: number | null;
  green_m2_per_inhabitant: number | null;
}

interface AirNoiseData {
  meta: {
    air: {
      dataset: string;
      source_year: number;
      license: string;
      unit: string;
      thresholds: Record<string, number>;
      method: string;
      coverage: Record<string, { coverage_ratio: number | null }>;
    };
    noise: {
      dataset: string;
      source_year: number;
      license: string;
      population_reference: string;
      population_source: string;
      method: string;
    };
    traffic: {
      dataset: string;
      source_year: number;
      license: string;
      scope: string;
      value: string;
      stats: Record<string, number>;
    };
    species: {
      quarter: string;
      min_trees: number;
      method: string;
    };
    note: string;
    totals: {
      city: CityRow;
      validation_ok: boolean;
      validation_errors: string[];
    };
  };
  barris: Record<string, AirNoiseRow>;
  districtes: Record<string, AirNoiseRow>;
  species_exposure: SpeciesExposureRow[];
}

interface FeatureCollectionLike {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: GeoJSON.Geometry;
  }>;
}

const METRIC_KEYS: MetricKey[] = [
  'air_no2_mean',
  'air_pm10_mean',
  'air_pm25_mean',
  'noise_traffic_day_high_pct',
  'noise_traffic_night_high_pct',
  'traffic_imd_mean',
];

const SPECIES_METRIC_KEYS: SpeciesMetricKey[] = [
  'air_no2_mean',
  'air_pm10_mean',
  'air_pm25_mean',
  'noise_traffic_day_high_pct',
  'noise_traffic_night_high_pct',
];

const LEVEL_LABELS: Record<Level, string> = {
  barris: 'Barris',
  districtes: 'Districtes',
};

const METRIC_LABELS: Record<MetricKey, string> = {
  air_no2_mean: 'NO₂ mitjà estimat (2024)',
  air_pm10_mean: 'PM10 mitjà estimat (2024)',
  air_pm25_mean: 'PM2,5 mitjà estimat (2024)',
  noise_traffic_day_high_pct: '% població amb soroll de trànsit de dia ≥ 65 dB(A)',
  noise_traffic_night_high_pct: '% població amb soroll de trànsit de nit ≥ 55 dB(A)',
  traffic_imd_mean: 'IMD mitjà de vehicles/dia (2025)',
};

const SPECIES_METRIC_LABELS: Record<SpeciesMetricKey, string> = {
  air_no2_mean: 'NO₂ mitjà del barri',
  air_pm10_mean: 'PM10 mitjà del barri',
  air_pm25_mean: 'PM2,5 mitjà del barri',
  noise_traffic_day_high_pct: '% població amb soroll de trànsit de dia ≥ 65 dB(A)',
  noise_traffic_night_high_pct: '% població amb soroll de trànsit de nit ≥ 55 dB(A)',
};

const FILL_COLORS = ['#efefef', '#c9c9c9', '#9d9d9d', '#6c6c6c', '#333333'];
const MISSING_COLOR = '#ffffff';

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function fmtDec(value: number | null | undefined, digits: number): string {
  if (!isNumber(value)) return '—';
  return value.toLocaleString('ca-ES', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtPct(value: number | null | undefined): string {
  if (!isNumber(value)) return '—';
  return `${fmtDec(value, 1)} %`;
}

function fmtMetric(metric: MetricKey, value: number | null | undefined): string {
  if (!isNumber(value)) return '—';
  if (metric === 'traffic_imd_mean') return formatNumber(value);
  if (metric === 'noise_traffic_day_high_pct' || metric === 'noise_traffic_night_high_pct') {
    return fmtDec(value, 1);
  }
  return fmtDec(value, 2);
}

function metricWithUnit(metric: MetricKey, value: number | null | undefined): string {
  if (!isNumber(value)) return '—';
  if (metric === 'traffic_imd_mean') return `${formatNumber(value)} vehicles/dia`;
  if (metric === 'noise_traffic_day_high_pct' || metric === 'noise_traffic_night_high_pct') {
    return `${fmtDec(value, 1)} %`;
  }
  return `${fmtDec(value, 2)} µg/m³`;
}

function speciesMetricWithUnit(
  metric: SpeciesMetricKey,
  value: number | null | undefined,
): string {
  if (!isNumber(value)) return '—';
  if (metric === 'noise_traffic_day_high_pct' || metric === 'noise_traffic_night_high_pct') {
    return `${fmtDec(value, 1)} %`;
  }
  return `${fmtDec(value, 2)} µg/m³`;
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

function speciesDisplay(row: SpeciesExposureRow): string {
  const catalan = (row.catalan || '').trim();
  if (catalan && catalan !== '-') return catalan;
  const scientific = (row.scientific || '').trim();
  if (scientific && scientific !== '-') return scientific;
  return row.key;
}

function renderSummary(data: AirNoiseData) {
  const city = data.meta.totals.city;
  const rows = Object.values(data.barris);
  const rankedNo2 = rows
    .filter((row) => isNumber(row.air_no2_mean))
    .sort((a, b) => (b.air_no2_mean as number) - (a.air_no2_mean as number));
  const topNo2 = rankedNo2[0];
  const rankedNoise = rows
    .filter((row) => isNumber(row.noise_traffic_day_high_pct))
    .sort(
      (a, b) =>
        (b.noise_traffic_day_high_pct as number) - (a.noise_traffic_day_high_pct as number),
    );
  const topNoise = rankedNoise[0];

  const intro = document.getElementById('air-summary-intro');
  const headline = document.getElementById('air-headline');
  const stats = document.getElementById('air-stats');
  const status = document.getElementById('air-status');
  const sources = document.getElementById('air-sources');
  if (!headline || !stats) return;

  if (intro) {
    intro.textContent = `Aire 2024 (NO₂, PM10 i PM2,5 per tram) · soroll 2022 (població exposada) · trànsit 2025 (aforaments) · arbrat 2026_3T`;
  }
  if (headline) {
    const no2Phrase = isNumber(city.air_no2_mean)
      ? `El 2024, la concentració mitjana estimada de NO₂ va ser de ${fmtDec(city.air_no2_mean, 2)} µg/m³`
      : 'Hi ha dades d’aire de 2024';
    const noisePhrase =
      isNumber(city.noise_traffic_day_high_pct) && isNumber(city.noise_traffic_day_exposed)
        ? ` i el ${fmtPct(city.noise_traffic_day_high_pct)} de la població vivia el 2022 amb soroll de trànsit de dia de 65 dB(A) o més (${formatNumber(city.noise_traffic_day_exposed)} persones); de nit, el ${fmtPct(city.noise_traffic_night_high_pct)} superava els 55 dB(A).`
        : '.';
    const topPhrase = topNo2
      ? ` El barri amb el NO₂ mitjà més alt és ${topNo2.nom} (${fmtDec(topNo2.air_no2_mean, 2)} µg/m³)${topNoise ? ` i el que té més població exposada a soroll de dia és ${topNoise.nom} (${fmtPct(topNoise.noise_traffic_day_high_pct)})` : ''}.`
      : '';
    headline.textContent = `${no2Phrase}${noisePhrase}${topPhrase}`;
  }
  if (status) {
    status.textContent = `Validació de les agregacions: ${data.meta.totals.validation_ok ? 'correcta' : 'amb errors'}. ${data.meta.air.coverage.no2?.coverage_ratio ? `Cobertura de trams dins dels barris: ${fmtDec((data.meta.air.coverage.no2.coverage_ratio ?? 0) * 100, 1)} %.` : ''}`;
  }
  if (sources) {
    sources.textContent = `Fonts: ${data.meta.air.dataset} (${data.meta.air.source_year}), ${data.meta.noise.dataset} (${data.meta.noise.source_year}), ${data.meta.traffic.dataset} (${data.meta.traffic.source_year}) i padrons municipals. Llicència ${data.meta.air.license}.`;
  }

  const statItems: Array<[string, string]> = [
    ['NO₂ mitjà 2024', metricWithUnit('air_no2_mean', city.air_no2_mean)],
    ['PM10 mitjà 2024', metricWithUnit('air_pm10_mean', city.air_pm10_mean)],
    ['PM2,5 mitjà 2024', metricWithUnit('air_pm25_mean', city.air_pm25_mean)],
    [
      'Població amb soroll de dia ≥ 65 dB',
      isNumber(city.noise_traffic_day_high_pct)
        ? `${fmtPct(city.noise_traffic_day_high_pct)} (${formatNumber(city.noise_traffic_day_exposed ?? 0)} pers.)`
        : '—',
    ],
    [
      'Població amb soroll de nit ≥ 55 dB',
      isNumber(city.noise_traffic_night_high_pct)
        ? `${fmtPct(city.noise_traffic_night_high_pct)} (${formatNumber(city.noise_traffic_night_exposed ?? 0)} pers.)`
        : '—',
    ],
    ['IMD mitjà 2025', metricWithUnit('traffic_imd_mean', city.traffic_imd_mean)],
    ['Aforaments amb dada', formatNumber(city.traffic_gauges)],
    ['Arbres/1.000 habitants', fmtDec(city.trees_per_1000_inhabitants, 1)],
  ];
  stats.innerHTML = statItems
    .map(
      ([label, value]) =>
        `<li class="air-stat"><span class="air-stat__label">${escapeHtml(label)}</span><strong class="air-stat__value">${escapeHtml(value)}</strong></li>`,
    )
    .join('');
}

function setupMap(data: AirNoiseData) {
  const levelSelect = document.getElementById('air-level') as HTMLSelectElement | null;
  const metricSelect = document.getElementById('air-metric') as HTMLSelectElement | null;
  const legend = document.getElementById('air-legend');
  const mapContainer = document.getElementById('air-map');
  const mapWrap = mapContainer?.closest<HTMLElement>('.territory-metrics__map-wrap');
  const tooltip = document.getElementById('air-tooltip');
  const status = document.getElementById('air-map-status');
  const headline = document.getElementById('air-map-headline');
  const tableContainer = document.getElementById('air-table');
  const intro = document.getElementById('air-map-intro');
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
  const rowsFor = (level: Level): AirNoiseRow[] => Object.values(data[level]);

  const mergeCollection = (collection: FeatureCollectionLike, level: Level) => {
    const rows = data[level];
    for (const feature of collection.features) {
      const code = String(feature.properties.codi ?? '');
      const row = rows[code];
      if (!row) continue;
      Object.assign(feature.properties, row);
      for (const metric of METRIC_KEYS) {
        if (!isNumber(feature.properties[metric])) delete feature.properties[metric];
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

  const renderLegend = (rows: AirNoiseRow[], metric: MetricKey, breaks: number[]) => {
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
    const missing = rows.length - values.length;
    if (missing > 0) {
      items.push({ color: MISSING_COLOR, label: `Sense dada (${missing})` });
    }
    legend.innerHTML = items
      .map(
        (item) =>
          `<li class="territory-metrics__legend-item"><span class="territory-metrics__swatch" style="background:${item.color}${item.color === MISSING_COLOR ? ';border:1px solid #9d9d9d' : ''}" aria-hidden="true"></span><span>${escapeHtml(item.label)}</span></li>`,
      )
      .join('');
  };

  const renderTable = (rows: AirNoiseRow[], level: Level, metric: MetricKey) => {
    const sorted = [...rows].sort((a, b) => {
      const aValue = a[metric] ?? -Infinity;
      const bValue = b[metric] ?? -Infinity;
      return bValue - aValue;
    });
    const header = (label: string, active = false) =>
      `<th scope="col"${active ? ' class="is-active-metric"' : ''}>${escapeHtml(label)}</th>`;
    const body = sorted
      .map((row) => {
        const district =
          level === 'barris' ? `<td>${escapeHtml(row.nom_districte ?? '')}</td>` : '';
        const cells: Array<[MetricKey | 'trees' | 'green', string, string]> = [
          ['air_no2_mean', fmtDec(row.air_no2_mean, 2), 'NO₂'],
          ['air_pm10_mean', fmtDec(row.air_pm10_mean, 2), 'PM10'],
          ['air_pm25_mean', fmtDec(row.air_pm25_mean, 2), 'PM2,5'],
          ['noise_traffic_day_high_pct', fmtPct(row.noise_traffic_day_high_pct), 'Soroll dia'],
          ['noise_traffic_night_high_pct', fmtPct(row.noise_traffic_night_high_pct), 'Soroll nit'],
          ['traffic_imd_mean', isNumber(row.traffic_imd_mean) ? formatNumber(row.traffic_imd_mean) : '—', 'IMD'],
          ['trees', fmtDec(row.trees_per_1000_inhabitants, 1), 'Arbres/1.000 hab'],
          ['green', fmtDec(row.green_m2_per_inhabitant, 2), 'Verd m²/hab'],
        ];
        return `<tr><th scope="row">${escapeHtml(row.nom)}</th>${district}${cells
          .map(([key, value]) => `<td${key === metric ? ' class="is-active-metric"' : ''}>${escapeHtml(value)}</td>`)
          .join('')}</tr>`;
      })
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Aire, soroll i trànsit per ${level === 'barris' ? 'barris' : 'districtes'}</caption><thead><tr>${header(level === 'barris' ? 'Barri' : 'Districte')}${level === 'barris' ? header('Districte') : ''}${header('NO₂ (µg/m³)', metric === 'air_no2_mean')}${header('PM10', metric === 'air_pm10_mean')}${header('PM2,5', metric === 'air_pm25_mean')}${header('Soroll dia ≥65 dB', metric === 'noise_traffic_day_high_pct')}${header('Soroll nit ≥55 dB', metric === 'noise_traffic_night_high_pct')}${header('IMD 2025', metric === 'traffic_imd_mean')}${header('Arbres/1.000 hab')}${header('Verd m²/hab')}</tr></thead><tbody>${body}</tbody></table></div>`;
  };

  const renderHeadline = (rows: AirNoiseRow[], level: Level, metric: MetricKey) => {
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
    const missing =
      metric === 'traffic_imd_mean' ? rows.length - sorted.length : rows.length - sorted.length;
    const missingNote =
      missing > 0
        ? metric === 'traffic_imd_mean'
          ? ` ${missing} barris no tenen cap aforament de trànsit.`
          : ` ${missing} barris no tenen dada.`
        : '';
    if (high.codi === low.codi) {
      headline.textContent = `${high.nom} és l’únic ${unitLabel} amb dades.`;
      return;
    }
    headline.textContent = `${high.nom} té el valor més alt de ${METRIC_LABELS[metric].toLowerCase()} (${metricWithUnit(metric, high[metric])}); ${low.nom} té el més baix (${metricWithUnit(metric, low[metric])}).${missingNote}`;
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
      intro.textContent = `${LEVEL_LABELS[level]} · aire 2024, soroll 2022 i trànsit 2025. Passa el punter per sobre d’un territori o fes-hi clic per veure’n els valors.`;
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
      const traffic = isNumber(row.traffic_imd_mean)
        ? `${formatNumber(row.traffic_imd_mean)}${row.traffic_gauges > 0 ? ` (${row.traffic_gauges} aparells)` : ''}`
        : 'Sense aforament';
      tooltip.innerHTML =
        `<div class="timeline__tooltip-title">${escapeHtml(row.nom)}${escapeHtml(district)}</div>` +
        `<div class="timeline__tooltip-row"><span>NO₂ mitjà 2024</span><strong>${escapeHtml(fmtDec(row.air_no2_mean, 2))} µg/m³</strong></div>` +
        `<div class="timeline__tooltip-row"><span>PM10 / PM2,5 2024</span><strong>${escapeHtml(fmtDec(row.air_pm10_mean, 2))} / ${escapeHtml(fmtDec(row.air_pm25_mean, 2))} µg/m³</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Soroll trànsit dia ≥65 dB</span><strong>${escapeHtml(fmtPct(row.noise_traffic_day_high_pct))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Soroll trànsit nit ≥55 dB</span><strong>${escapeHtml(fmtPct(row.noise_traffic_night_high_pct))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>IMD laborable 2025</span><strong>${escapeHtml(traffic)}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Població 2026</span><strong>${escapeHtml(formatNumber(row.population_2026))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Arbres/1.000 hab</span><strong>${escapeHtml(fmtDec(row.trees_per_1000_inhabitants, 1))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Verd públic m²/hab</span><strong>${escapeHtml(fmtDec(row.green_m2_per_inhabitant, 2))}</strong></div>`;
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
    const step: unknown[] = ['step', ['get', metric], colors[0]];
    breaks.forEach((value, index) => {
      step.push(value, colors[index + 1] ?? colors[colors.length - 1]);
    });
    return ['case', ['!', ['has', metric]], MISSING_COLOR, step];
  };

  const updateMap = () => {
    if (!map || !mapReady) return;
    const level = currentLevel();
    const collection = datasets[level];
    if (!collection) return;
    const source = map.getSource('air-territories') as GeoJSONSource | undefined;
    if (source && renderedLevel !== level) {
      source.setData(collection as never);
      renderedLevel = level;
    }
    if (map.getLayer('air-fill')) {
      map.setPaintProperty('air-fill', 'fill-color', paintExpression(currentMetric()) as never);
    }
  };

  const setupMapLayers = () => {
    if (!map) return;
    map.addSource('air-territories', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    const styleLayers = map.getStyle().layers ?? [];
    const beforeId = styleLayers.find((layer) => layer.type === 'symbol')?.id;
    map.addLayer(
      {
        id: 'air-fill',
        type: 'fill',
        source: 'air-territories',
        paint: { 'fill-color': FILL_COLORS[0], 'fill-opacity': 0.82 },
      },
      beforeId,
    );
    map.addLayer(
      {
        id: 'air-outline',
        type: 'line',
        source: 'air-territories',
        paint: { 'line-color': '#333333', 'line-width': 0.7, 'line-opacity': 0.6 },
      },
      beforeId,
    );
    map.on('mousemove', 'air-fill', (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      map!.getCanvas().style.cursor = 'pointer';
      showTooltip(event.originalEvent.clientX, event.originalEvent.clientY, feature.properties ?? {});
    });
    map.on('mouseleave', 'air-fill', () => {
      map!.getCanvas().style.cursor = '';
      if (tooltip) tooltip.hidden = true;
      lastTooltipKey = '';
    });
    map.on('click', 'air-fill', (event) => {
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

function setupSpecies(data: AirNoiseData) {
  const metricSelect = document.getElementById('air-species-metric') as HTMLSelectElement | null;
  const list = document.getElementById('air-species-list');
  const tableContainer = document.getElementById('air-species-table');
  const headline = document.getElementById('air-species-headline');
  const status = document.getElementById('air-species-status');
  if (!metricSelect || !list || !tableContainer) return;

  const render = () => {
    const metric = metricSelect.value as SpeciesMetricKey;
    if (!SPECIES_METRIC_KEYS.includes(metric)) return;
    const rows = [...data.species_exposure].sort((a, b) => {
      const aValue = a[metric] ?? -Infinity;
      const bValue = b[metric] ?? -Infinity;
      if (aValue === bValue) return b.trees - a.trees;
      return bValue - aValue;
    });
    const withValue = rows.filter((row) => isNumber(row[metric]));
    const top = withValue[0];
    if (headline) {
      headline.textContent = top
        ? `Entre les ${rows.length} espècies amb ${data.meta.species.min_trees} exemplars o més, ${speciesDisplay(top)} té la mitjana més alta de ${SPECIES_METRIC_LABELS[metric].toLowerCase()} (${speciesMetricWithUnit(metric, top[metric])}), ponderant els barris on té exemplars.`
        : 'No hi ha dades suficients per ordenar les espècies.';
    }
    if (status) {
      status.textContent = `Exposició territorial aproximada: cada espècie es pondera pels exemplars de ${data.meta.species.quarter} a cada barri; no és una mesura al carrer de cada arbre.`;
    }
    list.innerHTML = withValue
      .slice(0, 15)
      .map((row, index) => {
        const name = speciesDisplay(row);
        const href = withBase(`especies/${speciesSlug(row.key)}/`);
        return `<li><span><strong>${index + 1}.</strong> <a href="${escapeHtml(href)}">${escapeHtml(name)}</a> <span class="air-species-list__value">(${escapeHtml(formatNumber(row.trees))} ex.)</span></span><span class="air-species-list__value">${escapeHtml(speciesMetricWithUnit(metric, row[metric]))}</span></li>`;
      })
      .join('');

    const body = rows
      .map((row) => {
        const href = withBase(`especies/${speciesSlug(row.key)}/`);
        return `<tr><th scope="row"><a href="${escapeHtml(href)}">${escapeHtml(speciesDisplay(row))}</a></th><td>${escapeHtml(formatNumber(row.trees))}</td><td>${escapeHtml(formatNumber(row.barris))}</td><td>${escapeHtml(fmtDec(row.air_no2_mean, 2))}</td><td>${escapeHtml(fmtDec(row.air_pm10_mean, 2))}</td><td>${escapeHtml(fmtDec(row.air_pm25_mean, 2))}</td><td>${escapeHtml(fmtPct(row.noise_traffic_day_high_pct))}</td><td>${escapeHtml(fmtPct(row.noise_traffic_night_high_pct))}</td></tr>`;
      })
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Exposició territorial de les espècies</caption><thead><tr><th scope="col">Espècie</th><th scope="col">Exemplars</th><th scope="col">Barris</th><th scope="col">NO₂ (µg/m³)</th><th scope="col">PM10 (µg/m³)</th><th scope="col">PM2,5 (µg/m³)</th><th scope="col">Soroll dia ≥65 dB</th><th scope="col">Soroll nit ≥55 dB</th></tr></thead><tbody>${body}</tbody></table></div>`;
  };

  metricSelect.addEventListener('change', render);
  render();
}

async function init() {
  const headline = document.getElementById('air-headline');
  try {
    const data = await loadJson<AirNoiseData>('air_noise_metrics.json');
    renderSummary(data);
    setupMap(data);
    setupSpecies(data);
  } catch (error) {
    console.error(error);
    if (headline) headline.textContent = 'No s’han pogut carregar les dades d’aire, soroll i trànsit.';
    const status = document.getElementById('air-map-status');
    if (status) status.textContent = 'Torna-ho a provar més tard.';
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void init());
} else {
  void init();
}
