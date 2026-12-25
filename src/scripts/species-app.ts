import { escapeHtml, normalizeSearch, formatNumber, formatSigned, formatPercent, formatSignedPercent, quarterLabel } from './format';
import { BASE_URL } from '../config/paths';
import { loadJson, loadSpeciesData } from './data-store';
import { speciesSlug } from '../lib/species-slug';
import { getTerritoryData, loadTerritoryData, type TerritoryData } from './territory-store';

type Value = number | null;
type ScopeKey = 'viari' | 'zona' | 'parcs' | 'total';

interface SpeciesEntry {
  scientific: string;
  catalan: string;
  note?: string;
  breaks?: string[];
  values: Partial<Record<ScopeKey, Value[]>>;
}

interface SpeciesData {
  quarters: string[];
  species: Record<string, SpeciesEntry>;
}

interface SpeciesPlanting {
  meta: {
    quarter: string;
    age_reference_year: number;
    known_total: number;
    missing_total: number;
    note: string;
  };
  species: Record<string, { years: Record<string, number>; known: number; missing: number }>;
}

interface SearchEntry {
  key: string;
  name: string;
  nameSearch: string;
  scientific: string;
  scientificSearch: string;
  catalan: string;
  search: string;
  total: number;
}

const SCOPE_LABELS: Record<Exclude<ScopeKey, 'total'>, string> = {
  viari: 'Viari',
  zona: 'Zona',
  parcs: 'Parcs',
};


function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
}







function speciesDisplayName(key: string, entry: SpeciesEntry): string {
  const catalan = text(entry.catalan);
  const common = catalan && catalan !== '-' ? catalan : '';
  return common || text(entry.scientific) || key;
}

function renderBars(
  container: HTMLElement,
  rows: Array<{ label: string; value: number; detail?: string }>,
  emptyMessage: string,
): void {
  if (!rows.length) {
    container.innerHTML = `<p class="control-note">${escapeHtml(emptyMessage)}</p>`;
    return;
  }
  const max = Math.max(...rows.map((row) => row.value), 1);
  container.innerHTML = `<div class="species-bars">${rows
    .map(
      (row) =>
        `<div class="species-bars__row"><span class="species-bars__label">${escapeHtml(row.label)}</span><span class="species-bars__track" aria-hidden="true"><span class="species-bars__fill" style="width:${((row.value / max) * 100).toFixed(1)}%"></span></span><span class="species-bars__value">${escapeHtml(formatNumber(row.value))}${row.detail ? ` <small>(${escapeHtml(row.detail)})</small>` : ''}</span></div>`,
    )
    .join('')}</div>`;
}

async function initSpeciesPage() {
  const input = document.getElementById('species-page-input') as HTMLInputElement | null;
  const clearButton = document.getElementById('species-page-clear') as HTMLButtonElement | null;
  const results = document.getElementById('species-page-results');
  const note = document.getElementById('species-page-note');
  const profile = document.getElementById('species-profile');
  const profileName = document.getElementById('species-profile-name');
  const profileNames = document.getElementById('species-profile-names');
  const profileNote = document.getElementById('species-note');
  const notablesLink = document.getElementById('species-notables-link') as HTMLAnchorElement | null;
  const profileStatus = document.getElementById('species-profile-status');
  const stats = document.getElementById('species-stats');
  const chartContainer = document.getElementById('species-chart');
  const chartNote = document.getElementById('species-chart-note');
  const scopesContainer = document.getElementById('species-scopes');
  const districtsContainer = document.getElementById('species-districts');
  const barrisContainer = document.getElementById('species-barris');
  const plantingContainer = document.getElementById('species-planting');
  const mapLink = document.getElementById('species-map-link') as HTMLAnchorElement | null;
  const tableContainer = document.getElementById('species-table');
  const profileBody = document.getElementById('species-profile-body');
  if (
    !input ||
    !results ||
    !profile ||
    !profileName ||
    !profileNames ||
    !stats ||
    !chartContainer ||
    !scopesContainer ||
    !districtsContainer ||
    !barrisContainer ||
    !plantingContainer ||
    !tableContainer
  ) {
    return;
  }

  const pageKey = profile.dataset.speciesKey ?? '';
  const onSpeciesPage = pageKey !== '';
  const speciesUrl = (key: string) => `${BASE_URL}especies/${speciesSlug(key)}/`;

  const DEFAULT_NOTE = 'Escriu almenys 2 caràcters o tria una de les espècies més abundants.';
  let speciesData: SpeciesData | null = null;
  let plantingData: SpeciesPlanting | null = null;
  let plantingRequested = false;
  let territoryData: TerritoryData | null = null;
  let entries: SearchEntry[] = [];
  let matches: SearchEntry[] = [];
  let activeIndex = -1;
  let activeKey: string | null = null;
  let activeChart: { values: Value[]; quarters: string[]; name: string } | null = null;
  let cityTotal = 0;
  let territoryRequested = false;

  const setNote = (message: string) => {
    if (note) note.textContent = message;
  };
  const setProfileStatus = (message: string) => {
    if (!profileStatus) return;
    profileStatus.textContent = message;
    profileStatus.hidden = !message;
  };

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

  const renderResults = (queryValue: string) => {
    const query = normalizeSearch(queryValue);
    if (!query) {
      matches = [...entries].sort((a, b) => b.total - a.total).slice(0, 12);
    } else {
      const tokens = query.split(/\s+/).filter(Boolean);
      matches = entries
        .filter((entry) => tokens.every((token) => entry.search.includes(token)))
        .sort((a, b) => {
          const aStarts = a.nameSearch.startsWith(query) ? 0 : 1;
          const bStarts = b.nameSearch.startsWith(query) ? 0 : 1;
          return aStarts - bStarts || b.total - a.total || a.name.localeCompare(b.name, 'ca');
        })
        .slice(0, 12);
    }
    activeIndex = matches.length ? 0 : -1;
    results.replaceChildren();
    if (!matches.length) {
      const li = document.createElement('li');
      li.setAttribute('role', 'presentation');
      li.className = 'control-note';
      li.textContent = 'Cap espècie trobada.';
      results.appendChild(li);
      results.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      return;
    }
    matches.forEach((entry, index) => {
      const li = document.createElement('li');
      li.setAttribute('role', 'presentation');
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `species-page-option-${index}`;
      button.className = 'search-result';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', 'false');
      const name = document.createElement('span');
      name.textContent = entry.name;
      button.appendChild(name);
      if (entry.scientific && entry.scientificSearch !== entry.nameSearch) {
        const sci = document.createElement('span');
        sci.className = 'search-result__sci';
        sci.textContent = entry.scientific;
        button.appendChild(sci);
      }
      button.addEventListener('click', () => choose(entry.key));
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

  const renderChart = (
    values: Value[],
    quarters: string[],
    name: string,
  ): void => {
    const points = values
      .map((value, index) => ({ value, quarter: quarters[index], index }))
      .filter((point): point is { value: number; quarter: string; index: number } =>
        typeof point.value === 'number' && Number.isFinite(point.value),
      );
    if (!points.length) {
      chartContainer.innerHTML = '<p class="timeline__empty">No hi ha dades d’evolució.</p>';
      return;
    }
    const width = Math.max(320, Math.min(chartContainer.clientWidth || 900, 960));
    const height = width < 560 ? 280 : 320;
    const margin = { top: 22, right: 20, bottom: 38, left: width < 560 ? 46 : 60 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const count = quarters.length;
    const xFor = (index: number) =>
      count <= 1 ? margin.left + plotWidth / 2 : margin.left + (index / (count - 1)) * plotWidth;
    const maxValue = Math.max(...points.map((point) => point.value));
    const yMin = 0;
    const yMax = (maxValue || 1) * 1.08;
    const yFor = (value: number) =>
      margin.top + plotHeight - ((value - yMin) / (yMax - yMin)) * plotHeight;

    const parts: string[] = [];
    for (let tick = 0; tick <= 4; tick++) {
      const value = yMin + ((yMax - yMin) * tick) / 4;
      const y = yFor(value);
      parts.push(
        `<line x1="${margin.left}" y1="${y.toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${y.toFixed(1)}" stroke="#d6d6d6" stroke-width="1" />`,
      );
      const label =
        value >= 1000
          ? `${(value / 1000).toLocaleString('ca-ES', { maximumFractionDigits: 1 })}k`
          : Math.round(value).toLocaleString('ca-ES');
      parts.push(
        `<text x="${margin.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#555555">${escapeHtml(label)}</text>`,
      );
    }
    parts.push(
      `<line x1="${margin.left}" y1="${(margin.top + plotHeight).toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${(margin.top + plotHeight).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" />`,
    );
    const seenYears = new Set<string>();
    quarters.forEach((quarter, index) => {
      if (!quarter.endsWith('_1T')) return;
      const year = quarter.slice(0, 4);
      if (seenYears.has(year)) return;
      seenYears.add(year);
      const x = xFor(index);
      parts.push(
        `<line x1="${x.toFixed(1)}" y1="${(margin.top + plotHeight).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(margin.top + plotHeight + 4).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" />`,
      );
      parts.push(
        `<text x="${x.toFixed(1)}" y="${(height - 14).toFixed(1)}" text-anchor="middle" font-size="11" fill="#555555">${escapeHtml(year)}</text>`,
      );
    });
    const breakIndex = quarters.indexOf('2021_1T');
    if (breakIndex >= 0) {
      const breakX = xFor(breakIndex);
      parts.push(
        `<line x1="${breakX.toFixed(1)}" y1="${margin.top}" x2="${breakX.toFixed(1)}" y2="${(margin.top + plotHeight).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" stroke-dasharray="4 4" />`,
      );
      parts.push(
        `<text x="${Math.min(breakX + 5, width - margin.right - 4).toFixed(1)}" y="${margin.top - 8}" text-anchor="start" font-size="11" fill="#555555">Tall 23/03/2021</text>`,
      );
    }
    const path = values
      .map((value, index) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) return '';
        return `${index} ${xFor(index).toFixed(1)} ${yFor(value).toFixed(1)}`;
      })
      .filter(Boolean);
    let drawing = false;
    let d = '';
    let previousIndex = -1;
    for (const item of path) {
      const [idxRaw, x, y] = item.split(' ');
      const index = Number(idxRaw);
      const connected = drawing && index === previousIndex + 1;
      d += `${connected ? 'L' : 'M'}${x} ${y} `;
      drawing = true;
      previousIndex = index;
    }
    parts.push(
      `<path d="${d.trim()}" fill="none" stroke="#333333" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />`,
    );
    const lastPoint = points[points.length - 1];
    parts.push(
      `<circle cx="${xFor(lastPoint.index).toFixed(1)}" cy="${yFor(lastPoint.value).toFixed(1)}" r="4" fill="#333333" stroke="#ffffff" stroke-width="2" />`,
    );
    const ariaLabel = `Evolució del nombre d’exemplars de ${name} del ${quarterLabel(quarters[0])} al ${quarterLabel(quarters[count - 1])}`;
    chartContainer.innerHTML = `<svg role="img" aria-label="${escapeHtml(ariaLabel)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${parts.join('')}</svg><div class="timeline__tooltip" id="species-chart-tooltip" hidden></div>`;

    const svg = chartContainer.querySelector('svg');
    const tooltip = chartContainer.querySelector<HTMLElement>('#species-chart-tooltip');
    if (svg && tooltip) {
      svg.addEventListener('pointermove', (event) => {
        const rect = svg.getBoundingClientRect();
        if (!rect.width) return;
        const svgX = ((event.clientX - rect.left) / rect.width) * width;
        const ratio = (svgX - margin.left) / plotWidth;
        const index = Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1))));
        const value = values[index];
        tooltip.innerHTML = `<div class="timeline__tooltip-title">${escapeHtml(quarterLabel(quarters[index]))}</div><div class="timeline__tooltip-row"><span>Exemplars</span><strong>${typeof value === 'number' ? escapeHtml(formatNumber(value)) : '—'}</strong></div>`;
        tooltip.hidden = false;
        const containerRect = chartContainer.getBoundingClientRect();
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
      });
      svg.addEventListener('pointerleave', () => {
        tooltip.hidden = true;
      });
    }
  };

  const renderProfile = (key: string) => {
    if (!speciesData) return;
    const entry = Object.hasOwn(speciesData.species, key) ? speciesData.species[key] : undefined;
    if (!entry) {
      activeChart = null;
      profile.hidden = true;
      setNote('Aquesta espècie no existeix a les dades.');
      return;
    }
    const quarters = speciesData.quarters;
    const lastIndex = quarters.length - 1;
    const lastQuarter = quarters[lastIndex];
    const name = speciesDisplayName(key, entry);
    const scientific = text(entry.scientific);
    const catalan = text(entry.catalan);
    const noteText = text(entry.note);
    const breaks = Array.isArray(entry.breaks) ? entry.breaks.filter((q) => typeof q === 'string') : [];
    if (profileNote) {
      profileNote.textContent = noteText;
      profileNote.hidden = !noteText;
    }
    const totalValues = entry.values.total ?? [];
    const currentValue = totalValues[lastIndex];
    const current = typeof currentValue === 'number' ? currentValue : 0;

    profile.hidden = false;
    profileName.textContent = name;
    const aliasParts = [
      catalan && catalan !== name ? `Català: ${catalan}` : '',
      scientific ? `Científic: ${scientific}` : '',
    ].filter(Boolean);
    profileNames.textContent = aliasParts.join(' · ');
    if (notablesLink) {
      if (scientific) {
        notablesLink.href = `${BASE_URL}arbres-notables/?especie=${encodeURIComponent(scientific)}`;
        notablesLink.hidden = false;
      } else {
        notablesLink.hidden = true;
      }
    }

    const sortedByTotal = [...entries].sort((a, b) => b.total - a.total);
    const rankIndex = sortedByTotal.findIndex((item) => item.key === key);
    const rank = current > 0 && rankIndex >= 0 ? rankIndex + 1 : null;
    const share = cityTotal > 0 ? (current / cityTotal) * 100 : 0;

    const crossesBreak = (targetIndex: number): boolean => {
      if (targetIndex < 0 || !breaks.length) return false;
      return breaks.some((quarter) => {
        const breakIndex = quarters.indexOf(quarter);
        return breakIndex > targetIndex && breakIndex <= lastIndex;
      });
    };

    const variationFor = (targetIndex: number): string => {
      if (targetIndex < 0) return '—';
      if (crossesBreak(targetIndex)) return 'No comparable (canvi d’inventari)';
      const thenValue = totalValues[targetIndex];
      if (typeof thenValue !== 'number' || !Number.isFinite(thenValue) || thenValue <= 0) {
        return '—';
      }
      const delta = current - thenValue;
      return `${formatSigned(delta)} (${formatSignedPercent((delta / thenValue) * 100)})`;
    };

    const statItems = [
      { label: `Exemplars (${quarterLabel(lastQuarter)})`, value: formatNumber(current) },
      { label: 'Quota a la ciutat', value: `${formatPercent(share)} %` },
      { label: 'Rànquing', value: rank ? `#${rank} de ${entries.length}` : '—' },
      { label: 'Variació en 1 any', value: variationFor(lastIndex - 4) },
      { label: 'Variació en 3 anys', value: variationFor(lastIndex - 12) },
    ];
    stats.innerHTML = statItems
      .map(
        (item) =>
          `<li class="species-stat"><span class="species-stat__label">${escapeHtml(item.label)}</span><strong class="species-stat__value">${escapeHtml(item.value)}</strong></li>`,
      )
      .join('');

    activeChart = { values: totalValues, quarters, name };
    renderChart(totalValues, quarters, name);
    if (chartNote) {
      chartNote.textContent =
        'Sèrie total (viari + zona + parcs disponibles a cada trimestre). El tall del 2021 marca el canvi metodològic.';
    }

    const scopeRows = (['viari', 'zona', 'parcs'] as const)
      .map((scope) => {
        const value = entry.values[scope]?.[lastIndex];
        return typeof value === 'number'
          ? { label: SCOPE_LABELS[scope], value, detail: current > 0 ? `${formatPercent((value / current) * 100)} %` : '' }
          : null;
      })
      .filter((row): row is { label: string; value: number; detail: string } => row !== null);
    renderBars(scopesContainer, scopeRows, 'No hi ha dades per àmbit al darrer trimestre.');

    const territory = territoryData ?? getTerritoryData();
    if (territory) {
      const ranking = territory.getSpeciesTerritoryRanking(key, 'total', lastIndex);
      const districtRows = ranking.districts.slice(0, 5).map((item) => ({
        label: item.name,
        value: item.value,
        detail: current > 0 ? `${formatPercent((item.value / current) * 100)} %` : '',
      }));
      renderBars(
        districtsContainer,
        districtRows,
        'No hi ha dades territorials per a aquesta espècie.',
      );
      const barriRows = ranking.barris.slice(0, 5).map((item) => ({
        label: `${item.name} (${item.districtName})`,
        value: item.value,
        detail: current > 0 ? `${formatPercent((item.value / current) * 100)} %` : '',
      }));
      renderBars(barrisContainer, barriRows, 'No hi ha dades per barri per a aquesta espècie.');
    } else {
      districtsContainer.innerHTML = '<p class="control-note">Carregant dades territorials…</p>';
      barrisContainer.innerHTML = '<p class="control-note">Carregant dades territorials…</p>';
      if (!territoryRequested) {
        territoryRequested = true;
        loadTerritoryData()
          .then((data) => {
            territoryData = data;
            if (activeKey) renderProfile(activeKey);
          })
          .catch((error) => {
            console.error(error);
            territoryRequested = false;
            districtsContainer.innerHTML =
              '<p class="control-note">No s’han pogut carregar les dades territorials.</p>';
            barrisContainer.innerHTML =
              '<p class="control-note">No s’han pogut carregar les dades territorials.</p>';
          });
      }
    }

    if (plantingData) {
      const planting = plantingData.species[key];
      const referenceYear = plantingData.meta.age_reference_year;
      const known = planting?.known ?? 0;
      const missing = planting?.missing ?? 0;
      const totalKnown = known + missing;
      if (!planting || known <= 0) {
        plantingContainer.innerHTML =
          '<p class="control-note">No hi ha cap any de plantació declarat per a aquesta espècie al darrer trimestre.</p>';
      } else {
        const years = Object.entries(planting.years)
          .map(([year, count]) => ({ year: Number(year), count }))
          .filter((item) => Number.isFinite(item.year) && item.count > 0)
          .sort((a, b) => a.year - b.year);
        let weightedAge = 0;
        let totalCount = 0;
        for (const item of years) {
          weightedAge += (referenceYear - item.year) * item.count;
          totalCount += item.count;
        }
        const meanAge = totalCount > 0 ? weightedAge / totalCount : 0;
        let cumulative = 0;
        let medianAge = 0;
        const half = totalCount / 2;
        for (const item of years) {
          cumulative += item.count;
          if (cumulative >= half) {
            medianAge = referenceYear - item.year;
            break;
          }
        }
        const decadeTotals = new Map<string, number>();
        for (const item of years) {
          const decade = Math.floor(item.year / 10) * 10;
          const label = decade < 1900 ? 'Abans de 1900' : `${decade}`;
          decadeTotals.set(label, (decadeTotals.get(label) ?? 0) + item.count);
        }
        const decadeRows = [...decadeTotals.entries()]
          .map(([label, value]) => ({ label, value }))
          .sort((a, b) => {
            if (a.label === 'Abans de 1900') return -1;
            if (b.label === 'Abans de 1900') return 1;
            return Number(a.label) - Number(b.label);
          });
        const knownPercent = totalKnown > 0 ? (known / totalKnown) * 100 : 0;
        plantingContainer.innerHTML = `<ul class="species-planting-summary"><li><strong>${escapeHtml(formatNumber(known))}</strong> exemplars amb any declarat (${escapeHtml(formatPercent(knownPercent))} %)</li><li>Edat estimada mitjana: <strong>${escapeHtml(formatPercent(meanAge))}</strong> anys</li><li>Edat mediana: <strong>${escapeHtml(formatNumber(medianAge))}</strong> anys</li><li>Sense data: ${escapeHtml(formatNumber(missing))} exemplars</li></ul><div id="species-planting-bars"></div>`;
        const bars = plantingContainer.querySelector<HTMLElement>('#species-planting-bars');
        if (bars) {
          renderBars(bars, decadeRows, 'No hi ha dades per dècades.');
        }
      }
    } else {
      plantingContainer.innerHTML = '<p class="control-note">Carregant dades de plantació…</p>';
      if (!plantingRequested) {
        plantingRequested = true;
        loadJson<SpeciesPlanting>('species_planting.json')
          .then((data) => {
            plantingData = data;
            if (activeKey) renderProfile(activeKey);
          })
          .catch((error) => {
            console.error(error);
            plantingRequested = false;
            plantingContainer.innerHTML =
              '<p class="control-note">No s’han pogut carregar les dades de plantació.</p>';
          });
      }
    }

    if (mapLink) {
      mapLink.href = `${BASE_URL}?especie=${encodeURIComponent(key)}#mapa`;
    }

    const rows = quarters
      .map((quarter, index) => {
        const total = totalValues[index];
        const viari = entry.values.viari?.[index];
        const zona = entry.values.zona?.[index];
        const parcs = entry.values.parcs?.[index];
        const cell = (value: Value | undefined) =>
          typeof value === 'number' ? formatNumber(value) : '—';
        return `<tr><th scope="row">${escapeHtml(quarterLabel(quarter))}</th><td>${escapeHtml(cell(viari))}</td><td>${escapeHtml(cell(zona))}</td><td>${escapeHtml(cell(parcs))}</td><td>${escapeHtml(cell(total))}</td></tr>`;
      })
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Exemplars per trimestre i àmbit de ${escapeHtml(name)}</caption><thead><tr><th scope="col">Trimestre</th><th scope="col">Viari</th><th scope="col">Zona</th><th scope="col">Parcs</th><th scope="col">Total</th></tr></thead><tbody>${rows}</tbody></table></div>`;

    setProfileStatus('');
  };

  const choose = (key: string) => {
    closeResults();
    if (onSpeciesPage && key === pageKey) {
      setNote('');
      return;
    }
    window.location.assign(speciesUrl(key));
  };

  const clearSelection = () => {
    if (onSpeciesPage) {
      window.location.assign(`${BASE_URL}especies/`);
      return;
    }
    activeKey = null;
    activeChart = null;
    input.value = '';
    if (clearButton) clearButton.hidden = true;
    profile.hidden = true;
    closeResults();
    setNote(DEFAULT_NOTE);
    const url = new URL(window.location.href);
    url.searchParams.delete('especie');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  };

  input.addEventListener('focus', () => renderResults(input.value));
  input.addEventListener('input', () => renderResults(input.value));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeResults();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.hidden) renderResults(input.value);
      if (!matches.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      activeIndex = (activeIndex + step + matches.length) % matches.length;
      updateActiveOption();
      return;
    }
    if (event.key === 'Enter' && !results.hidden && matches.length) {
      event.preventDefault();
      choose(matches[activeIndex >= 0 ? activeIndex : 0].key);
    }
  });
  clearButton?.addEventListener('click', () => {
    clearSelection();
    input.focus();
  });
  document.addEventListener('click', (event) => {
    const target = event.target as Node;
    if (!input.contains(target) && !results.contains(target)) closeResults();
  });

  let resizeTimer: number | undefined;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (activeKey && activeChart) {
        renderChart(activeChart.values, activeChart.quarters, activeChart.name);
      }
    }, 150);
  });

  try {
    const [loadedSpecies, loadedOrigin] = await Promise.all([
      loadSpeciesData<SpeciesData>(),
      loadJson<{ species?: Record<string, unknown> }>('species_origin.json').catch(() => null),
    ]);
    speciesData = loadedSpecies;
    const realKeys = loadedOrigin?.species ? new Set(Object.keys(loadedOrigin.species)) : null;
    const dataEntries = Object.entries(speciesData.species).filter(
      ([key]) => !realKeys || realKeys.has(key),
    );
    const lastIndex = speciesData.quarters.length - 1;
    cityTotal = dataEntries.reduce((sum, [, entry]) => {
      const value = entry.values.total?.[lastIndex];
      return sum + (typeof value === 'number' ? value : 0);
    }, 0);
    entries = dataEntries.map(([key, entry]) => {
      const scientific = text(entry.scientific) || key;
      const catalan = text(entry.catalan);
      const name = speciesDisplayName(key, entry);
      const last = entry.values.total?.[lastIndex];
      return {
        key,
        name,
        nameSearch: normalizeSearch(name),
        scientific,
        scientificSearch: normalizeSearch(scientific),
        catalan,
        search: normalizeSearch([catalan, scientific, key].join(' ')),
        total: typeof last === 'number' && Number.isFinite(last) ? last : 0,
      };
    });

    const requested = new URLSearchParams(window.location.search).get('especie');
    if (!onSpeciesPage && requested) {
      if (Object.hasOwn(speciesData.species, requested) && entries.some((item) => item.key === requested)) {
        window.location.replace(`${speciesUrl(requested)}${window.location.hash}`);
        return;
      }
      setNote('No s’ha trobat l’espècie indicada a la URL.');
    } else if (onSpeciesPage) {
      if (!Object.hasOwn(speciesData.species, pageKey) || !entries.some((item) => item.key === pageKey)) {
        profile.hidden = true;
        setNote('No s’ha trobat l’espècie indicada a la URL.');
        return;
      }
      activeKey = pageKey;
      const entry = entries.find((item) => item.key === pageKey);
      if (entry) input.value = entry.name;
      if (clearButton) clearButton.hidden = false;
      profile.hidden = false;
      renderProfile(pageKey);
    }

    setNote(activeKey ? '' : DEFAULT_NOTE);
  } catch (error) {
    console.error(error);
    setNote('No s’han pogut carregar les dades de les espècies. Torna-ho a provar més tard.');
    profileBody?.setAttribute('hidden', '');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void initSpeciesPage());
} else {
  void initSpeciesPage();
}
