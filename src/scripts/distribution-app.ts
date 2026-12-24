import { loadSpeciesData } from './data-store';
import { whenNearViewport } from './lazy';
import {
  getTerritoryData,
  getTerritorySelection,
  loadTerritoryData,
} from './territory-store';

type Value = number | null;

interface SpeciesEntry {
  scientific: string;
  catalan: string;
  values: Partial<Record<'viari' | 'zona' | 'parcs' | 'total', Value[]>>;
}

interface SpeciesData {
  quarters: string[];
  species: Record<string, SpeciesEntry>;
}

interface Slice {
  name: string;
  value: number;
  share: number;
  color: string;
}

const MIN_SHARE = 0.02;
const MAX_NAMED = 10;
const TABLE_TOP = 20;
const OTHERS_COLOR = '#ececec';
const SLICE_COLORS = [
  '#1a1a1a',
  '#9e9e9e',
  '#3d3d3d',
  '#bdbdbd',
  '#555555',
  '#a8a8a8',
  '#2e2e2e',
  '#d0d0d0',
  '#666666',
  '#8a8a8a',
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

function formatPercent(value: number): string {
  return value.toLocaleString('ca-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function quarterLabel(quarter: string): string {
  return quarter.replace('_', ' ');
}

function speciesName(key: string, entry: SpeciesEntry): string {
  const common = (entry.catalan || '').trim();
  const commonClean = common && common !== '-' ? common : '';
  return commonClean || entry.scientific || key;
}

function polarPoint(cx: number, cy: number, radius: number, angle: number) {
  return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
}

function slicePath(
  cx: number,
  cy: number,
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
): string {
  const outerStart = polarPoint(cx, cy, outerRadius, startAngle);
  const outerEnd = polarPoint(cx, cy, outerRadius, endAngle);
  const innerEnd = polarPoint(cx, cy, innerRadius, endAngle);
  const innerStart = polarPoint(cx, cy, innerRadius, startAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return [
    `M ${outerStart.x.toFixed(1)} ${outerStart.y.toFixed(1)}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${outerEnd.x.toFixed(1)} ${outerEnd.y.toFixed(1)}`,
    `L ${innerEnd.x.toFixed(1)} ${innerEnd.y.toFixed(1)}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${innerStart.x.toFixed(1)} ${innerStart.y.toFixed(1)}`,
    'Z',
  ].join(' ');
}

async function initDistribution() {
  const chartContainer = document.getElementById('distribution-chart');
  const legendContainer = document.getElementById('distribution-legend');
  const tableContainer = document.getElementById('distribution-table');
  const subtitle = document.getElementById('distribution-subtitle');
  const status = document.getElementById('distribution-status');
  if (!chartContainer || !legendContainer || !tableContainer) return;

  const setStatus = (message: string) => {
    if (!status) return;
    status.textContent = message;
    status.hidden = !message;
  };

  const renderTable = (
    rows: Array<{ key: string; entry: SpeciesEntry; value: number }>,
    total: number,
  ) => {
    const named = rows.slice(0, TABLE_TOP);
    const others = rows.slice(TABLE_TOP);
    const othersValue = others.reduce((sum, row) => sum + row.value, 0);
    const body = named
      .map(
        (row, index) =>
          `<tr><th scope="row">${index + 1}</th><td>${escapeHtml(speciesName(row.key, row.entry))}</td><td>${escapeHtml(formatNumber(row.value))}</td><td>${escapeHtml(formatPercent((row.value / total) * 100))} %</td></tr>`,
      )
      .join('');
    const othersRow =
      othersValue > 0
        ? `<tr><th scope="row">—</th><td>Altres (${others.length} espècies)</td><td>${escapeHtml(formatNumber(othersValue))}</td><td>${escapeHtml(formatPercent((othersValue / total) * 100))} %</td></tr>`
        : '';
    tableContainer.innerHTML = `<p class="control-note">Top ${TABLE_TOP} espècies desglossades; la resta s’agrupa a «Altres».</p><div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Distribució per espècies: top ${TABLE_TOP} i altres</caption><thead><tr><th scope="col">#</th><th scope="col">Espècie</th><th scope="col">Exemplars</th><th scope="col">Quota</th></tr></thead><tbody>${body}${othersRow}<tr><th scope="row"></th><th scope="row">Total</th><td>${escapeHtml(formatNumber(total))}</td><td>100,0 %</td></tr></tbody></table></div>`;
  };

  const renderChart = (
    slices: Slice[],
    total: number,
    quarter: string,
    tableRows: Array<{ key: string; entry: SpeciesEntry; value: number }>,
    territoryLabel: string,
  ) => {
    const cx = 160;
    const cy = 160;
    const outerRadius = 128;
    const innerRadius = 78;
    const paths: string[] = [];
    let angle = -Math.PI / 2;
    slices.forEach((slice, index) => {
      const next = angle + slice.share * Math.PI * 2;
      const path = slicePath(cx, cy, innerRadius, outerRadius, angle, next);
      paths.push(
        `<path class="donut-slice" data-slice="${index}" d="${path}" fill="${slice.color}" stroke="#ffffff" stroke-width="2"><title>${escapeHtml(slice.name)}: ${escapeHtml(formatNumber(slice.value))} exemplars (${escapeHtml(formatPercent(slice.share * 100))} %)</title></path>`,
      );
      angle = next;
    });

    const centerCount = formatNumber(total);
    const scopeLabel = territoryLabel ? ` de ${territoryLabel}` : ' de l’arbrat de Barcelona';
    chartContainer.innerHTML = `<div class="donut-wrap"><svg class="donut" role="img" aria-label="Distribució per espècies${escapeHtml(scopeLabel)} el ${escapeHtml(quarterLabel(quarter))}" viewBox="0 0 320 320">${paths.join('')}<text x="${cx}" y="${cy - 6}" text-anchor="middle" class="donut__total">${escapeHtml(centerCount)}</text><text x="${cx}" y="${cy + 16}" text-anchor="middle" class="donut__caption">exemplars · ${escapeHtml(quarterLabel(quarter))}</text></svg><div class="timeline__tooltip" id="distribution-tooltip" hidden></div></div>`;

    const wrap = chartContainer.querySelector<HTMLElement>('.donut-wrap');
    const tooltip = chartContainer.querySelector<HTMLElement>('#distribution-tooltip');
    if (wrap && tooltip) {
      const show = (clientX: number, clientY: number, slice: Slice) => {
        tooltip.innerHTML = `<div class="timeline__tooltip-title">${escapeHtml(slice.name)}</div><div class="timeline__tooltip-row"><span>Exemplars</span><strong>${escapeHtml(formatNumber(slice.value))}</strong></div><div class="timeline__tooltip-row"><span>Quota</span><strong>${escapeHtml(formatPercent(slice.share * 100))} %</strong></div>`;
        tooltip.hidden = false;
        const rect = wrap.getBoundingClientRect();
        const tooltipWidth = tooltip.offsetWidth;
        const tooltipHeight = tooltip.offsetHeight;
        let left = clientX - rect.left + 12;
        let top = clientY - rect.top + 12;
        if (left + tooltipWidth > rect.width - 4) left = clientX - rect.left - tooltipWidth - 12;
        if (top + tooltipHeight > rect.height - 4) top = clientY - rect.top - tooltipHeight - 12;
        tooltip.style.left = `${Math.max(4, left)}px`;
        tooltip.style.top = `${Math.max(4, top)}px`;
      };
      chartContainer.querySelectorAll<SVGPathElement>('.donut-slice').forEach((path) => {
        const index = Number(path.dataset.slice);
        const slice = slices[index];
        path.addEventListener('pointermove', (event) => show(event.clientX, event.clientY, slice));
        path.addEventListener('pointerleave', () => {
          tooltip.hidden = true;
        });
      });
    }

    legendContainer.innerHTML = `<ul class="donut-legend">${slices
      .map(
        (slice) =>
          `<li class="donut-legend__item"><span class="donut-legend__swatch" style="background:${slice.color}" aria-hidden="true"></span><span class="donut-legend__name">${escapeHtml(slice.name)}</span><span class="donut-legend__value">${escapeHtml(formatNumber(slice.value))} · ${escapeHtml(formatPercent(slice.share * 100))} %</span></li>`,
      )
      .join('')}</ul>`;
    renderTable(tableRows, total);
  };

  let speciesData: SpeciesData | null = null;

  const render = () => {
    if (!speciesData) return;
    try {
      const quarterIndex = speciesData.quarters.length - 1;
      const quarter = speciesData.quarters[quarterIndex];
      const selection = getTerritorySelection();
      const territory = getTerritoryData();
      const territoryLabel = selection && territory ? territory.getSelectionLabel(selection) : '';
      let rows: Array<{ key: string; entry: SpeciesEntry; value: number }>;
      if (selection && territory) {
        const counts = territory.getCountsAt(selection, 'total', quarterIndex);
        rows = [...counts.entries()].map(([key, value]) => ({
          key,
          entry: speciesData!.species[key] ?? {
            scientific: key,
            catalan: '',
            castella: '',
            values: {},
          },
          value,
        }));
      } else {
        rows = Object.entries(speciesData.species)
          .map(([key, entry]) => {
            const value = entry.values.total?.[quarterIndex];
            return { key, entry, value: typeof value === 'number' ? value : 0 };
          })
          .filter((row) => row.value > 0);
      }
      rows = rows.filter((row) => row.value > 0).sort((a, b) => b.value - a.value);
      const total = rows.reduce((sum, row) => sum + row.value, 0);
      if (!total) throw new Error('Sense dades per mostrar');

      const named = rows
        .filter((row) => row.value / total >= MIN_SHARE)
        .slice(0, MAX_NAMED);
      const namedKeys = new Set(named.map((row) => row.key));
      const others = rows.filter((row) => !namedKeys.has(row.key));
      const slices: Slice[] = named.map((row, index) => ({
        name: speciesName(row.key, row.entry),
        value: row.value,
        share: row.value / total,
        color: SLICE_COLORS[index % SLICE_COLORS.length],
      }));
      const othersValue = others.reduce((sum, row) => sum + row.value, 0);
      if (othersValue > 0) {
        slices.push({
          name: `Altres (${others.length} espècies)`,
          value: othersValue,
          share: othersValue / total,
          color: OTHERS_COLOR,
        });
      }

      if (subtitle) {
        const prefix = territoryLabel
          ? `Filtrat per ${territoryLabel}, amb els àmbits disponibles`
          : 'Tots els àmbits (viari, zona i parcs)';
        subtitle.textContent = `${prefix} · ${quarterLabel(quarter)} · ${formatNumber(total)} exemplars. Es mostren les espècies amb quota individual ≥ ${formatPercent(MIN_SHARE * 100)} %; la resta s’agrupa a «Altres».`;
      }
      setStatus('');
      renderChart(slices, total, quarter, rows, territoryLabel);
    } catch (error) {
      console.error(error);
      setStatus('No hi ha dades de distribució per a aquest territori.');
      chartContainer.innerHTML = '';
      legendContainer.innerHTML = '';
      tableContainer.innerHTML = '';
    }
  };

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
        legendContainer.innerHTML = '';
        tableContainer.innerHTML = '';
        return;
      }
    }
    render();
  });

  try {
    speciesData = await loadSpeciesData<SpeciesData>();
    if (getTerritorySelection()) await loadTerritoryData();
    render();
  } catch (error) {
    console.error(error);
    setStatus('No s’han pogut carregar les dades de distribució. Torna-ho a provar més tard.');
    chartContainer.innerHTML = '';
    legendContainer.innerHTML = '';
    tableContainer.innerHTML = '';
  }
}

const start = () =>
  whenNearViewport(document.getElementById('distribution'), () => void initDistribution());
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start);
} else {
  start();
}
