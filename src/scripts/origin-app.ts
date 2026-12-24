import { loadJson, loadSpeciesData } from './data-store';
import { withBase } from '../config/paths';

type OriginKey = 'autoctona' | 'exotica' | 'hibrida' | 'desconeguda';

interface OriginEntry {
  origen: OriginKey;
  invasora: boolean | null;
  confianca: string | null;
  nota?: string;
}

interface OriginSummary {
  quarter: string;
  species_total: number;
  species_classified: number;
  species_unknown: number;
  species_by_origin: Record<OriginKey, number>;
  latest_total: number;
  latest_by_origin: Record<OriginKey, number>;
  latest_classified_individuals: number;
  latest_coverage_ratio: number;
  invasive_species: number;
  invasive_individuals: number;
  invasive_ratio: number;
}

interface OriginData {
  meta: {
    quarter: string;
    definition: string;
    invasive_definition: string;
    sources: string[];
    updated: string | null;
    note: string;
    origin_labels: Record<OriginKey, string>;
    summary: OriginSummary;
  };
  species: Record<string, OriginEntry>;
}

interface SpeciesEntry {
  scientific: string;
  catalan: string;
  castella: string;
  values: Record<string, Array<number | null>>;
}

interface SpeciesData {
  quarters: string[];
  species: Record<string, SpeciesEntry>;
}

const ORDER: OriginKey[] = ['autoctona', 'exotica', 'hibrida', 'desconeguda'];
const COLORS: Record<OriginKey, string> = {
  autoctona: '#4a4a4a',
  exotica: '#8a8a8a',
  hibrida: '#bdbdbd',
  desconeguda: '#e4e4e4',
};
const BADGES: Record<OriginKey, string> = {
  autoctona: 'Autòctona',
  exotica: 'Exòtica',
  hibrida: 'Híbrida',
  desconeguda: 'Desconeguda',
};
const PAGE_SIZE = 100;

function safeOrigin(value: unknown): OriginKey {
  return ORDER.includes(value as OriginKey) ? (value as OriginKey) : 'desconeguda';
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalize(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

function fmt(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return Math.round(value).toLocaleString('ca-ES');
}

function pct(value: number): string {
  return `${(value * 100).toLocaleString('ca-ES', { maximumFractionDigits: 1 })} %`;
}

function quarterLabel(q: string): string {
  return q.replace('_', ' ');
}

function speciesName(entry: SpeciesEntry, key: string): string {
  const catalan = (entry.catalan || '').trim();
  if (catalan && catalan !== '-') return catalan;
  const scientific = (entry.scientific || '').trim();
  return scientific || key;
}

async function init() {
  const headline = document.getElementById('origin-headline');
  const subtitle = document.getElementById('origin-subtitle');
  const stats = document.getElementById('origin-stats');
  const chartContainer = document.getElementById('origin-chart');
  const legend = document.getElementById('origin-legend');
  const chartTable = document.getElementById('origin-chart-table');
  const tableContainer = document.getElementById('origin-table');
  const tableStatus = document.getElementById('origin-table-status');
  const moreButton = document.getElementById('origin-more') as HTMLButtonElement | null;
  const searchInput = document.getElementById('origin-search') as HTMLInputElement | null;
  const originFilter = document.getElementById('origin-filter') as HTMLSelectElement | null;
  const invasiveFilter = document.getElementById('origin-invasive') as HTMLInputElement | null;
  const sources = document.getElementById('origin-sources');
  const areaStatus = document.getElementById('origin-area-status');
  if (!headline || !stats || !chartContainer || !tableContainer) return;

  let originData: OriginData;
  let speciesData: SpeciesData;
  try {
    [originData, speciesData] = await Promise.all([
      loadJson<OriginData>('species_origin.json'),
      loadSpeciesData<SpeciesData>(),
    ]);
  } catch (error) {
    console.error(error);
    headline.textContent = 'No s’han pogut carregar les dades d’origen.';
    return;
  }

  const { meta } = originData;
  const summary = meta.summary;
  const quarters = speciesData.quarters;
  const labels = meta.origin_labels;
  if (sources) {
    sources.textContent = `Fonts: ${meta.sources.join('; ')}. Darrera revisió: ${meta.updated || '—'}. ${meta.note || ''}`;
  }
  if (areaStatus) {
    areaStatus.textContent = `Cobertura de la classificació: ${summary.species_classified} de ${summary.species_total} espècies (${pct(summary.latest_coverage_ratio)} dels exemplars de ${quarterLabel(summary.quarter)}).`;
  }

  if (subtitle) {
    subtitle.textContent = `${quarterLabel(summary.quarter)} · tots els àmbits · ${fmt(summary.latest_total)} exemplars`;
  }
  const total = summary.latest_total || 1;
  headline.textContent = `El ${pct(summary.latest_by_origin.autoctona / total)} de l’arbrat és autòcton de la conca mediterrània, el ${pct(summary.latest_by_origin.exotica / total)} és exòtic i el ${pct(summary.latest_by_origin.hibrida / total)} és híbrid o cultivar.`;

  const statItems: Array<[string, string]> = [
    ['Exemplars total', fmt(summary.latest_total)],
    ['Autòctones', `${fmt(summary.latest_by_origin.autoctona)} (${pct(summary.latest_by_origin.autoctona / total)})`],
    ['Exòtiques', `${fmt(summary.latest_by_origin.exotica)} (${pct(summary.latest_by_origin.exotica / total)})`],
    ['Híbrides o cultivars', `${fmt(summary.latest_by_origin.hibrida)} (${pct(summary.latest_by_origin.hibrida / total)})`],
    ['Desconegudes', `${fmt(summary.latest_by_origin.desconeguda)} (${pct(summary.latest_by_origin.desconeguda / total)})`],
    ['Exòtiques invasores', `${fmt(summary.invasive_individuals)} (${pct(summary.invasive_ratio)})`],
  ];
  stats.innerHTML = statItems
    .map(
      ([label, value]) =>
        `<li class="species-stat"><span class="species-stat__label">${esc(label)}</span><strong class="species-stat__value">${esc(value)}</strong></li>`,
    )
    .join('');

  // Sèries agregades per origen i trimestre
  const series: Record<OriginKey, number[]> = {
    autoctona: new Array(quarters.length).fill(0),
    exotica: new Array(quarters.length).fill(0),
    hibrida: new Array(quarters.length).fill(0),
    desconeguda: new Array(quarters.length).fill(0),
  };
  for (const [key, entry] of Object.entries(speciesData.species)) {
    const origin = safeOrigin(originData.species[key]?.origen);
    const values = entry.values.total || [];
    for (let i = 0; i < quarters.length; i++) {
      const value = values[i];
      if (typeof value === 'number' && Number.isFinite(value)) series[origin][i] += value;
    }
  }

  if (legend) {
    legend.innerHTML = ORDER.map(
      (origin) =>
        `<li class="origin-legend__item"><span class="origin-legend__swatch" style="background:${COLORS[origin]}"></span>${esc(labels[origin] || BADGES[origin])}</li>`,
    ).join('');
  }

  renderChart(series, quarters, chartContainer);
  renderChartTable(series, quarters, chartTable);

  // Taula filtrable d'espècies
  const lastIndex = quarters.length - 1;
  const rows = Object.entries(speciesData.species)
    .map(([key, entry]) => {
      const info = originData.species[key];
      const lastValue = entry.values.total?.[lastIndex];
      return {
        key,
        name: speciesName(entry, key),
        scientific: (entry.scientific || key).trim(),
        origin: safeOrigin(info?.origen),
        invasive: info?.invasora ?? null,
        note: info?.nota || '',
        count: typeof lastValue === 'number' && Number.isFinite(lastValue) ? lastValue : 0,
      };
    })
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ca'));

  let filtered = rows;
  let shown = 0;

  const renderRows = (reset: boolean) => {
    if (reset) {
      tableContainer.innerHTML = '';
      shown = 0;
      const list = document.createElement('ul');
      list.className = 'origin-list';
      list.setAttribute('aria-label', 'Espècies amb exemplars al darrer trimestre');
      tableContainer.appendChild(list);
    }
    const list = tableContainer.querySelector('.origin-list');
    if (!list) return;
    const slice = filtered.slice(shown, shown + PAGE_SIZE);
    for (const row of slice) {
      const item = document.createElement('li');
      item.className = 'origin-item';
      const invasiveLabel = row.invasive === true ? 'Sí' : row.invasive === false ? 'No' : '—';
      item.innerHTML =
        `<div class="origin-item__head"><a href="${withBase(`especies/?especie=${encodeURIComponent(row.key)}`)}"><strong>${esc(row.name)}</strong></a>` +
        (normalize(row.scientific) !== normalize(row.name) ? `<span class="origin-item__sci">${esc(row.scientific)}</span>` : '') +
        `</div>` +
        `<dl class="origin-item__meta">` +
        `<div><dt>Origen</dt><dd><span class="origin-badge origin-badge--${row.origin}">${esc(labels[row.origin] || BADGES[row.origin])}</span></dd></div>` +
        `<div><dt>Invasora</dt><dd>${esc(invasiveLabel)}</dd></div>` +
        `<div><dt>Exemplars</dt><dd>${esc(fmt(row.count))}</dd></div>` +
        `</dl>` +
        (row.note ? `<p class="origin-item__note">${esc(row.note)}</p>` : '');
      list.appendChild(item);
    }
    shown += slice.length;
    if (moreButton) {
      moreButton.hidden = shown >= filtered.length;
      moreButton.textContent = `Mostra’n més (${filtered.length - shown})`;
    }
    if (tableStatus) {
      tableStatus.textContent = filtered.length
        ? `Es mostren ${shown} de ${filtered.length} espècies amb exemplars a ${quarterLabel(meta.quarter)}.`
        : `Cap espècie coincideix amb els filtres entre les ${rows.length} espècies presents a ${quarterLabel(meta.quarter)}.`;
    }
  };

  const applyFilters = () => {
    const query = normalize(searchInput?.value || '');
    const origin = originFilter?.value || '';
    const onlyInvasive = invasiveFilter?.checked || false;
    const tokens = query.split(/\s+/).filter(Boolean);
    filtered = rows.filter((row) => {
      if (origin && row.origin !== origin) return false;
      if (onlyInvasive && row.invasive !== true) return false;
      if (!tokens.length) return true;
      const haystack = normalize(`${row.name} ${row.scientific} ${row.note}`);
      return tokens.every((token) => haystack.includes(token));
    });
    renderRows(true);
  };

  let filterTimer: number | undefined;
  const scheduleFilters = () => {
    window.clearTimeout(filterTimer);
    filterTimer = window.setTimeout(applyFilters, 150);
  };
  searchInput?.addEventListener('input', scheduleFilters);
  originFilter?.addEventListener('change', applyFilters);
  invasiveFilter?.addEventListener('change', applyFilters);
  moreButton?.addEventListener('click', () => renderRows(false));
  renderRows(true);
}

function renderChart(
  series: Record<OriginKey, number[]>,
  quarters: string[],
  container: HTMLElement,
) {
  const width = 800;
  const height = 340;
  const margin = { top: 16, right: 16, bottom: 42, left: 58 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const totals = quarters.map((_, i) => ORDER.reduce((sum, origin) => sum + series[origin][i], 0));
  const max = Math.max(1, ...totals) * 1.05;
  const x = (i: number) => margin.left + (quarters.length <= 1 ? plotW / 2 : (i / (quarters.length - 1)) * plotW);
  const y = (value: number) => margin.top + plotH - (value / max) * plotH;

  let cumulative = new Array(quarters.length).fill(0);
  const areas: string[] = [];
  for (const origin of ORDER) {
    const bottom = cumulative.slice();
    cumulative = cumulative.map((value, i) => value + series[origin][i]);
    const topPoints = cumulative.map((value, i) => `${x(i).toFixed(1)},${y(value).toFixed(1)}`);
    const bottomPoints = bottom.map((value, i) => `${x(i).toFixed(1)},${y(value).toFixed(1)}`).reverse();
    areas.push(
      `<path d="M${topPoints.join('L')}L${bottomPoints.join('L')}Z" fill="${COLORS[origin]}" fill-opacity="0.85" />`,
    );
  }

  const ticks = 5;
  const yTicks = Array.from({ length: ticks + 1 }, (_, i) => (max / ticks) * i);
  const yGrid = yTicks
    .map(
      (tick) =>
        `<line x1="${margin.left}" x2="${width - margin.right}" y1="${y(tick).toFixed(1)}" y2="${y(tick).toFixed(1)}" stroke="#d9d9d9" />` +
        `<text x="${margin.left - 8}" y="${(y(tick) + 4).toFixed(1)}" text-anchor="end" class="timeline__axis-label">${fmt(tick)}</text>`,
    )
    .join('');

  const xStep = Math.max(1, Math.ceil(quarters.length / 7));
  const xLabels = quarters
    .map((q, i) =>
      i % xStep === 0 || i === quarters.length - 1
        ? `<text x="${x(i).toFixed(1)}" y="${height - margin.bottom + 20}" text-anchor="middle" class="timeline__axis-label">${esc(quarterLabel(q))}</text>`
        : '',
    )
    .join('');

  const cutIndex = quarters.indexOf('2021_1T');
  const cutLine =
    cutIndex >= 0
      ? `<line x1="${x(cutIndex).toFixed(1)}" x2="${x(cutIndex).toFixed(1)}" y1="${margin.top}" y2="${margin.top + plotH}" stroke="#6b7280" stroke-dasharray="4 4" />` +
        `<text x="${(x(cutIndex) + 6).toFixed(1)}" y="${margin.top + 12}" class="timeline__axis-label">Tall 23/03/2021</text>`
      : '';

  container.innerHTML =
    `<div class="origin-chart__wrap"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Evolució dels exemplars per origen">` +
    yGrid +
    areas.join('') +
    cutLine +
    xLabels +
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${margin.top + plotH}" y2="${margin.top + plotH}" stroke="#6b7280" />` +
    `<rect class="origin-chart__overlay" x="${margin.left}" y="${margin.top}" width="${plotW}" height="${plotH}" fill="transparent" />` +
    `</svg><div class="origin-chart__tooltip" hidden></div></div>`;

  const svg = container.querySelector('svg');
  const tooltip = container.querySelector<HTMLElement>('.origin-chart__tooltip');
  if (!svg || !tooltip || quarters.length === 0) return;
  let lastIndex = -1;
  let tooltipWidth = 160;
  svg.addEventListener('pointermove', (event) => {
    const rect = svg.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = Math.min(1, Math.max(0, (px - margin.left) / plotW));
    const index = Math.round(ratio * (quarters.length - 1));
    if (index !== lastIndex) {
      lastIndex = index;
      tooltip.hidden = false;
      tooltip.innerHTML =
        `<strong>${esc(quarterLabel(quarters[index]))}</strong>` +
        ORDER.map(
          (origin) =>
            `<span><i style="background:${COLORS[origin]}"></i>${esc(BADGES[origin])}: <strong>${esc(fmt(series[origin][index]))}</strong></span>`,
        ).join('');
      tooltipWidth = tooltip.offsetWidth || 160;
    } else {
      tooltip.hidden = false;
    }
    const center = (x(index) / width) * rect.width;
    const left = Math.min(Math.max(0, rect.width - tooltipWidth), Math.max(0, center - tooltipWidth / 2));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = '12px';
  });
  svg.addEventListener('pointerleave', () => {
    tooltip.hidden = true;
  });
}

function renderChartTable(
  series: Record<OriginKey, number[]>,
  quarters: string[],
  container: HTMLElement | null,
) {
  if (!container) return;
  const rows = quarters
    .map((q, i) => {
      const total = ORDER.reduce((sum, origin) => sum + series[origin][i], 0);
      return `<tr><th scope="row">${esc(quarterLabel(q))}</th>${ORDER.map((origin) => `<td>${esc(fmt(series[origin][i]))}</td>`).join('')}<td>${esc(fmt(total))}</td></tr>`;
    })
    .join('');
  container.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Exemplars per origen i trimestre</caption><thead><tr><th scope="col">Trimestre</th>${ORDER.map((origin) => `<th scope="col">${esc(BADGES[origin])}</th>`).join('')}<th scope="col">Total</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void init());
} else {
  void init();
}
