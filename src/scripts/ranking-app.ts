import { loadScopeData, loadSpeciesData } from './data-store';
import { whenNearViewport } from './lazy';
import {
  getTerritoryData,
  getTerritorySelection,
  loadTerritoryData,
} from './territory-store';

type Value = number | null;
type ScopeKey = 'viari' | 'zona' | 'parcs' | 'total';
type PeriodKey = 'quarter' | 'year' | 'threeyears' | 'since2018';
type Criterion = 'absolute' | 'relative';

interface SpeciesEntry {
  scientific: string;
  catalan: string;
  values: Partial<Record<ScopeKey, Value[]>>;
}

interface SpeciesData {
  quarters: string[];
  species: Record<string, SpeciesEntry>;
}

interface ScopeData {
  quarters: string[];
  scopes: Record<Exclude<ScopeKey, 'total'>, { label: string; values: Value[] }>;
}

interface Candidate {
  key: string;
  name: string;
  start: number;
  end: number;
  delta: number;
  pct: number | null;
  isNew: boolean;
}

const MIN_BASELINE = 20;
const TOP_COUNT = 10;
const SCOPE_LABELS: Record<ScopeKey, string> = {
  viari: 'Viari',
  zona: 'Zona',
  parcs: 'Parcs',
  total: 'Tota la ciutat',
};
const CRITERION_LABELS: Record<Criterion, string> = {
  absolute: 'variació absoluta',
  relative: 'variació percentual',
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
}

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('ca-ES');
}

function formatSigned(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded).toLocaleString('ca-ES')}`;
}

function formatSignedPercent(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const abs = Math.abs(value).toLocaleString('ca-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${sign}${abs} %`;
}

function quarterLabel(quarter: string): string {
  return quarter.replace('_', ' ');
}

function speciesName(key: string, entry: SpeciesEntry | undefined): string {
  if (!entry) return key;
  const catalan = text(entry.catalan);
  return (catalan && catalan !== '-' ? catalan : '') || text(entry.scientific) || key;
}

function truncate(value: string, maxLength: number): string {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

async function initRanking() {
  const root = document.getElementById('ranking');
  const periodSelect = document.getElementById('ranking-period') as HTMLSelectElement | null;
  const scopeSelect = document.getElementById('ranking-scope') as HTMLSelectElement | null;
  const criterionSelect = document.getElementById('ranking-criterion') as HTMLSelectElement | null;
  const subtitle = document.getElementById('ranking-subtitle');
  const headline = document.getElementById('ranking-headline');
  const coverage = document.getElementById('ranking-coverage');
  const winnersContainer = document.getElementById('ranking-winners');
  const losersContainer = document.getElementById('ranking-losers');
  const status = document.getElementById('ranking-status');
  const scatterContainer = document.getElementById('ranking-scatter');
  const scatterNote = document.getElementById('ranking-scatter-note');
  const tableContainer = document.getElementById('ranking-table-full');
  if (
    !root ||
    !periodSelect ||
    !scopeSelect ||
    !criterionSelect ||
    !headline ||
    !winnersContainer ||
    !losersContainer ||
    !scatterContainer ||
    !tableContainer
  ) {
    return;
  }

  const setStatus = (message: string) => {
    if (!status) return;
    status.textContent = message;
    status.hidden = !message;
  };

  let speciesData: SpeciesData | null = null;
  let scopeData: ScopeData | null = null;

  const getSeriesMap = (scope: ScopeKey): Map<string, Value[]> => {
    const selection = getTerritorySelection();
    const territory = getTerritoryData();
    if (selection && territory) return territory.getAllSeries(selection, scope);
    const map = new Map<string, Value[]>();
    if (!speciesData) return map;
    for (const [key, entry] of Object.entries(speciesData.species)) {
      const values =
        scope === 'total' ? (entry.values.total ?? []) : (entry.values[scope] ?? []);
      map.set(key, values);
    }
    return map;
  };

  const firstCoveredIndex = (scope: ScopeKey): number => {
    const selection = getTerritorySelection();
    const territory = getTerritoryData();
    let totals: Value[] = [];
    if (selection && territory) {
      totals = territory.getTotals(scope, selection);
    } else if (scopeData) {
      if (scope === 'total') {
        totals = scopeData.quarters.map((_, index) => {
          let sum = 0;
          let has = false;
          for (const item of ['viari', 'zona', 'parcs'] as const) {
            const value = scopeData!.scopes[item].values[index];
            if (typeof value === 'number') {
              sum += value;
              has = true;
            }
          }
          return has ? sum : null;
        });
      } else {
        totals = scopeData.scopes[scope].values;
      }
    }
    const index = totals.findIndex((value) => typeof value === 'number' && Number.isFinite(value));
    return index >= 0 ? index : 0;
  };

  const renderRankingTable = (
    container: HTMLElement,
    rows: Candidate[],
    startQuarter: string,
    endQuarter: string,
    emptyMessage: string,
  ) => {
    if (!rows.length) {
      container.innerHTML = `<p class="control-note">${escapeHtml(emptyMessage)}</p>`;
      return;
    }
    const body = rows
      .map((row) => {
        const pct =
          row.isNew ? 'nou' : row.pct === null ? '—' : formatSignedPercent(row.pct);
        return `<tr><th scope="row">${escapeHtml(row.name)}</th><td>${escapeHtml(formatNumber(row.start))}</td><td>${escapeHtml(formatNumber(row.end))}</td><td>${escapeHtml(formatSigned(row.delta))}</td><td>${escapeHtml(pct)}</td></tr>`;
      })
      .join('');
    container.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Rànquing d’espècies</caption><thead><tr><th scope="col">Espècie</th><th scope="col">${escapeHtml(quarterLabel(startQuarter))}</th><th scope="col">${escapeHtml(quarterLabel(endQuarter))}</th><th scope="col">Variació</th><th scope="col">%</th></tr></thead><tbody>${body}</tbody></table></div>`;
  };

  const renderScatter = (
    candidates: Candidate[],
    endQuarter: string,
    startQuarter: string,
  ) => {
    const data = candidates.filter(
      (item) => item.start >= MIN_BASELINE && item.end > 0 && item.pct !== null,
    );
    if (data.length < 2) {
      scatterContainer.innerHTML =
        '<p class="timeline__empty">No hi ha prou espècies amb 20 exemplars o més a l’inici per dibuixar el scatter.</p>';
      if (scatterNote) scatterNote.textContent = '';
      return '';
    }
    const width = Math.max(320, Math.min(scatterContainer.clientWidth || 900, 960));
    const height = width < 560 ? 320 : 380;
    const margin = { top: 24, right: 24, bottom: 42, left: width < 560 ? 46 : 58 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const xValues = data.map((item) => item.end);
    const minX = Math.log10(Math.max(Math.min(...xValues), 1) * 0.9);
    const maxX = Math.log10(Math.max(...xValues) * 1.1);
    const yValues = data.map((item) => item.pct as number);
    const minPct = Math.min(...yValues, 0);
    const maxPct = Math.max(...yValues, 0);
    const spanY = Math.max(maxPct - minPct, 1);
    const minY = minPct - spanY * 0.08;
    const maxY = maxPct + spanY * 0.08;
    const xFor = (value: number) => {
      const logValue = Math.log10(Math.max(value, 1));
      const ratio = maxX === minX ? 0.5 : (logValue - minX) / (maxX - minX);
      return margin.left + Math.max(0, Math.min(1, ratio)) * plotWidth;
    };
    const yFor = (value: number) =>
      margin.top + plotHeight - ((value - minY) / (maxY - minY)) * plotHeight;

    const parts: string[] = [];
    for (let tick = 0; tick <= 4; tick++) {
      const value = minY + ((maxY - minY) * tick) / 4;
      const y = yFor(value);
      parts.push(
        `<line x1="${margin.left}" y1="${y.toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e0e0e0" stroke-width="1" />`,
      );
      parts.push(
        `<text x="${(margin.left - 8).toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#555555">${escapeHtml(formatSignedPercent(value))}</text>`,
      );
    }
    const zeroY = yFor(0);
    if (zeroY >= margin.top && zeroY <= margin.top + plotHeight) {
      parts.push(
        `<line x1="${margin.left}" y1="${zeroY.toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${zeroY.toFixed(1)}" stroke="#777777" stroke-width="1" stroke-dasharray="4 4" />`,
      );
    }
    const minPow = Math.floor(minX);
    const maxPow = Math.ceil(maxX);
    for (let power = minPow; power <= maxPow; power++) {
      const value = 10 ** power;
      const x = xFor(value);
      if (x < margin.left - 1 || x > width - margin.right + 1) continue;
      parts.push(
        `<line x1="${x.toFixed(1)}" y1="${(margin.top + plotHeight).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(margin.top + plotHeight + 4).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" />`,
      );
      const label =
        value >= 1000
          ? `${(value / 1000).toLocaleString('ca-ES', { maximumFractionDigits: 0 })}k`
          : value.toLocaleString('ca-ES');
      parts.push(
        `<text x="${x.toFixed(1)}" y="${(height - 18).toFixed(1)}" text-anchor="middle" font-size="11" fill="#555555">${escapeHtml(label)}</text>`,
      );
    }
    parts.push(
      `<text x="${(margin.left + plotWidth / 2).toFixed(1)}" y="${(height - 2).toFixed(1)}" text-anchor="middle" font-size="10" fill="#555555">Exemplars al ${escapeHtml(quarterLabel(endQuarter))} (escala logarítmica)</text>`,
    );

    const gainers = [...data]
      .filter((item) => item.delta > 0)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 5);
    const losers = [...data]
      .filter((item) => item.delta < 0)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 5);
    const highlighted = new Set([...gainers, ...losers].map((item) => item.key));

    const pointElements: string[] = [];
    data.forEach((item) => {
      const cx = xFor(item.end);
      const cy = yFor(item.pct as number);
      const isHighlighted = highlighted.has(item.key);
      pointElements.push(
        `<circle class="ranking-scatter__point" data-key="${escapeHtml(item.key)}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isHighlighted ? 4.5 : 2.8}" fill="${isHighlighted ? '#111111' : '#888888'}" fill-opacity="${isHighlighted ? 1 : 0.65}" stroke="${isHighlighted ? '#ffffff' : 'none'}" stroke-width="${isHighlighted ? 1 : 0}" />`,
      );
      if (isHighlighted) {
        pointElements.push(
          `<text x="${(cx + 6).toFixed(1)}" y="${(cy - 5).toFixed(1)}" font-size="10" fill="#111111">${escapeHtml(truncate(item.name, 20))}</text>`,
        );
      }
    });
    parts.push(...pointElements);

    const ariaLabel = `Diagrama de dispersió de mida i variació percentual de ${data.length} espècies entre ${quarterLabel(startQuarter)} i ${quarterLabel(endQuarter)}`;
    scatterContainer.innerHTML = `<svg role="img" aria-label="${escapeHtml(ariaLabel)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${parts.join('')}</svg><div class="timeline__tooltip" id="ranking-scatter-tooltip" hidden></div>`;
    const svg = scatterContainer.querySelector('svg');
    const tooltip = scatterContainer.querySelector<HTMLElement>('#ranking-scatter-tooltip');
    if (svg && tooltip) {
      const byKey = new Map(data.map((item) => [item.key, item]));
      svg.querySelectorAll<SVGCircleElement>('.ranking-scatter__point').forEach((circle) => {
        const show = (event: PointerEvent) => {
          const item = byKey.get(circle.dataset.key ?? '');
          if (!item) return;
          tooltip.innerHTML = `<div class="timeline__tooltip-title">${escapeHtml(item.name)}</div><div class="timeline__tooltip-row"><span>${escapeHtml(quarterLabel(startQuarter))}</span><strong>${escapeHtml(formatNumber(item.start))}</strong></div><div class="timeline__tooltip-row"><span>${escapeHtml(quarterLabel(endQuarter))}</span><strong>${escapeHtml(formatNumber(item.end))}</strong></div><div class="timeline__tooltip-row"><span>Variació</span><strong>${escapeHtml(formatSigned(item.delta))} (${escapeHtml(item.pct === null ? '—' : formatSignedPercent(item.pct))})</strong></div>`;
          tooltip.hidden = false;
          const containerRect = scatterContainer.getBoundingClientRect();
          let left = event.clientX - containerRect.left + 12;
          let top = event.clientY - containerRect.top + 12;
          if (left + tooltip.offsetWidth > containerRect.width - 4) {
            left = event.clientX - containerRect.left - tooltip.offsetWidth - 12;
          }
          if (top + tooltip.offsetHeight > containerRect.height - 4) {
            top = event.clientY - containerRect.top - tooltip.offsetHeight - 12;
          }
          tooltip.style.left = `${Math.max(4, left)}px`;
          tooltip.style.top = `${Math.max(4, top)}px`;
        };
        circle.addEventListener('pointermove', show);
        circle.addEventListener('pointerleave', () => {
          tooltip.hidden = true;
        });
      });
    }
    if (scatterNote) {
      scatterNote.textContent = `Inclou ${data.length} espècies amb ${MIN_BASELINE} exemplars o més a l’inici. Els punts destacats són els 5 majors guanyadors i els 5 majors perdedors en nombre absolut.`;
    }

    const sorted = [...data].sort((a, b) => b.delta - a.delta);
    const tableRows = sorted
      .map(
        (item) =>
          `<tr><th scope="row">${escapeHtml(item.name)}</th><td>${escapeHtml(formatNumber(item.start))}</td><td>${escapeHtml(formatNumber(item.end))}</td><td>${escapeHtml(formatSigned(item.delta))}</td><td>${escapeHtml(item.pct === null ? '—' : formatSignedPercent(item.pct))}</td></tr>`,
      )
      .join('');
    return `<h4 class="ranking__chart-title">Dades del scatter</h4><div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Espècies amb ${MIN_BASELINE} exemplars o més a l’inici ordenades per variació absoluta</caption><thead><tr><th scope="col">Espècie</th><th scope="col">${escapeHtml(quarterLabel(startQuarter))}</th><th scope="col">${escapeHtml(quarterLabel(endQuarter))}</th><th scope="col">Variació</th><th scope="col">%</th></tr></thead><tbody>${tableRows}</tbody></table></div>`;
  };

  let scatterState: { candidates: Candidate[]; startQuarter: string; endQuarter: string } | null =
    null;

  const render = () => {
    if (!speciesData || !scopeData) return;
    const quarters = speciesData.quarters;
    const lastIndex = quarters.length - 1;
    const endQuarter = quarters[lastIndex];
    const scope = scopeSelect.value as ScopeKey;
    const period = periodSelect.value as PeriodKey;
    const criterion = criterionSelect.value as Criterion;
    const selection = getTerritorySelection();
    const territory = getTerritoryData();
    const territoryLabel = selection && territory ? territory.getSelectionLabel(selection) : '';

    let startIndex: number;
    if (period === 'since2018') startIndex = firstCoveredIndex(scope);
    else {
      const offset = period === 'quarter' ? 1 : period === 'year' ? 4 : 12;
      startIndex = Math.max(0, lastIndex - offset);
    }
    const startQuarter = quarters[startIndex];

    const seriesMap = getSeriesMap(scope);
    const candidates: Candidate[] = [];
    for (const [key, values] of seriesMap) {
      const startValue = values[startIndex];
      const endValue = values[lastIndex];
      if (
        typeof startValue !== 'number' ||
        !Number.isFinite(startValue) ||
        typeof endValue !== 'number' ||
        !Number.isFinite(endValue)
      ) {
        continue;
      }
      const delta = endValue - startValue;
      if (delta === 0) continue;
      const entry = speciesData.species[key];
      candidates.push({
        key,
        name: speciesName(key, entry),
        start: startValue,
        end: endValue,
        delta,
        pct: startValue > 0 ? (delta / startValue) * 100 : null,
        isNew: startValue === 0 && endValue > 0,
      });
    }

    scatterState = { candidates, startQuarter, endQuarter };

    const eligible =
      criterion === 'relative'
        ? candidates.filter((item) => item.start >= MIN_BASELINE && item.pct !== null)
        : candidates;
    const winners = eligible
      .filter((item) => item.delta > 0)
      .sort((a, b) =>
        criterion === 'relative'
          ? (b.pct as number) - (a.pct as number)
          : b.delta - a.delta,
      )
      .slice(0, TOP_COUNT);
    const losers = eligible
      .filter((item) => item.delta < 0)
      .sort((a, b) =>
        criterion === 'relative'
          ? (a.pct as number) - (b.pct as number)
          : a.delta - b.delta,
      )
      .slice(0, TOP_COUNT);

    const describe = (item: Candidate): string => {
      const pctText =
        item.pct !== null
          ? ` (${formatSignedPercent(item.pct)})`
          : item.isNew
            ? ' (nou)'
            : '';
      if (item.delta > 0) {
        return `${item.name} ha guanyat ${formatNumber(item.delta)} exemplars${pctText}`;
      }
      return `${item.name} ha perdut ${formatNumber(Math.abs(item.delta))} exemplars${pctText}`;
    };
    const context = `${SCOPE_LABELS[scope]}${territoryLabel ? ` · ${territoryLabel}` : ''}`;
    const criterionPrefix = criterion === 'relative' ? 'En variació percentual, ' : '';
    const headlineParts: string[] = [];
    if (winners[0]) headlineParts.push(describe(winners[0]));
    if (losers[0]) headlineParts.push(describe(losers[0]));
    if (headlineParts.length) {
      const joiner = headlineParts.length > 1 ? ' i ' : '';
      headline.textContent = `${criterionPrefix}entre ${quarterLabel(startQuarter)} i ${quarterLabel(endQuarter)} (${context}), ${headlineParts.join(joiner)}.`;
    } else {
      headline.textContent = `Entre ${quarterLabel(startQuarter)} i ${quarterLabel(endQuarter)} (${context}) no hi ha canvis destacats amb el criteri seleccionat.`;
    }

    renderRankingTable(
      winnersContainer,
      winners,
      startQuarter,
      endQuarter,
      'Cap espècie no ha guanyat exemplars en aquest període.',
    );
    renderRankingTable(
      losersContainer,
      losers,
      startQuarter,
      endQuarter,
      'Cap espècie no ha perdut exemplars en aquest període.',
    );

    if (subtitle) {
      subtitle.textContent = `Comparació ${quarterLabel(startQuarter)} → ${quarterLabel(endQuarter)} · ${context} · ${CRITERION_LABELS[criterion]}.`;
    }

    if (coverage) {
      const messages: string[] = [];
      if (scope === 'total') {
        messages.push(
          'Fins al 2020_4T no hi ha dades de parcs, així que el total anterior al 2021_1T només inclou viari i zona.',
        );
      } else if (scope === 'parcs') {
        messages.push('L’inventari de parcs comença el 2021_1T.');
      } else if (scope === 'zona') {
        messages.push('L’inventari de zona comença el 2018_2T.');
      }
      if (territoryLabel) {
        messages.push(
          `Filtrat per ${territoryLabel}. El territori anterior al 2021 prové d’herència de codi o spatial join.`,
        );
      }
      coverage.textContent = messages.join(' ');
      coverage.hidden = !messages.length;
    }

    const scatterTable = renderScatter(candidates, endQuarter, startQuarter);
    tableContainer.innerHTML = scatterTable;
  };

  const handleTerritoryChange = async () => {
    const selection = getTerritorySelection();
    if (selection) {
      setStatus('Carregant dades territorials…');
      try {
        await loadTerritoryData();
      } catch (error) {
        console.error(error);
        setStatus('No s’han pogut carregar les dades territorials. Torna-ho a provar més tard.');
        winnersContainer.innerHTML = '';
        losersContainer.innerHTML = '';
        scatterContainer.innerHTML = '';
        tableContainer.innerHTML = '';
        return;
      }
    }
    if (!speciesData || !scopeData) return;
    setStatus('');
    render();
  };

  periodSelect.addEventListener('change', render);
  scopeSelect.addEventListener('change', render);
  criterionSelect.addEventListener('change', render);
  document.addEventListener('territorychange', () => void handleTerritoryChange());

  let resizeTimer: number | undefined;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (!scatterState) return;
      const { candidates, startQuarter, endQuarter } = scatterState;
      tableContainer.innerHTML = renderScatter(candidates, endQuarter, startQuarter);
    }, 150);
  });

  try {
    [speciesData, scopeData] = await Promise.all([
      loadSpeciesData<SpeciesData>(),
      loadScopeData<ScopeData>(),
    ]);
    if (getTerritorySelection()) {
      await loadTerritoryData();
    }
    setStatus('');
    render();
  } catch (error) {
    console.error(error);
    headline.textContent = 'No s’han pogut calcular els guanyadors i perdedors.';
    setStatus('No s’han pogut carregar les dades. Torna-ho a provar més tard.');
    winnersContainer.innerHTML = '';
    losersContainer.innerHTML = '';
    scatterContainer.innerHTML = '';
    tableContainer.innerHTML = '';
  }
}

const start = () =>
  whenNearViewport(document.getElementById('ranking'), () => void initRanking());
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
