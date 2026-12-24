import { loadScopeData, loadSpeciesData } from './data-store';
import { whenNearViewport } from './lazy';
import {
  getTerritoryData,
  getTerritorySelection,
  loadTerritoryData,
} from './territory-store';

type ScopeKey = 'viari' | 'zona' | 'parcs' | 'total';
type Metric = 'absolute' | 'share' | 'index';
type Value = number | null;

interface SpeciesEntry {
  scientific: string;
  catalan: string;
  values: Record<ScopeKey, Value[]>;
}

interface SpeciesData {
  quarters: string[];
  species: Record<string, SpeciesEntry>;
}

interface ScopeData {
  quarters: string[];
  scopes: Record<'viari' | 'zona' | 'parcs', { label: string; values: Value[] }>;
}

const DEFAULT_SPECIES = [
  'platanus x acerifolia',
  'celtis australis',
  'styphnolobium japonicum',
  'tipuana tipu',
  'melia azedarach',
];
const MAX_SPECIES = 6;
const SCOPES: Array<Exclude<ScopeKey, 'total'>> = ['viari', 'zona', 'parcs'];
const SCOPE_LABELS: Record<ScopeKey, string> = {
  viari: 'Viari',
  zona: 'Zona',
  parcs: 'Parcs',
  total: 'Tota la ciutat',
};
const SERIES_STYLES = [
  { color: '#1a1a1a', dash: '' },
  { color: '#555555', dash: '7 3' },
  { color: '#777777', dash: '2 3' },
  { color: '#8a8a8a', dash: '9 3 2 3' },
  { color: '#333333', dash: '11 4' },
  { color: '#666666', dash: '1 4' },
];

const METRIC_LABELS: Record<Metric, string> = {
  absolute: 'exemplars',
  share: '% del total',
  index: 'índex (base 100)',
};

function escapeHtml(value: unknown): string {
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

function formatNumber(value: number, metric: Metric): string {
  if (metric === 'share') {
    return `${value.toLocaleString('ca-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
  }
  if (metric === 'index') {
    return value.toLocaleString('ca-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  return Math.round(value).toLocaleString('ca-ES');
}

function formatAxis(value: number, metric: Metric): string {
  if (metric === 'share') return `${Math.round(value)}%`;
  if (metric === 'index') return Math.round(value).toLocaleString('ca-ES');
  if (Math.abs(value) >= 1000) return `${(value / 1000).toLocaleString('ca-ES', { maximumFractionDigits: 1 })}k`;
  return Math.round(value).toLocaleString('ca-ES');
}

function quarterLabel(quarter: string): string {
  return quarter.replace('_', ' ');
}

async function initTimeline() {
  const root = document.getElementById('timeline');
  const chartContainer = document.getElementById('timeline-chart');
  const metricSelect = document.getElementById('timeline-metric') as HTMLSelectElement | null;
  const scopeSelect = document.getElementById('timeline-scope') as HTMLSelectElement | null;
  const input = document.getElementById('timeline-species-input') as HTMLInputElement | null;
  const results = document.getElementById('timeline-species-results');
  const speciesNote = document.getElementById('timeline-species-note');
  const selectedList = document.getElementById('timeline-selected');
  const coverage = document.getElementById('timeline-coverage');
  const status = document.getElementById('timeline-status');
  const tableContainer = document.getElementById('timeline-table');
  if (
    !root ||
    !chartContainer ||
    !metricSelect ||
    !scopeSelect ||
    !input ||
    !results ||
    !selectedList ||
    !status ||
    !tableContainer
  ) {
    return;
  }

  let speciesData: SpeciesData | null = null;
  let scopeData: ScopeData | null = null;
  let selected: string[] = [];
  let searchResults: string[] = [];
  let searchIndex: Array<{ key: string; name: string; fields: string[] }> = [];

  const setStatus = (message: string) => {
    status.textContent = message;
    status.hidden = !message;
  };

  const setSpeciesNote = (message: string) => {
    if (speciesNote) speciesNote.textContent = message;
  };

  const scopeTotals = (scope: ScopeKey): Value[] => {
    const territory = getTerritoryData();
    const selection = getTerritorySelection();
    if (selection && territory) return territory.getTotals(scope, selection);
    if (!scopeData) return [];
    const data = scopeData;
    if (scope !== 'total') return data.scopes[scope].values;
    return data.quarters.map((_, index) => {
      let sum = 0;
      let hasValue = false;
      for (const item of SCOPES) {
        const value = data.scopes[item].values[index];
        if (typeof value === 'number') {
          sum += value;
          hasValue = true;
        }
      }
      return hasValue ? sum : null;
    });
  };

  const metricValues = (
    key: string,
    scope: ScopeKey,
    metric: Metric,
    totals: Value[] | null = null,
  ): Value[] => {
    if (!speciesData) return [];
    const entry = speciesData.species[key];
    if (!entry) return [];
    const territory = getTerritoryData();
    const selection = getTerritorySelection();
    const raw =
      selection && territory
        ? territory.getSeries(key, scope, selection)
        : (entry.values[scope] ?? []);
    if (metric === 'absolute') return raw;
    if (metric === 'share') {
      const resolvedTotals = totals ?? scopeTotals(scope);
      return raw.map((value, index) =>
        typeof value === 'number' &&
        typeof resolvedTotals[index] === 'number' &&
        resolvedTotals[index]! > 0
          ? (value / resolvedTotals[index]!) * 100
          : null,
      );
    }
    const base = raw.find((value): value is number => typeof value === 'number' && value > 0);
    if (!base) return raw.map(() => null);
    return raw.map((value) => (typeof value === 'number' ? (value / base) * 100 : null));
  };

  const speciesName = (key: string): string => {
    const entry = speciesData?.species[key];
    if (!entry) return key;
    return entry.catalan || entry.scientific || key;
  };

  const speciesTooltipName = (key: string): string => {
    const entry = speciesData?.species[key];
    if (!entry) return key;
    const common = entry.catalan;
    return common && entry.scientific ? `${common} (${entry.scientific})` : entry.scientific || common || key;
  };

  const styleFor = (key: string) => {
    const index = selected.indexOf(key);
    return SERIES_STYLES[index >= 0 ? index % SERIES_STYLES.length : 0];
  };

  const updateCoverage = () => {
    if (!coverage) return;
    let message = '';
    if (scopeSelect.value === 'total') {
      message =
        'Fins al 2020_4T no hi ha dades de parcs, així que el total anterior al 2021_1T només inclou viari i zona.';
    } else if (scopeSelect.value === 'parcs') {
      message = 'L’inventari de parcs comença el 2021_1T.';
    } else if (scopeSelect.value === 'zona') {
      message = 'L’inventari de zona comença el 2018_2T.';
    }
    const territory = getTerritoryData();
    const selection = getTerritorySelection();
    if (selection && territory) {
      const label = territory.getSelectionLabel(selection);
      if (label) {
        const territoryMessage = `Filtrat per ${label}. El territori anterior al 2021 prové d’herència de codi o spatial join.`;
        message = message ? `${message} ${territoryMessage}` : territoryMessage;
      }
    }
    coverage.textContent = message;
    coverage.hidden = !message;
  };

  const renderSelected = () => {
    selectedList.replaceChildren();
    for (const key of selected) {
      const style = styleFor(key);
      const li = document.createElement('li');
      li.className = 'timeline-chip';
      const swatch = document.createElement('svg');
      swatch.setAttribute('width', '28');
      swatch.setAttribute('height', '10');
      swatch.setAttribute('aria-hidden', 'true');
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', '0');
      line.setAttribute('y1', '5');
      line.setAttribute('x2', '28');
      line.setAttribute('y2', '5');
      line.setAttribute('stroke', style.color);
      line.setAttribute('stroke-width', '2');
      if (style.dash) line.setAttribute('stroke-dasharray', style.dash);
      swatch.appendChild(line);

      const label = document.createElement('span');
      label.textContent = speciesName(key);
      label.title = speciesTooltipName(key);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'timeline-chip__remove';
      remove.setAttribute('aria-label', `Treure ${speciesName(key)}`);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        selected = selected.filter((item) => item !== key);
        renderSelected();
        renderChart();
      });

      li.append(swatch, label, remove);
      selectedList.appendChild(li);
    }
  };

  const renderSearchResults = (matches: string[]) => {
    results.replaceChildren();
    searchResults = matches;
    if (!matches.length) {
      results.hidden = true;
      return;
    }
    for (const key of matches) {
      const li = document.createElement('li');
      li.setAttribute('role', 'presentation');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'timeline__result';
      button.setAttribute('role', 'option');
      button.textContent = speciesTooltipName(key);
      button.addEventListener('click', () => addSpecies(key));
      li.appendChild(button);
      results.appendChild(li);
    }
    results.hidden = false;
  };

  const addSpecies = (key: string) => {
    if (!speciesData?.species[key]) return;
    if (selected.includes(key)) {
      setSpeciesNote('Aquesta espècie ja és a la selecció.');
      return;
    }
    if (selected.length >= MAX_SPECIES) {
      setSpeciesNote(`Pots seleccionar com a màxim ${MAX_SPECIES} espècies.`);
      return;
    }
    selected.push(key);
    input.value = '';
    renderSearchResults([]);
    setSpeciesNote('Fins a 6 espècies simultànies.');
    renderSelected();
    renderChart();
  };

  const prepareSearchIndex = () => {
    if (!speciesData) return;
    searchIndex = Object.keys(speciesData.species)
      .map((key) => {
        const entry = speciesData!.species[key];
        return {
          key,
          name: speciesName(key),
          fields: [normalize(entry.catalan), normalize(entry.scientific), normalize(key)],
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'ca'));
  };

  const updateSearch = () => {
    if (!speciesData) return;
    const query = normalize(input.value);
    if (query.length < 2) {
      renderSearchResults([]);
      return;
    }
    const matches = searchIndex
      .filter((item) => !selected.includes(item.key) && item.fields.some((field) => field.includes(query)))
      .map((item) => item.key)
      .slice(0, 12);
    renderSearchResults(matches);
  };

  const renderTable = (
    quarters: string[],
    seriesToShow: Array<{ key: string; values: Value[] }>,
    metric: Metric,
  ) => {
    if (!seriesToShow.length) {
      tableContainer.innerHTML = '<p class="control-note">No hi ha cap espècie seleccionada.</p>';
      return;
    }
    const headers = seriesToShow
      .map(({ key }) => `<th scope="col">${escapeHtml(speciesName(key))}</th>`)
      .join('');
    const rows = quarters
      .map((quarter, index) => {
        const cells = seriesToShow
          .map(({ values }) => {
            const value = values[index];
            return `<td>${typeof value === 'number' ? escapeHtml(formatNumber(value, metric)) : '—'}</td>`;
          })
          .join('');
        return `<tr><th scope="row">${escapeHtml(quarterLabel(quarter))}</th>${cells}</tr>`;
      })
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Evolució per trimestre i espècie (${escapeHtml(METRIC_LABELS[metric])})</caption><thead><tr><th scope="col">Trimestre</th>${headers}</tr></thead><tbody>${rows}</tbody></table></div>`;
  };

  const renderChart = (updateTable = true) => {
    if (!speciesData || !scopeData) return;
    const metric = metricSelect.value as Metric;
    const scope = scopeSelect.value as ScopeKey;
    updateCoverage();

    if (!selected.length) {
      chartContainer.innerHTML =
        '<p class="timeline__empty">Selecciona alguna espècie per veure’n l’evolució.</p>';
      if (updateTable) renderTable([], [], metric);
      return;
    }

    const quarters = speciesData.quarters;
    const totals = scopeTotals(scope);
    const series = selected.map((key) => ({
      key,
      style: styleFor(key),
      values: metricValues(key, scope, metric, totals),
    }));
    const allValues = series.flatMap((serie) =>
      serie.values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value)),
    );
    if (!allValues.length) {
      const suffix = getTerritorySelection() ? ' i territori' : '';
      chartContainer.innerHTML = `<p class="timeline__empty">No hi ha dades per a aquesta selecció, àmbit${suffix}.</p>`;
      if (updateTable) renderTable(quarters, series, metric);
      return;
    }

    const width = Math.max(320, Math.min(chartContainer.clientWidth || 900, 960));
    const height = width < 560 ? 360 : 430;
    const margin = { top: 30, right: 18, bottom: 40, left: width < 560 ? 46 : 64 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const count = quarters.length;
    const xFor = (index: number) =>
      count <= 1 ? margin.left + plotWidth / 2 : margin.left + (index / (count - 1)) * plotWidth;

    const minValue = Math.min(...allValues);
    const maxValue = Math.max(...allValues);
    let yMin = 0;
    let yMax = maxValue * 1.08;
    if (metric === 'index') {
      yMin = Math.min(minValue, 100) * 0.95;
      yMax = Math.max(maxValue, 100) * 1.05;
    }
    if (yMax <= yMin) yMax = yMin + 1;
    const yFor = (value: number) =>
      margin.top + plotHeight - ((value - yMin) / (yMax - yMin)) * plotHeight;

    const parts: string[] = [];
    // Horizontal grid and y axis labels.
    const tickCount = 4;
    for (let tick = 0; tick <= tickCount; tick++) {
      const value = yMin + ((yMax - yMin) * tick) / tickCount;
      const y = yFor(value);
      parts.push(
        `<line x1="${margin.left}" y1="${y.toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#d6d6d6" stroke-width="1" />`,
      );
      parts.push(
        `<text x="${margin.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#555555">${escapeHtml(formatAxis(value, metric))}</text>`,
      );
    }

    // X axis labels at the first quarter of each year.
    parts.push(
      `<line x1="${margin.left}" y1="${(margin.top + plotHeight).toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${(margin.top + plotHeight).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" />`,
    );
    quarters.forEach((quarter, index) => {
      if (!quarter.endsWith('_1T')) return;
      const x = xFor(index);
      const year = quarter.slice(0, 4);
      parts.push(
        `<line x1="${x.toFixed(1)}" y1="${(margin.top + plotHeight).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(margin.top + plotHeight + 4).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" />`,
      );
      parts.push(
        `<text x="${x.toFixed(1)}" y="${(height - 14).toFixed(1)}" text-anchor="middle" font-size="11" fill="#555555">${escapeHtml(year)}</text>`,
      );
    });

    // Methodological break marker.
    const breakIndex = quarters.indexOf('2021_1T');
    if (breakIndex >= 0) {
      const breakX = xFor(breakIndex);
      parts.push(
        `<line x1="${breakX.toFixed(1)}" y1="${margin.top}" x2="${breakX.toFixed(1)}" y2="${(margin.top + plotHeight).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" stroke-dasharray="4 4" />`,
      );
      parts.push(
        `<text x="${Math.min(breakX + 5, width - margin.right - 4).toFixed(1)}" y="${margin.top - 10}" text-anchor="start" font-size="11" fill="#555555">Tall 23/03/2021</text>`,
      );
    }

    // Series lines, breaking at missing values.
    for (const serie of series) {
      let path = '';
      let started = false;
      serie.values.forEach((value, index) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          started = false;
          return;
        }
        const command = started ? 'L' : 'M';
        path += `${command}${xFor(index).toFixed(1)} ${yFor(value).toFixed(1)} `;
        started = true;
      });
      if (path) {
        parts.push(
          `<path d="${path.trim()}" fill="none" stroke="${serie.style.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${serie.style.dash ? ` stroke-dasharray="${serie.style.dash}"` : ''} />`,
        );
      }
    }

    const ariaLabel = `Evolució de ${selected.map((key) => speciesName(key)).join(', ')} a ${SCOPE_LABELS[scope]} segons ${METRIC_LABELS[metric]}`;
    chartContainer.innerHTML = `<svg role="img" aria-label="${escapeHtml(ariaLabel)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${parts.join('')}</svg><div class="timeline__tooltip" id="timeline-tooltip" hidden></div>`;

    const svg = chartContainer.querySelector('svg');
    const tooltip = chartContainer.querySelector<HTMLElement>('#timeline-tooltip');
    if (svg && tooltip) {
      const showTooltip = (clientX: number, clientY: number, index: number) => {
        const rows = series
          .map((serie) => {
            const value = serie.values[index];
            if (typeof value !== 'number' || !Number.isFinite(value)) return '';
            return `<div class="timeline__tooltip-row"><span>${escapeHtml(speciesName(serie.key))}</span><strong>${escapeHtml(formatNumber(value, metric))}</strong></div>`;
          })
          .filter(Boolean)
          .join('');
        tooltip.innerHTML = `<div class="timeline__tooltip-title">${escapeHtml(quarterLabel(quarters[index]))}</div>${rows || '<div class="control-note">Sense dada</div>'}`;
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

    if (updateTable) renderTable(quarters, series, metric);
  };

  metricSelect.addEventListener('change', () => renderChart());
  scopeSelect.addEventListener('change', () => renderChart());
  input.addEventListener('input', updateSearch);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      renderSearchResults([]);
      return;
    }
    if (event.key === 'Enter' && searchResults.length) {
      event.preventDefault();
      addSpecies(searchResults[0]);
    }
  });
  document.addEventListener('click', (event) => {
    if (!root.contains(event.target as Node)) renderSearchResults([]);
  });
  let resizeTimer: number | undefined;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => renderChart(false), 150);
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
        chartContainer.innerHTML = '';
        tableContainer.innerHTML = '';
        return;
      }
    }
    if (!speciesData || !scopeData) return;
    setStatus('');
    updateCoverage();
    renderChart();
  });

  try {
    [speciesData, scopeData] = await Promise.all([
      loadSpeciesData<SpeciesData>(),
      loadScopeData<ScopeData>(),
    ]);
    if (getTerritorySelection()) await loadTerritoryData();
    prepareSearchIndex();
    selected = DEFAULT_SPECIES.filter((key) => key in speciesData!.species).slice(0, MAX_SPECIES);
    setStatus('');
    renderSelected();
    renderChart();
  } catch (error) {
    console.error(error);
    setStatus('No s’han pogut carregar les sèries de dades. Torna-ho a provar més tard.');
    chartContainer.innerHTML = '';
  }
}

const start = () =>
  whenNearViewport(document.getElementById('timeline'), () => void initTimeline());
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
