import { escapeHtml, formatNumber, quarterLabel } from './format';
import { loadJson } from './data-store';
import { whenNearViewport } from './lazy';
import { withBase } from '../config/paths';
import { speciesSlug } from '../lib/species-slug';
import { MAP_CONFIG, mapBaseOptions } from '../config/map';
import { removePlaceLayers } from '../config/basemap';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Map as MapLibreMap } from 'maplibre-gl';

type ScopeKey = 'viari' | 'zona' | 'parcs' | 'total';
type MetricKey = 'shannon' | 'simpson' | 'richness' | 'top5_share';
type SeriesKey =
  | MetricKey
  | 'total'
  | 'shannon_effective'
  | 'simpson_effective'
  | 'pielou';
type MetricSeries = Record<SeriesKey, Array<number | null>>;
type ScopeSeries = Record<ScopeKey, MetricSeries>;

interface TopSpecies {
  key: string;
  name: string;
  count: number;
  share: number;
}

interface EntitySeries {
  series: ScopeSeries;
  top_species: TopSpecies[];
}

interface DistrictEntry extends EntitySeries {
  nom: string;
}

interface DiversityData {
  meta: {
    quarters: string[];
    latest_quarter: string;
    scopes: Record<ScopeKey, string>;
    excluded_latest: { markers: number; unknown_district: number };
  };
  city: EntitySeries;
  districtes: Record<string, DistrictEntry>;
}

interface MapRow {
  code: string;
  nom: string;
  total: number | null;
  richness: number | null;
  shannon: number | null;
  shannon_effective: number | null;
  simpson: number | null;
  simpson_effective: number | null;
  pielou: number | null;
  top5_share: number | null;
  top_species: TopSpecies[];
}

interface FeatureCollectionLike {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: GeoJSON.Geometry;
  }>;
}

const METRIC_LABELS: Record<MetricKey, string> = {
  shannon: 'Shannon (H)',
  simpson: 'Simpson (1 − D)',
  richness: 'riquesa d’espècies',
  top5_share: 'quota top 5',
};

const FILL_COLORS = ['#efefef', '#c9c9c9', '#9d9d9d', '#6c6c6c', '#333333'];

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function fmtInt(value: number | null | undefined): string {
  return isNumber(value) ? formatNumber(value) : '—';
}

function fmtDec(value: number | null | undefined, digits = 2): string {
  if (!isNumber(value)) return '—';
  return value.toLocaleString('ca-ES', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtPct(value: number | null | undefined): string {
  if (!isNumber(value)) return '—';
  return `${(value * 100).toLocaleString('ca-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })} %`;
}

function fmtMetric(metric: MetricKey, value: number | null | undefined): string {
  if (!isNumber(value)) return '—';
  if (metric === 'richness') return fmtInt(value);
  if (metric === 'top5_share') return fmtPct(value);
  if (metric === 'simpson') return fmtDec(value, 3);
  return fmtDec(value, 2);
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

function renderSummary(data: DiversityData) {
  const quarters = data.meta.quarters;
  const latestIndex = quarters.indexOf(data.meta.latest_quarter);
  const latest = data.city.series.total;
  const intro = document.getElementById('diversity-summary-intro');
  const headline = document.getElementById('diversity-headline');
  const stats = document.getElementById('diversity-stats');
  const trend = document.getElementById('diversity-trend');
  const topList = document.getElementById('diversity-top');
  const status = document.getElementById('diversity-status');
  if (latestIndex < 0 || !headline || !stats) return;

  const total = latest.total[latestIndex];
  const richness = latest.richness[latestIndex];
  const shannon = latest.shannon[latestIndex];
  const shannonEffective = latest.shannon_effective[latestIndex];
  const simpson = latest.simpson[latestIndex];
  const simpsonEffective = latest.simpson_effective[latestIndex];
  const pielou = latest.pielou[latestIndex];
  const top5 = latest.top5_share[latestIndex];
  const quarter = quarterLabel(data.meta.latest_quarter);

  if (intro) {
    const excluded =
      data.meta.excluded_latest.markers + data.meta.excluded_latest.unknown_district;
    const excludedNote = excluded
      ? ` · ${fmtInt(excluded)} registres exclosos (marcadors o sense districte)`
      : '';
    intro.textContent = `${quarter} · tots els àmbits · ${fmtInt(total)} exemplars${excludedNote}`;
  }

  headline.textContent = `El ${quarter} Barcelona té ${fmtInt(total)} exemplars de ${fmtInt(richness)} espècies. Les cinc espècies principals en concentren el ${fmtPct(top5)} i l’índex de Shannon és ${fmtDec(shannon, 2)} (equivalent a ${fmtDec(shannonEffective, 1)} espècies ben repartides).`;

  const statItems: Array<[string, string]> = [
    ['Exemplars', fmtInt(total)],
    ['Espècies (riquesa)', fmtInt(richness)],
    ['Shannon (H)', `${fmtDec(shannon, 2)} · ${fmtDec(shannonEffective, 1)} equivalents`],
    ['Simpson (1 − D)', `${fmtDec(simpson, 3)} · ${fmtDec(simpsonEffective, 1)} equivalents`],
    ['Equitat de Pielou', fmtDec(pielou, 2)],
    ['Top 5 espècies', fmtPct(top5)],
  ];
  stats.innerHTML = statItems
    .map(
      ([label, value]) =>
        `<li class="diversity-stat"><span class="diversity-stat__label">${escapeHtml(label)}</span><strong class="diversity-stat__value">${escapeHtml(value)}</strong></li>`,
    )
    .join('');

  if (trend) {
    const viari = data.city.series.viari;
    const firstH = viari.shannon[0];
    const lastH = viari.shannon[latestIndex];
    const firstRichness = viari.richness[0];
    const lastRichness = viari.richness[latestIndex];
    const firstTop5 = viari.top5_share[0];
    const lastTop5 = viari.top5_share[latestIndex];
    if (isNumber(firstH) && isNumber(lastH) && isNumber(firstRichness) && isNumber(lastRichness)) {
      const diff = lastH - firstH;
      const verb =
        Math.abs(diff) < 0.01 ? 'es manté pràcticament igual' : diff > 0 ? 'puja' : 'baixa';
      trend.textContent = `Amb cobertura constant (arbrat viari, ${quarterLabel(quarters[0])}–${quarter}) l’índex de Shannon ${verb}: de ${fmtDec(firstH, 3)} a ${fmtDec(lastH, 3)}. La riquesa passa de ${fmtInt(firstRichness)} a ${fmtInt(lastRichness)} espècies i la quota de les cinc espècies principals, del ${fmtPct(firstTop5)} al ${fmtPct(lastTop5)}.`;
    }
  }

  if (topList) {
    topList.innerHTML = data.city.top_species
      .map(
        (species) =>
          `<li><a href="${withBase(`especies/${speciesSlug(species.key)}/`)}">${escapeHtml(species.name)}</a> <span class="diversity-top__value">${escapeHtml(fmtInt(species.count))} exemplars · ${escapeHtml(fmtPct(species.share))}</span></li>`,
      )
      .join('');
  }
  if (status) status.textContent = '';

  const sampleNote = document.getElementById('diversity-sample-note');
  if (sampleNote) {
    const totals = Object.values(data.districtes)
      .map((entry) => entry.series.total.total[latestIndex])
      .filter((value): value is number => isNumber(value));
    if (totals.length) {
      sampleNote.textContent = `Els índexs depenen de la mida de la mostra: com més exemplars hi ha, més espècies rares poden aparèixer. Als districtes les mostres són grans (entre ${fmtInt(Math.min(...totals))} i ${fmtInt(Math.max(...totals))} exemplars el ${quarter}), però les comparacions s’han de llegir juntament amb la taula i la sèrie temporal.`;
    }
  }
}

function renderChartTable(
  data: DiversityData,
  scope: ScopeKey,
  container: HTMLElement | null,
) {
  if (!container) return;
  const series = data.city.series[scope];
  const quarters = data.meta.quarters;
  const rows = quarters
    .map((quarter, index) => {
      const available = isNumber(series.total[index]);
      const cells = available
        ? [
            fmtInt(series.total[index]),
            fmtInt(series.richness[index]),
            fmtDec(series.shannon[index], 2),
            fmtDec(series.shannon_effective[index], 1),
            fmtDec(series.simpson[index], 3),
            fmtDec(series.pielou[index], 2),
            fmtPct(series.top5_share[index]),
          ]
        : Array(7).fill('—');
      return `<tr><th scope="row">${escapeHtml(quarterLabel(quarter))}</th>${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`;
    })
    .join('');
  container.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Diversitat de la ciutat per trimestre (${escapeHtml(data.meta.scopes[scope])})</caption><thead><tr><th scope="col">Trimestre</th><th scope="col">Exemplars</th><th scope="col">Riquesa</th><th scope="col">Shannon (H)</th><th scope="col">e^H</th><th scope="col">Simpson (1 − D)</th><th scope="col">Pielou</th><th scope="col">Top 5 (%)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderLineChart(
  data: DiversityData,
  scope: ScopeKey,
  metric: MetricKey,
  container: HTMLElement,
  note: HTMLElement | null,
) {
  const quarters = data.meta.quarters;
  const series = data.city.series[scope];
  const values = series[metric];
  if (note) {
    if (scope === 'total') {
      note.textContent =
        'Tota la ciutat suma els àmbits disponibles: el 2018_1T només hi ha viari, el 2018_2T entra zona i el 2021_1T entren parcs (coincidint amb el tall metodològic). Els salts de cobertura poden moure l’índex.';
    } else if (scope === 'zona') {
      note.textContent =
        'La sèrie de zona comença el 2018_2T; els trimestres anteriors queden com a buits i no com a zero.';
    } else if (scope === 'parcs') {
      note.textContent =
        'La sèrie de parcs comença el 2021_1T; els trimestres anteriors queden com a buits i no com a zero.';
    } else {
      note.textContent =
        'L’arbrat viari té cobertura completa (2018_1T–2026_3T) i és la sèrie més comparable al llarg del temps.';
    }
  }

  const numeric = values.filter((value): value is number => isNumber(value));
  if (!numeric.length) {
    container.innerHTML = `<p class="diversity-chart__empty">No hi ha dades per a aquest àmbit i mètrica.</p>`;
    return;
  }

  const width = 840;
  const height = 340;
  const margin = { top: 20, right: 20, bottom: 46, left: 70 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const rawMin = Math.min(...numeric);
  const rawMax = Math.max(...numeric);
  const span = rawMax - rawMin;
  const pad = span > 0 ? span * 0.12 : Math.max(Math.abs(rawMax) * 0.05, 0.01);
  const upperCap = metric === 'simpson' || metric === 'top5_share' ? 1 : Infinity;
  let yMin = Math.max(0, rawMin - pad);
  let yMax = Math.min(upperCap, rawMax + pad);
  if (yMax <= yMin) yMax = yMin + 1;

  const x = (index: number) =>
    margin.left + (quarters.length <= 1 ? plotW / 2 : (index / (quarters.length - 1)) * plotW);
  const y = (value: number) =>
    margin.top + plotH - ((value - yMin) / (yMax - yMin)) * plotH;

  const tickCount = 4;
  const ticks = Array.from(
    { length: tickCount + 1 },
    (_, index) => yMin + ((yMax - yMin) * index) / tickCount,
  );
  const yGrid = ticks
    .map(
      (tick) =>
        `<line x1="${margin.left}" x2="${width - margin.right}" y1="${y(tick).toFixed(1)}" y2="${y(tick).toFixed(1)}" stroke="#d9d9d9" />` +
        `<text x="${margin.left - 8}" y="${(y(tick) + 4).toFixed(1)}" text-anchor="end" class="diversity-axis-label">${escapeHtml(fmtMetric(metric, tick))}</text>`,
    )
    .join('');

  let path = '';
  let penDown = false;
  const points: string[] = [];
  values.forEach((value, index) => {
    if (!isNumber(value)) {
      penDown = false;
      return;
    }
    path += `${penDown ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)} `;
    penDown = true;
    points.push(
      `<circle cx="${x(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="1.7" fill="#333333" />`,
    );
  });

  const xStep = Math.max(1, Math.ceil(quarters.length / 7));
  const xLabels = quarters
    .map((quarter, index) =>
      index % xStep === 0 || index === quarters.length - 1
        ? `<text x="${x(index).toFixed(1)}" y="${height - margin.bottom + 20}" text-anchor="middle" class="diversity-axis-label">${escapeHtml(quarterLabel(quarter))}</text>`
        : '',
    )
    .join('');

  const cutIndex = quarters.indexOf('2021_1T');
  const cutLine =
    cutIndex >= 0
      ? `<line x1="${x(cutIndex).toFixed(1)}" x2="${x(cutIndex).toFixed(1)}" y1="${margin.top}" y2="${margin.top + plotH}" stroke="#6b7280" stroke-dasharray="4 4" />` +
        `<text x="${(x(cutIndex) + 6).toFixed(1)}" y="${margin.top + 12}" class="diversity-axis-label">Tall 23/03/2021</text>`
      : '';

  const metricLabel = METRIC_LABELS[metric];
  const scopeLabel = data.meta.scopes[scope];
  container.innerHTML =
    `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Evolució de ${escapeHtml(metricLabel)} a ${escapeHtml(scopeLabel)}">` +
    yGrid +
    `<path d="${path.trim()}" fill="none" stroke="#333333" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />` +
    points.join('') +
    cutLine +
    xLabels +
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${margin.top + plotH}" y2="${margin.top + plotH}" stroke="#6b7280" />` +
    `<text x="${margin.left}" y="13" class="diversity-axis-label">${escapeHtml(metricLabel)} · ${escapeHtml(scopeLabel)}</text>` +
    `<rect class="diversity-chart__overlay" x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}" fill="transparent" />` +
    `</svg><div class="diversity-chart__tooltip" hidden></div>`;

  const svg = container.querySelector('svg');
  const tooltip = container.querySelector<HTMLElement>('.diversity-chart__tooltip');
  if (!svg || !tooltip || quarters.length === 0) return;

  const metricRow = (key: MetricKey, label: string, index: number) =>
    `<div class="timeline__tooltip-row${key === metric ? ' is-active' : ''}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(fmtMetric(key, series[key][index]))}</strong></div>`;

  let lastIndex = -1;
  let tooltipWidth = 180;
  svg.addEventListener('pointermove', (event) => {
    const rect = svg.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = Math.min(1, Math.max(0, (px - margin.left) / plotW));
    const index = Math.round(ratio * (quarters.length - 1));
    if (index !== lastIndex) {
      lastIndex = index;
      tooltip.hidden = false;
      if (!isNumber(values[index])) {
        tooltip.innerHTML = `<div class="timeline__tooltip-title">${escapeHtml(quarterLabel(quarters[index]))}</div><span>Sense dades en aquest àmbit.</span>`;
      } else {
        tooltip.innerHTML =
          `<div class="timeline__tooltip-title">${escapeHtml(quarterLabel(quarters[index]))}</div>` +
          `<div class="timeline__tooltip-row"><span>Exemplars</span><strong>${escapeHtml(fmtInt(series.total[index]))}</strong></div>` +
          metricRow('richness', 'Riquesa', index) +
          metricRow('shannon', 'Shannon (H)', index) +
          metricRow('simpson', 'Simpson (1 − D)', index) +
          metricRow('top5_share', 'Top 5 (%)', index);
      }
      tooltipWidth = tooltip.offsetWidth || 180;
    } else {
      tooltip.hidden = false;
    }
    const svgRect = svg.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const center = (x(index) / width) * svgRect.width + (svgRect.left - containerRect.left);
    const left = Math.min(
      Math.max(4, center - tooltipWidth / 2),
      containerRect.width - tooltipWidth - 4,
    );
    tooltip.style.left = `${left}px`;
    tooltip.style.top = '12px';
  });
  svg.addEventListener('pointerleave', () => {
    tooltip.hidden = true;
  });
}

function setupChart(data: DiversityData) {
  const scopeSelect = document.getElementById('diversity-scope') as HTMLSelectElement | null;
  const metricSelect = document.getElementById('diversity-metric') as HTMLSelectElement | null;
  const container = document.getElementById('diversity-chart');
  const note = document.getElementById('diversity-chart-note');
  const tableContainer = document.getElementById('diversity-chart-table');
  if (!scopeSelect || !metricSelect || !container) return;

  const render = () => {
    const scope = scopeSelect.value as ScopeKey;
    const metric = metricSelect.value as MetricKey;
    renderChartTable(data, scope, tableContainer);
    renderLineChart(data, scope, metric, container, note);
  };
  scopeSelect.addEventListener('change', render);
  metricSelect.addEventListener('change', render);
  render();
}

function buildMapRows(data: DiversityData): MapRow[] {
  const latestIndex = data.meta.quarters.indexOf(data.meta.latest_quarter);
  if (latestIndex < 0) return [];
  return Object.entries(data.districtes).map(([code, entry]) => {
    const series = entry.series.total;
    return {
      code,
      nom: entry.nom,
      total: series.total[latestIndex] ?? null,
      richness: series.richness[latestIndex] ?? null,
      shannon: series.shannon[latestIndex] ?? null,
      shannon_effective: series.shannon_effective[latestIndex] ?? null,
      simpson: series.simpson[latestIndex] ?? null,
      simpson_effective: series.simpson_effective[latestIndex] ?? null,
      pielou: series.pielou[latestIndex] ?? null,
      top5_share: series.top5_share[latestIndex] ?? null,
      top_species: entry.top_species,
    };
  });
}

function setupMap(data: DiversityData) {
  const metricSelect = document.getElementById(
    'diversity-map-metric',
  ) as HTMLSelectElement | null;
  const legend = document.getElementById('diversity-map-legend');
  const mapContainer = document.getElementById('diversity-map');
  const mapWrap = mapContainer?.closest<HTMLElement>('.territory-metrics__map-wrap');
  const tooltip = document.getElementById('diversity-map-tooltip');
  const status = document.getElementById('diversity-map-status');
  const headline = document.getElementById('diversity-map-headline');
  const tableContainer = document.getElementById('diversity-map-table');
  const intro = document.getElementById('diversity-map-intro');
  if (!metricSelect || !legend || !mapContainer || !tableContainer) return;

  const rows = buildMapRows(data);
  const rowByCode = new Map(rows.map((row) => [row.code, row]));
  if (intro) {
    intro.textContent = `Últim trimestre comú (${quarterLabel(data.meta.latest_quarter)}), tots els àmbits disponibles. Passa el punter per sobre d’un districte o fes-hi clic per veure’n els valors i les espècies principals.`;
  }

  const setStatus = (message: string) => {
    if (!status) return;
    status.textContent = message;
    status.hidden = !message;
  };
  const currentMetric = () => metricSelect.value as MetricKey;

  const renderLegend = (breaks: number[], metric: MetricKey) => {
    const values = rows
      .map((row) => row[metric])
      .filter((value): value is number => isNumber(value));
    if (!values.length) {
      legend.innerHTML = '';
      return;
    }
    const colors = FILL_COLORS.slice(0, breaks.length + 1);
    const min = Math.min(...values);
    const max = Math.max(...values);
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

  const renderTable = (rowsForTable: MapRow[], metric: MetricKey) => {
    const sorted = [...rowsForTable].sort((a, b) => {
      const aValue = a[metric] ?? -Infinity;
      const bValue = b[metric] ?? -Infinity;
      return bValue - aValue;
    });
    const header = (label: string, active = false) =>
      `<th scope="col"${active ? ' class="is-active-metric"' : ''}>${escapeHtml(label)}</th>`;
    const body = sorted
      .map(
        (row) =>
          `<tr><th scope="row">${escapeHtml(row.nom)}</th><td>${escapeHtml(fmtInt(row.total))}</td><td>${escapeHtml(fmtInt(row.richness))}</td><td>${escapeHtml(fmtDec(row.shannon, 2))}</td><td>${escapeHtml(fmtDec(row.shannon_effective, 1))}</td><td>${escapeHtml(fmtDec(row.simpson, 3))}</td><td>${escapeHtml(fmtDec(row.pielou, 2))}</td><td>${escapeHtml(fmtPct(row.top5_share))}</td></tr>`,
      )
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Diversitat per districte (${escapeHtml(quarterLabel(data.meta.latest_quarter))})</caption><thead><tr>${header('Districte')}${header('Exemplars')}${header('Riquesa')}${header('Shannon (H)', metric === 'shannon')}${header('e^H')}${header('Simpson (1 − D)', metric === 'simpson')}${header('Pielou')}${header('Top 5 (%)', metric === 'top5_share')}</tr></thead><tbody>${body}</tbody></table></div>`;
  };

  const renderHeadline = (rowsForHeadline: MapRow[], metric: MetricKey) => {
    if (!headline) return;
    const sorted = [...rowsForHeadline]
      .filter((row) => isNumber(row[metric]))
      .sort((a, b) => (b[metric] as number) - (a[metric] as number));
    if (!sorted.length) {
      headline.textContent = '';
      return;
    }
    const high = sorted[0];
    const low = sorted[sorted.length - 1];
    if (high.code === low.code) {
      headline.textContent = `${high.nom} és l’únic districte amb dades.`;
      return;
    }
    const suffix =
      metric === 'top5_share' ? ' En aquesta mètrica, un valor més baix indica més diversitat.' : '';
    headline.textContent = `${high.nom} té el valor més alt de ${METRIC_LABELS[metric]} (${fmtMetric(metric, high[metric])}) i ${low.nom} el més baix (${fmtMetric(metric, low[metric])}).${suffix}`;
  };

  let map: MapLibreMap | null = null;
  let mapReady = false;
  let lastTooltipCode = '';
  let tooltipWidth = 0;
  let tooltipHeight = 0;

  const showTooltip = (clientX: number, clientY: number, code: string) => {
    const row = rowByCode.get(code);
    if (!row || !tooltip || !mapWrap) return;
    if (code !== lastTooltipCode) {
      lastTooltipCode = code;
      const top = row.top_species
        .slice(0, 3)
        .map((species) => `${escapeHtml(species.name)} ${escapeHtml(fmtPct(species.share))}`)
        .join(' · ');
      tooltip.innerHTML =
        `<div class="timeline__tooltip-title">${escapeHtml(row.nom)}</div>` +
        `<div class="timeline__tooltip-row"><span>Exemplars</span><strong>${escapeHtml(fmtInt(row.total))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Espècies</span><strong>${escapeHtml(fmtInt(row.richness))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Shannon (H)</span><strong>${escapeHtml(fmtDec(row.shannon, 2))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Simpson (1 − D)</span><strong>${escapeHtml(fmtDec(row.simpson, 3))}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Top 5 espècies</span><strong>${escapeHtml(fmtPct(row.top5_share))}</strong></div>` +
        (top ? `<div class="diversity-tooltip-species">Principals: ${top}</div>` : '');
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

  const renderMap = () => {
    const metric = currentMetric();
    const values = rows
      .map((row) => row[metric])
      .filter((value): value is number => isNumber(value));
    if (!values.length) {
      if (headline) headline.textContent = '';
      return;
    }
    const breaks = quantileBreaks(values, FILL_COLORS.length);
    const colors = FILL_COLORS.slice(0, breaks.length + 1);
    const expression: unknown[] = ['step', ['coalesce', ['get', metric], 0], colors[0]];
    breaks.forEach((value, index) => {
      expression.push(value, colors[index + 1] ?? colors[colors.length - 1]);
    });
    if (map && mapReady && map.getLayer('diversity-fill')) {
      map.setPaintProperty('diversity-fill', 'fill-color', expression as never);
    }
    renderLegend(breaks, metric);
    renderTable(rows, metric);
    renderHeadline(rows, metric);
    mapContainer.setAttribute(
      'aria-label',
      `Mapa de ${METRIC_LABELS[metric]} per districtes el ${quarterLabel(data.meta.latest_quarter)}`,
    );
  };

  const initMap = async () => {
    try {
      setStatus('Carregant el mapa temàtic…');
      const [maplibregl, response, collection] = await Promise.all([
        import('maplibre-gl'),
        fetch(MAP_CONFIG.basemapStyleUrl, { headers: { Accept: 'application/json' } }),
        loadJson<FeatureCollectionLike>('territoris_districtes.geojson'),
      ]);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      maplibregl.setWorkerUrl(maplibreWorkerUrl);
      const style = removePlaceLayers(await response.json());

      for (const feature of collection.features) {
        const code = String(feature.properties.codi ?? '');
        const row = rowByCode.get(code);
        if (!row) continue;
        Object.assign(feature.properties, {
          total: row.total,
          richness: row.richness,
          shannon: row.shannon,
          shannon_effective: row.shannon_effective,
          simpson: row.simpson,
          simpson_effective: row.simpson_effective,
          pielou: row.pielou,
          top5_share: row.top5_share,
        });
      }

      map = new maplibregl.Map({
        container: mapContainer,
        style,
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
      map.on('load', () => {
        if (!map) return;
        map.addSource('diversity-districtes', {
          type: 'geojson',
          data: collection as never,
        });
        const styleLayers = map.getStyle().layers ?? [];
        const beforeId = styleLayers.find((layer) => layer.type === 'symbol')?.id;
        map.addLayer(
          {
            id: 'diversity-fill',
            type: 'fill',
            source: 'diversity-districtes',
            paint: { 'fill-color': FILL_COLORS[0], 'fill-opacity': 0.82 },
          },
          beforeId,
        );
        map.addLayer(
          {
            id: 'diversity-outline',
            type: 'line',
            source: 'diversity-districtes',
            paint: {
              'line-color': '#333333',
              'line-width': 0.7,
              'line-opacity': 0.6,
            },
          },
          beforeId,
        );
        map.on('mousemove', 'diversity-fill', (event) => {
          const feature = event.features?.[0];
          if (!feature) return;
          map!.getCanvas().style.cursor = 'pointer';
          showTooltip(
            event.originalEvent.clientX,
            event.originalEvent.clientY,
            String(feature.properties?.codi ?? ''),
          );
        });
        map.on('mouseleave', 'diversity-fill', () => {
          map!.getCanvas().style.cursor = '';
          if (tooltip) tooltip.hidden = true;
          lastTooltipCode = '';
        });
        map.on('click', 'diversity-fill', (event) => {
          const feature = event.features?.[0];
          if (!feature) return;
          showTooltip(
            event.originalEvent.clientX,
            event.originalEvent.clientY,
            String(feature.properties?.codi ?? ''),
          );
        });
        mapReady = true;
        setStatus('');
        renderMap();
      });
      map.on('error', (event) => console.error('MapLibre error:', event.error));
    } catch (error) {
      console.error(error);
      setStatus('No s’ha pogut carregar el mapa temàtic. Torna-ho a provar més tard.');
    }
  };

  metricSelect.addEventListener('change', renderMap);
  renderTable(rows, currentMetric());
  renderHeadline(rows, currentMetric());
  renderLegend(quantileBreaks(
    rows.map((row) => row[currentMetric()]).filter((value): value is number => isNumber(value)),
    FILL_COLORS.length,
  ), currentMetric());

  whenNearViewport(mapContainer, () => void initMap());
}

async function init() {
  const headline = document.getElementById('diversity-headline');
  const status = document.getElementById('diversity-status');
  try {
    const data = await loadJson<DiversityData>('diversity.json');
    renderSummary(data);
    setupChart(data);
    setupMap(data);
  } catch (error) {
    console.error(error);
    if (headline) headline.textContent = 'No s’han pogut carregar les dades de diversitat.';
    if (status) status.textContent = 'Torna-ho a provar més tard.';
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void init());
} else {
  void init();
}
