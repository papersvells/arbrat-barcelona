import { loadSpeciesData } from './data-store';
import { whenNearViewport } from './lazy';
import {
  getTerritoryData,
  getTerritorySelection,
  loadTerritoryData,
} from './territory-store';

type Value = number | null;
type ScopeKey = 'viari' | 'zona' | 'parcs' | 'total';

interface SpeciesEntry {
  scientific: string;
  catalan: string;
  values: Record<ScopeKey, Value[]>;
}

interface SpeciesData {
  quarters: string[];
  species: Record<string, SpeciesEntry>;
}

interface TrendSerie {
  name: string;
  start: number;
  end: number;
  delta: number;
  values: number[];
  style: { color: string; dash: string };
}

const WINDOW_QUARTERS = 12;
const TOP_COUNT = 3;
const MAX_QUARTER_CHANGE = 0.25;
const SERIES_STYLES = [
  { color: '#1a1a1a', dash: '' },
  { color: '#555555', dash: '7 3' },
  { color: '#8a8a8a', dash: '2 3' },
];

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

function formatSigned(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded).toLocaleString('ca-ES')}`;
}

function formatPercent(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const abs = Math.abs(value).toLocaleString('ca-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${sign}${abs} %`;
}

function formatAxis(value: number): string {
  if (Math.abs(value) >= 1000) {
    return `${(value / 1000).toLocaleString('ca-ES', { maximumFractionDigits: 1 })}k`;
  }
  return Math.round(value).toLocaleString('ca-ES');
}

function quarterLabel(quarter: string): string {
  return quarter.replace('_', ' ');
}

function speciesName(key: string, entry: SpeciesEntry): string {
  const common = (entry.catalan || '').trim();
  return common && common !== '-' ? common : entry.scientific || key;
}

async function initTrends() {
  const root = document.getElementById('trends');
  const headline = document.getElementById('trend-headline');
  const legendContainer = document.getElementById('trend-legend');
  const chartContainer = document.getElementById('trend-chart');
  const status = document.getElementById('trend-status');
  const tableContainer = document.getElementById('trend-table');
  const methodNote = document.getElementById('trend-method');
  if (!root || !headline || !legendContainer || !chartContainer || !status || !tableContainer) {
    return;
  }
  const baseMethodNote = methodNote?.textContent?.trim() ?? '';

  const setStatus = (message: string) => {
    status.textContent = message;
    status.hidden = !message;
  };

  let quarters: string[] = [];
  let series: TrendSerie[] = [];

  const renderTable = () => {
    const headers = series
      .map((serie) => `<th scope="col">${escapeHtml(serie.name)}</th>`)
      .join('');
    const rows = quarters
      .map((quarter, index) => {
        const cells = series
          .map((serie) => `<td>${escapeHtml(formatNumber(serie.values[index]))}</td>`)
          .join('');
        return `<tr><th scope="row">${escapeHtml(quarterLabel(quarter))}</th>${cells}</tr>`;
      })
      .join('');
    const startLabel = quarterLabel(quarters[0] ?? '');
    const endLabel = quarterLabel(quarters[quarters.length - 1] ?? '');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Exemplars per trimestre de les tres espècies que més han crescut, del ${escapeHtml(startLabel)} al ${escapeHtml(endLabel)}</caption><thead><tr><th scope="col">Trimestre</th>${headers}</tr></thead><tbody>${rows}</tbody></table></div>`;
  };

  const renderLegend = () => {
    legendContainer.replaceChildren();
    for (const serie of series) {
      const li = document.createElement('li');
      li.className = 'trend-legend__item';
      const pct = serie.start > 0 ? (serie.delta / serie.start) * 100 : 0;
      li.innerHTML = `<svg class="trend-legend__swatch" viewBox="0 0 32 12" aria-hidden="true"><line x1="0" y1="6" x2="32" y2="6" stroke="${serie.style.color}" stroke-width="2"${serie.style.dash ? ` stroke-dasharray="${serie.style.dash}"` : ''} /></svg><span class="trend-legend__name">${escapeHtml(serie.name)}</span><span class="trend-legend__detail">${escapeHtml(formatNumber(serie.start))} → ${escapeHtml(formatNumber(serie.end))} exemplars (${escapeHtml(formatSigned(serie.delta))}, ${escapeHtml(formatPercent(pct))})</span>`;
      legendContainer.appendChild(li);
    }
  };

  const renderChart = () => {
    if (!series.length || !quarters.length) {
      chartContainer.innerHTML =
        '<p class="timeline__empty">No hi ha prou dades per calcular les espècies en tendència.</p>';
      renderTable();
      return;
    }

    const count = quarters.length;
    const width = Math.max(320, Math.min(chartContainer.clientWidth || 900, 960));
    const height = width < 560 ? 320 : 380;
    const margin = { top: 26, right: width < 560 ? 48 : 64, bottom: 38, left: width < 560 ? 42 : 56 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const xFor = (index: number) =>
      count <= 1 ? margin.left + plotWidth / 2 : margin.left + (index / (count - 1)) * plotWidth;

    const allValues = series.flatMap((serie) => serie.values);
    const maxValue = Math.max(...allValues);
    const yMin = 0;
    const yMax = maxValue * 1.08 || 1;
    const yFor = (value: number) =>
      margin.top + plotHeight - ((value - yMin) / (yMax - yMin)) * plotHeight;

    const parts: string[] = [];
    const tickCount = 4;
    for (let tick = 0; tick <= tickCount; tick++) {
      const value = yMin + ((yMax - yMin) * tick) / tickCount;
      const y = yFor(value);
      parts.push(
        `<line x1="${margin.left}" y1="${y.toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#d6d6d6" stroke-width="1" />`,
      );
      parts.push(
        `<text x="${(margin.left - 8).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#555555">${escapeHtml(formatAxis(value))}</text>`,
      );
    }

    parts.push(
      `<line x1="${margin.left}" y1="${(margin.top + plotHeight).toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${(margin.top + plotHeight).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" />`,
    );

    const seenYears = new Set<string>();
    quarters.forEach((quarter, index) => {
      const year = quarter.slice(0, 4);
      if (!quarter.endsWith('_1T') || seenYears.has(year)) return;
      seenYears.add(year);
      const x = xFor(index);
      parts.push(
        `<line x1="${x.toFixed(1)}" y1="${(margin.top + plotHeight).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(margin.top + plotHeight + 4).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" />`,
      );
      parts.push(
        `<text x="${x.toFixed(1)}" y="${(height - 14).toFixed(1)}" text-anchor="middle" font-size="11" fill="#555555">${escapeHtml(year)}</text>`,
      );
    });

    for (const serie of series) {
      const path = serie.values
        .map(
          (value, index) =>
            `${index === 0 ? 'M' : 'L'}${xFor(index).toFixed(1)} ${yFor(value).toFixed(1)}`,
        )
        .join(' ');
      parts.push(
        `<path d="${path}" fill="none" stroke="${serie.style.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${serie.style.dash ? ` stroke-dasharray="${serie.style.dash}"` : ''} />`,
      );
      const lastValue = serie.values[serie.values.length - 1];
      const lastX = xFor(count - 1);
      const lastY = yFor(lastValue);
      parts.push(
        `<circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="3.5" fill="${serie.style.color}" stroke="#ffffff" stroke-width="1.5" />`,
      );
      parts.push(
        `<text x="${(lastX + 8).toFixed(1)}" y="${(lastY + 4).toFixed(1)}" font-size="11" font-weight="600" fill="#333333">${escapeHtml(formatNumber(lastValue))}</text>`,
      );
    }

    const ariaLabel = `Evolució dels exemplars de ${series.map((serie) => serie.name).join(', ')} del ${quarterLabel(quarters[0])} al ${quarterLabel(quarters[count - 1])}, tots els àmbits`;
    chartContainer.innerHTML = `<svg role="img" aria-label="${escapeHtml(ariaLabel)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${parts.join('')}</svg><div class="timeline__tooltip" id="trend-tooltip" hidden></div>`;

    const svg = chartContainer.querySelector('svg');
    const tooltip = chartContainer.querySelector<HTMLElement>('#trend-tooltip');
    if (svg && tooltip) {
      const showTooltip = (clientX: number, clientY: number, index: number) => {
        const rows = series
          .map(
            (serie) =>
              `<div class="timeline__tooltip-row"><span>${escapeHtml(serie.name)}</span><strong>${escapeHtml(formatNumber(serie.values[index]))}</strong></div>`,
          )
          .join('');
        tooltip.innerHTML = `<div class="timeline__tooltip-title">${escapeHtml(quarterLabel(quarters[index]))}</div>${rows}`;
        tooltip.hidden = false;
        const containerRect = chartContainer.getBoundingClientRect();
        const tooltipWidth = tooltip.offsetWidth;
        const tooltipHeight = tooltip.offsetHeight;
        let left = clientX - containerRect.left + 12;
        let top = clientY - containerRect.top + 12;
        if (left + tooltipWidth > containerRect.width - 4) {
          left = clientX - containerRect.left - tooltipWidth - 12;
        }
        if (top + tooltipHeight > containerRect.height - 4) {
          top = clientY - containerRect.top - tooltipHeight - 12;
        }
        tooltip.style.left = `${Math.max(4, left)}px`;
        tooltip.style.top = `${Math.max(4, top)}px`;
      };

      svg.addEventListener('pointermove', (event) => {
        const rect = svg.getBoundingClientRect();
        if (!rect.width) return;
        const svgX = ((event.clientX - rect.left) / rect.width) * width;
        const ratio = (svgX - margin.left) / plotWidth;
        const index = Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1))));
        showTooltip(event.clientX, event.clientY, index);
      });
      svg.addEventListener('pointerleave', () => {
        tooltip.hidden = true;
      });
    }
  };

  const render = () => {
    if (!series.length) {
      headline.textContent = 'No hi ha prou dades per calcular les espècies en tendència.';
      legendContainer.replaceChildren();
      chartContainer.innerHTML = '';
      renderTable();
      return;
    }
    const list = series
      .map((serie) => `${serie.name} (${formatSigned(serie.delta)})`)
      .reduce((acc, item, index, items) => {
        if (index === 0) return item;
        return `${acc}${index === items.length - 1 ? ' i ' : ', '}${item}`;
      }, '');
    headline.textContent = `En els darrers tres anys (${quarterLabel(quarters[0])}–${quarterLabel(quarters[quarters.length - 1])}), les tres espècies que més han crescut són ${list}.`;
    renderLegend();
    renderChart();
  };

  let speciesData: SpeciesData | null = null;

  const updateMethodNote = () => {
    if (!methodNote) return;
    const selection = getTerritorySelection();
    const territory = getTerritoryData();
    const label = selection && territory ? territory.getSelectionLabel(selection) : '';
    methodNote.textContent = label
      ? `${baseMethodNote} Amb el filtre territorial actiu (${label}), el càlcul es fa només amb els exemplars d’aquell territori i els àmbits disponibles.`
      : baseMethodNote;
  };

  const updateSeries = () => {
    if (!speciesData) return;
    const allQuarters = speciesData.quarters;
    const lastIndex = allQuarters.length - 1;
    const firstIndex = lastIndex - WINDOW_QUARTERS;
    if (firstIndex < 0) throw new Error('Sèrie massa curta');

    const selection = getTerritorySelection();
    const territory = getTerritoryData();
    let keys: string[];
    let valuesFor: (key: string) => Value[];
    if (selection && territory) {
      const map = territory.getAllSeries(selection, 'total');
      keys = [...map.keys()];
      valuesFor = (key) => map.get(key) ?? [];
    } else {
      keys = Object.keys(speciesData.species);
      valuesFor = (key) => speciesData!.species[key]?.values.total ?? [];
    }

    const candidates: Array<Omit<TrendSerie, 'style'>> = [];
    for (const key of keys) {
      const raw = valuesFor(key);
      const values: number[] = [];
      let valid = true;
      for (let index = firstIndex; index <= lastIndex; index++) {
        const value = raw[index];
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          valid = false;
          break;
        }
        values.push(value);
      }
      if (!valid || values[0] <= 0) continue;
      let smooth = true;
      for (let index = 1; index < values.length; index++) {
        const previous = values[index - 1];
        if (Math.abs((values[index] - previous) / previous) > MAX_QUARTER_CHANGE) {
          smooth = false;
          break;
        }
      }
      if (!smooth) continue;
      const start = values[0];
      const end = values[values.length - 1];
      const entry = speciesData.species[key] ?? {
        scientific: key,
        catalan: '',
        castella: '',
        values: { viari: [], zona: [], parcs: [], total: [] },
      };
      candidates.push({
        name: speciesName(key, entry),
        start,
        end,
        delta: end - start,
        values,
      });
    }

    candidates.sort((a, b) => b.delta - a.delta);
    series = candidates.slice(0, TOP_COUNT).map((serie, index) => ({
      ...serie,
      style: SERIES_STYLES[index % SERIES_STYLES.length],
    }));
    quarters = allQuarters.slice(firstIndex);
  };

  let resizeTimer: number | undefined;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(renderChart, 150);
  });

  document.addEventListener('territorychange', async () => {
    const selection = getTerritorySelection();
    if (selection) {
      setStatus('Carregant dades territorials…');
      try {
        await loadTerritoryData();
      } catch (error) {
        console.error(error);
        setStatus('No s’han pogut carregar les dades territorials. Torna-ho a provar més tard.');
        return;
      }
    }
    if (!speciesData) return;
    setStatus('');
    try {
      updateSeries();
      updateMethodNote();
      render();
    } catch (error) {
      console.error(error);
      setStatus('No s’han pogut calcular les espècies en tendència. Torna-ho a provar més tard.');
      headline.textContent = '';
      legendContainer.replaceChildren();
      chartContainer.innerHTML = '';
      tableContainer.replaceChildren();
    }
  });

  try {
    speciesData = await loadSpeciesData<SpeciesData>();
    if (getTerritorySelection()) await loadTerritoryData();
    updateSeries();
    updateMethodNote();
    setStatus('');
    render();
  } catch (error) {
    console.error(error);
    headline.textContent = 'No s’han pogut calcular les espècies en tendència.';
    setStatus('No s’han pogut carregar les dades. Torna-ho a provar més tard.');
    chartContainer.innerHTML = '';
    tableContainer.replaceChildren();
  }
}

const start = () =>
  whenNearViewport(document.getElementById('trends'), () => void initTrends());
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
