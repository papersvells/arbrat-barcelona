import { escapeHtml, formatNumber, formatPercent, formatSigned, quarterLabel } from './format';
import { loadJson } from './data-store';
import { withBase } from '../config/paths';
import { speciesSlug } from '../lib/species-slug';

type ScopeKey = 'viari' | 'zona' | 'parcs' | 'total';
type CriterionKey = 'absolute' | 'percent';

interface QuarterlyClimate {
  quarter: string;
  precipitation_mm: number | null;
  precipitation_anomaly_pct: number | null;
  temperature_c: number | null;
  temperature_anomaly_c: number | null;
}

interface AnnualClimate {
  year: number;
  precipitation_mm: number | null;
  temperature_c: number | null;
}

interface DroughtSummary {
  quarters: number;
  precipitation_mm: number;
  normal_precipitation_mm: number;
  precipitation_deficit_pct: number;
  temperature_c: number;
  normal_temperature_c: number;
  temperature_anomaly_c: number;
  dry_quarters: number;
  warm_quarters: number;
}

interface BreakInfo {
  scientific: string;
  catalan: string;
  breaks: string[];
  note: string;
}

interface SuspectInfo {
  scope: string;
  key: string;
  counterpart: string;
  quarter: string;
  delta: number;
}

interface QuarterNormal {
  precipitation_mm: number | null;
  temperature_c: number | null;
}

interface DroughtData {
  meta: {
    climate: {
      precipitation: {
        dataset: string;
        institution: string;
        license: string;
        source_url: string;
        first_year: number;
        last_year: number;
        months: number;
      };
      temperature: {
        dataset: string;
        institution: string;
        license: string;
        source_url: string;
        first_year: number;
        last_year: number;
        months: number;
      };
      normals_period: [number, number];
      latest_quarter: string;
    };
    inventory: {
      base_quarter: string;
      end_quarter: string;
      drought_quarters: string[];
      scopes: Record<ScopeKey, string>;
      min_baseline_for_percent: number;
      excluded_breaks: Record<string, BreakInfo>;
      suspect_reclassifications: SuspectInfo[];
    };
    drought_summary: DroughtSummary;
    normal: {
      annual_precipitation_mm: number;
      annual_temperature_c: number;
      quarters: Record<string, QuarterNormal>;
    };
    note: string;
  };
  annual: AnnualClimate[];
  quarters: QuarterlyClimate[];
  normal: {
    annual_precipitation_mm: number;
    annual_temperature_c: number;
    quarters: Record<string, QuarterNormal>;
  };
  species: Record<string, { scientific: string; catalan: string }>;
  changes: Record<ScopeKey, ChangeRecord[]>;
}

interface ChangeRecord {
  key: string;
  base: number;
  end: number;
  delta: number;
  pct: number | null;
  break?: boolean;
  suspect?: boolean;
}

const SCOPE_LABELS: Record<ScopeKey, string> = {
  viari: 'Viari',
  zona: 'Zona',
  parcs: 'Parcs',
  total: 'Tota la ciutat',
};

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function fmtInt(value: number): string {
  return formatNumber(value);
}

function fmtSignedInt(value: number): string {
  return formatSigned(value);
}

function fmtDec(value: number | null | undefined, digits: number): string {
  if (!isNumber(value)) return '—';
  return value.toLocaleString('ca-ES', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtSignedDec(value: number, digits: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${fmtDec(Math.abs(value), digits)}`;
}

function fmtPct(value: number | null | undefined): string {
  if (!isNumber(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatPercent(Math.abs(value))} %`;
}

function speciesName(key: string, data: DroughtData): string {
  const entry = data.species[key];
  const catalan = (entry?.catalan || '').trim();
  if (catalan && catalan !== '-') return catalan;
  const scientific = (entry?.scientific || '').trim();
  if (scientific && scientific !== '-') return scientific;
  return key;
}

function speciesLink(key: string, data: DroughtData): string {
  return `<a href="${withBase(`especies/${speciesSlug(key)}/`)}">${escapeHtml(speciesName(key, data))}</a>`;
}

function droughtRangeLabel(data: DroughtData): string {
  const quarters = data.meta.inventory.drought_quarters;
  if (!quarters.length) return '';
  return `${quarterLabel(quarters[0])}–${quarterLabel(quarters[quarters.length - 1])}`;
}

function renderSummary(data: DroughtData) {
  const summary = data.meta.drought_summary;
  const intro = document.getElementById('drought-summary-intro');
  const headline = document.getElementById('drought-headline');
  const stats = document.getElementById('drought-stats');
  const status = document.getElementById('drought-status');
  if (!headline || !stats) return;

  const base = data.meta.inventory.base_quarter;
  const end = data.meta.inventory.end_quarter;
  const range = droughtRangeLabel(data);
  if (intro) {
    intro.textContent = `Període de sequera ${range} · comparació de l’inventari ${quarterLabel(base)} → ${quarterLabel(end)}`;
  }

  const totalChanges = (data.changes.total ?? []).filter((row) => !row.break && !row.suspect);
  const losers = totalChanges.filter((row) => row.delta < 0).sort((a, b) => a.delta - b.delta);
  const gainers = totalChanges.filter((row) => row.delta > 0).sort((a, b) => b.delta - a.delta);
  const topLoser = losers[0];
  const topGainer = gainers[0];
  const rainPhrase =
    summary.precipitation_deficit_pct < 0
      ? `un ${fmtDec(Math.abs(summary.precipitation_deficit_pct), 1)} % menys del normal 1991–2020`
      : `un ${fmtDec(summary.precipitation_deficit_pct, 1)} % més del normal 1991–2020`;
  const loserPhrase = topLoser
    ? ` A l’inventari, ${speciesName(topLoser.key, data)} és l’espècie que més baixa: ${fmtSignedInt(topLoser.delta)} exemplars (${fmtPct(topLoser.pct)}) en tots els àmbits.`
    : '';
  headline.textContent = `Entre ${quarterLabel(data.meta.inventory.drought_quarters[0] ?? base)} i ${quarterLabel(end)}, a Barcelona va ploure ${fmtInt(summary.precipitation_mm)} mm, ${rainPhrase}, i la temperatura mitjana va ser de ${fmtDec(summary.temperature_c, 2)} °C (${fmtSignedDec(summary.temperature_anomaly_c, 2)} °C respecte de la normal).${loserPhrase}`;

  const totalDelta = (data.changes.total ?? []).reduce((sum, row) => sum + row.delta, 0);
  const statItems: Array<[string, string]> = [
    ['Pluja del període', `${fmtInt(summary.precipitation_mm)} mm`],
    ['Dèficit de pluja', fmtPct(summary.precipitation_deficit_pct)],
    ['Temperatura mitjana', `${fmtDec(summary.temperature_c, 2)} °C`],
    ['Anomalia tèrmica', `${fmtSignedDec(summary.temperature_anomaly_c, 2)} °C`],
    ['Trimestres secs (< −20 %)', `${summary.dry_quarters} de ${summary.quarters}`],
    ['Canvi total d’exemplars', topGainer ? `${fmtSignedInt(totalDelta)} (tots els àmbits)` : fmtSignedInt(totalDelta)],
  ];
  stats.innerHTML = statItems
    .map(
      ([label, value]) =>
        `<li class="drought-stat"><span class="drought-stat__label">${escapeHtml(label)}</span><strong class="drought-stat__value">${escapeHtml(value)}</strong></li>`,
    )
    .join('');
  if (status) status.textContent = '';
}

function renderAnnualChart(data: DroughtData) {
  const container = document.getElementById('drought-annual-chart');
  const tableContainer = document.getElementById('drought-annual-table');
  const note = document.getElementById('drought-annual-note');
  if (!container) return;
  const rows = data.annual;
  if (!rows.length) {
    container.innerHTML = '<p class="timeline__empty">No hi ha dades anuals.</p>';
    return;
  }

  const width = 920;
  const height = 470;
  const margin = { top: 28, right: 18, bottom: 38, left: 64 };
  const plotW = width - margin.left - margin.right;
  const panelH = 145;
  const gap = 58;
  const topY = margin.top;
  const bottomY = margin.top + panelH + gap;
  const minYear = rows[0].year;
  const maxYear = rows[rows.length - 1].year;

  const x = (year: number) =>
    margin.left + ((year - minYear) / Math.max(1, maxYear - minYear)) * plotW;

  const precipValues = rows.map((row) => row.precipitation_mm).filter(isNumber);
  const tempValues = rows.map((row) => row.temperature_c).filter(isNumber);
  const precipMaxRaw = Math.max(1, ...precipValues);
  const precipMax = Math.ceil(precipMaxRaw / 200) * 200;
  const tempMinRaw = Math.min(...tempValues);
  const tempMaxRaw = Math.max(...tempValues);
  const tempPad = Math.max(0.5, (tempMaxRaw - tempMinRaw) * 0.1);
  const tempMin = Math.floor(tempMinRaw - tempPad);
  const tempMax = Math.ceil(tempMaxRaw + tempPad);

  const yPrecip = (value: number) => topY + panelH - (value / precipMax) * panelH;
  const yTemp = (value: number) => bottomY + panelH - ((value - tempMin) / (tempMax - tempMin)) * panelH;

  const barWidth = Math.max(0.7, (plotW / rows.length) * 0.82);
  const precipBars = rows
    .filter((row) => isNumber(row.precipitation_mm))
    .map(
      (row) =>
        `<rect x="${(x(row.year) - barWidth / 2).toFixed(1)}" y="${yPrecip(row.precipitation_mm as number).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${Math.max(0.7, topY + panelH - yPrecip(row.precipitation_mm as number)).toFixed(1)}" fill="#9d9d9d" />`,
    )
    .join('');

  let tempPath = '';
  let tempPen = false;
  const tempPoints: string[] = [];
  rows.forEach((row) => {
    if (!isNumber(row.temperature_c)) {
      tempPen = false;
      return;
    }
    const px = x(row.year).toFixed(1);
    const py = yTemp(row.temperature_c).toFixed(1);
    tempPath += `${tempPen ? 'L' : 'M'}${px},${py} `;
    tempPen = true;
    tempPoints.push(`<circle cx="${px}" cy="${py}" r="0.9" fill="#333333" />`);
  });

  const precipTicks = [0, precipMax / 2, precipMax];
  const tempTicks = [tempMin, (tempMin + tempMax) / 2, tempMax];
  const grid = (ticks: number[], yFn: (value: number) => number, fmt: (value: number) => string) =>
    ticks
      .map(
        (tick) =>
          `<line x1="${margin.left}" x2="${width - margin.right}" y1="${yFn(tick).toFixed(1)}" y2="${yFn(tick).toFixed(1)}" stroke="#e4e4e4" />` +
          `<text x="${margin.left - 8}" y="${(yFn(tick) + 4).toFixed(1)}" text-anchor="end" class="drought-axis-label">${escapeHtml(fmt(tick))}</text>`,
      )
      .join('');

  const xTicks = [minYear, 1850, 1900, 1950, 2000, maxYear]
    .filter((year, index, list) => year >= minYear && year <= maxYear && list.indexOf(year) === index)
    .map(
      (year) =>
        `<line x1="${x(year).toFixed(1)}" x2="${x(year).toFixed(1)}" y1="${topY + panelH}" y2="${topY + panelH + 5}" stroke="#6b7280" />` +
        `<text x="${x(year).toFixed(1)}" y="${height - 12}" text-anchor="middle" class="drought-axis-label">${year}</text>`,
    )
    .join('');

  const droughtStart = x(2022);
  const droughtEnd = x(Math.min(maxYear + 1, 2025));
  const droughtBand =
    maxYear >= 2022
      ? `<rect x="${droughtStart.toFixed(1)}" y="${topY}" width="${Math.max(2, droughtEnd - droughtStart).toFixed(1)}" height="${(panelH + gap + panelH).toFixed(1)}" fill="#e4e4e4" opacity="0.75" />` +
        `<text x="${(droughtEnd - 4).toFixed(1)}" y="${(topY - 10).toFixed(1)}" text-anchor="end" class="drought-axis-label">2022–24</text>`
      : '';

  const normalPrecip = data.normal.annual_precipitation_mm;
  const normalTemp = data.normal.annual_temperature_c;
  const normalLines =
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${yPrecip(normalPrecip).toFixed(1)}" y2="${yPrecip(normalPrecip).toFixed(1)}" stroke="#555555" stroke-dasharray="5 4" />` +
    `<text x="${width - margin.right - 4}" y="${(yPrecip(normalPrecip) - 4).toFixed(1)}" text-anchor="end" class="drought-axis-label">normal ${escapeHtml(String(data.meta.climate.normals_period[0]))}–${escapeHtml(String(data.meta.climate.normals_period[1]))}</text>` +
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${yTemp(normalTemp).toFixed(1)}" y2="${yTemp(normalTemp).toFixed(1)}" stroke="#555555" stroke-dasharray="5 4" />` +
    `<text x="${width - margin.right - 4}" y="${(yTemp(normalTemp) - 4).toFixed(1)}" text-anchor="end" class="drought-axis-label">normal ${escapeHtml(String(data.meta.climate.normals_period[0]))}–${escapeHtml(String(data.meta.climate.normals_period[1]))}</text>`;

  container.innerHTML =
    `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Sèrie anual de precipitació i temperatura mitjana de Barcelona, ${minYear}–${maxYear}">` +
    `<text x="${margin.left}" y="${(topY - 12).toFixed(1)}" class="drought-axis-label">Pluja anual (mm)</text>` +
    `<text x="${margin.left}" y="${(bottomY - 12).toFixed(1)}" class="drought-axis-label">Temperatura mitjana anual (°C)</text>` +
    droughtBand +
    grid(precipTicks, yPrecip, (value) => fmtInt(value)) +
    grid(tempTicks, yTemp, (value) => fmtDec(value, 1)) +
    precipBars +
    `<path d="${tempPath.trim()}" fill="none" stroke="#333333" stroke-width="1.5" stroke-linejoin="round" />` +
    tempPoints.join('') +
    normalLines +
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${topY + panelH}" y2="${topY + panelH}" stroke="#6b7280" />` +
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${bottomY + panelH}" y2="${bottomY + panelH}" stroke="#6b7280" />` +
    xTicks +
    `<line class="drought-crosshair" x1="0" x2="0" y1="${topY}" y2="${bottomY + panelH}" stroke="#333333" stroke-dasharray="3 3" hidden />` +
    `<rect class="drought-chart__overlay" x="${margin.left}" y="${topY}" width="${plotW}" height="${panelH * 2 + gap}" fill="transparent" />` +
    `</svg><div class="drought-chart__tooltip" hidden></div>`;

  if (note) {
    note.textContent = `Sèrie anual completa: precipitació des de ${data.meta.climate.precipitation.first_year} i temperatura des de ${data.meta.climate.temperature.first_year} fins al ${data.meta.climate.precipitation.last_year}. La finestra de 2022–2024 és molt estreta en una sèrie de més de dos segles; el gràfic trimestral següent la detalla.`;
  }

  if (tableContainer) {
    const tableRows = rows
      .map(
        (row) =>
          `<tr><th scope="row">${row.year}</th><td>${escapeHtml(isNumber(row.precipitation_mm) ? fmtInt(row.precipitation_mm) : '—')}</td><td>${escapeHtml(isNumber(row.temperature_c) ? fmtDec(row.temperature_c, 1) : '—')}</td></tr>`,
      )
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Sèrie anual de precipitació i temperatura de Barcelona</caption><thead><tr><th scope="col">Any</th><th scope="col">Pluja (mm)</th><th scope="col">Temperatura (°C)</th></tr></thead><tbody>${tableRows}</tbody></table></div>`;
  }

  const svg = container.querySelector('svg');
  const tooltip = container.querySelector<HTMLElement>('.drought-chart__tooltip');
  const crosshair = container.querySelector<SVGLineElement>('.drought-crosshair');
  if (!svg || !tooltip) return;
  let lastYear = -1;
  let tooltipWidth = 180;
  const move = (event: PointerEvent) => {
    const rect = svg.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const ratio = Math.min(1, Math.max(0, (px - margin.left) / plotW));
    const year = Math.round(minYear + ratio * (maxYear - minYear));
    const row = rows.find((item) => item.year === year) ?? rows[Math.min(rows.length - 1, Math.max(0, year - minYear))];
    if (!row) return;
    if (row.year !== lastYear) {
      lastYear = row.year;
      tooltip.hidden = false;
      tooltip.innerHTML =
        `<div class="timeline__tooltip-title">${row.year}</div>` +
        `<div class="timeline__tooltip-row"><span>Pluja</span><strong>${escapeHtml(isNumber(row.precipitation_mm) ? `${fmtInt(row.precipitation_mm)} mm` : '—')}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Temperatura</span><strong>${escapeHtml(isNumber(row.temperature_c) ? `${fmtDec(row.temperature_c, 1)} °C` : '—')}</strong></div>`;
      tooltipWidth = tooltip.offsetWidth || 180;
      if (crosshair) {
        crosshair.setAttribute('x1', x(row.year).toFixed(1));
        crosshair.setAttribute('x2', x(row.year).toFixed(1));
        crosshair.removeAttribute('hidden');
      }
    } else {
      tooltip.hidden = false;
    }
    const svgRect = svg.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const center = (x(row.year) / width) * svgRect.width + (svgRect.left - containerRect.left);
    const left = Math.min(Math.max(4, center - tooltipWidth / 2), containerRect.width - tooltipWidth - 4);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = '12px';
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', () => {
    tooltip.hidden = true;
    if (crosshair) crosshair.setAttribute('hidden', '');
  });
}

function renderQuarterChart(data: DroughtData) {
  const container = document.getElementById('drought-quarter-chart');
  const tableContainer = document.getElementById('drought-quarter-table');
  const note = document.getElementById('drought-quarter-note');
  if (!container) return;
  const rows = data.quarters;
  if (!rows.length) {
    container.innerHTML = '<p class="timeline__empty">No hi ha dades trimestrals.</p>';
    return;
  }

  const width = 920;
  const height = 390;
  const margin = { top: 28, right: 18, bottom: 38, left: 64 };
  const plotW = width - margin.left - margin.right;
  const panelH = 112;
  const gap = 46;
  const topY = margin.top;
  const bottomY = margin.top + panelH + gap;
  const step = plotW / rows.length;
  const centerX = (index: number) => margin.left + step * (index + 0.5);
  const barW = Math.max(2, step * 0.62);

  const precipValues = rows
    .map((row) => row.precipitation_anomaly_pct)
    .filter(isNumber);
  const tempValues = rows
    .map((row) => row.temperature_anomaly_c)
    .filter(isNumber);
  const maxAbsPrecip = Math.max(20, ...precipValues.map((value) => Math.abs(value)));
  const precipBound = Math.ceil(maxAbsPrecip / 20) * 20;
  const tempPad = 0.5;
  const tempMin = Math.min(0, ...tempValues) - tempPad;
  const tempMax = Math.max(0, ...tempValues) + tempPad;
  const yPrecip = (value: number) =>
    topY + panelH / 2 - (value / precipBound) * (panelH / 2);
  const yTemp = (value: number) =>
    bottomY + panelH - ((value - tempMin) / (tempMax - tempMin)) * panelH;
  const zeroPrecipY = yPrecip(0);
  const zeroTempY = yTemp(0);

  const droughtQuarters = new Set(data.meta.inventory.drought_quarters);
  const firstDrought = rows.findIndex((row) => droughtQuarters.has(row.quarter));
  const lastDrought = rows.map((row) => droughtQuarters.has(row.quarter)).lastIndexOf(true);
  const droughtBand =
    firstDrought >= 0 && lastDrought >= 0
      ? `<rect x="${(margin.left + step * firstDrought).toFixed(1)}" y="${topY}" width="${(step * (lastDrought - firstDrought + 1)).toFixed(1)}" height="${(panelH * 2 + gap).toFixed(1)}" fill="#e4e4e4" opacity="0.8" />`
      : '';

  const bars = rows
    .map((row, index) => {
      if (!isNumber(row.precipitation_anomaly_pct)) return '';
      const yValue = yPrecip(row.precipitation_anomaly_pct);
      const y = Math.min(yValue, zeroPrecipY);
      const barHeight = Math.max(0.8, Math.abs(yValue - zeroPrecipY));
      const fill = row.precipitation_anomaly_pct < 0 ? '#555555' : '#bdbdbd';
      return `<rect x="${(centerX(index) - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barHeight.toFixed(1)}" fill="${fill}" />`;
    })
    .join('');

  let tempPath = '';
  let tempPen = false;
  const tempPoints: string[] = [];
  rows.forEach((row, index) => {
    if (!isNumber(row.temperature_anomaly_c)) {
      tempPen = false;
      return;
    }
    const px = centerX(index).toFixed(1);
    const py = yTemp(row.temperature_anomaly_c).toFixed(1);
    tempPath += `${tempPen ? 'L' : 'M'}${px},${py} `;
    tempPen = true;
    tempPoints.push(`<circle cx="${px}" cy="${py}" r="1.8" fill="#333333" />`);
  });

  const precipTicks = [-precipBound, 0, precipBound];
  const tempTicks = [tempMin, (tempMin + tempMax) / 2, tempMax];
  const gridLines = (ticks: number[], yFn: (value: number) => number, fmt: (value: number) => string) =>
    ticks
      .map(
        (tick) =>
          `<line x1="${margin.left}" x2="${width - margin.right}" y1="${yFn(tick).toFixed(1)}" y2="${yFn(tick).toFixed(1)}" stroke="#e4e4e4" />` +
          `<text x="${margin.left - 8}" y="${(yFn(tick) + 4).toFixed(1)}" text-anchor="end" class="drought-axis-label">${escapeHtml(fmt(tick))}</text>`,
      )
      .join('');

  const xLabels = rows
    .map((row, index) => {
      if (index % 4 !== 0 && index !== rows.length - 1) return '';
      return `<text x="${centerX(index).toFixed(1)}" y="${height - 12}" text-anchor="middle" class="drought-axis-label">${escapeHtml(quarterLabel(row.quarter))}</text>`;
    })
    .join('');

  container.innerHTML =
    `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Anomalies trimestrals de precipitació i temperatura de Barcelona">` +
    `<text x="${margin.left}" y="${(topY - 10).toFixed(1)}" class="drought-axis-label">Anomalia de pluja (%)</text>` +
    `<text x="${margin.left}" y="${(bottomY - 10).toFixed(1)}" class="drought-axis-label">Anomalia de temperatura (°C)</text>` +
    droughtBand +
    gridLines(precipTicks, yPrecip, (value) => fmtPct(value)) +
    gridLines(tempTicks, yTemp, (value) => fmtSignedDec(value, 1)) +
    bars +
    `<path d="${tempPath.trim()}" fill="none" stroke="#333333" stroke-width="1.8" stroke-linejoin="round" />` +
    tempPoints.join('') +
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${zeroPrecipY.toFixed(1)}" y2="${zeroPrecipY.toFixed(1)}" stroke="#6b7280" />` +
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${zeroTempY.toFixed(1)}" y2="${zeroTempY.toFixed(1)}" stroke="#6b7280" stroke-dasharray="4 3" />` +
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${topY + panelH}" y2="${topY + panelH}" stroke="#6b7280" />` +
    `<line x1="${margin.left}" x2="${width - margin.right}" y1="${bottomY + panelH}" y2="${bottomY + panelH}" stroke="#6b7280" />` +
    xLabels +
    `<line class="drought-crosshair" x1="0" x2="0" y1="${topY}" y2="${bottomY + panelH}" stroke="#333333" stroke-dasharray="3 3" hidden />` +
    `<rect class="drought-chart__overlay" x="${margin.left}" y="${topY}" width="${plotW}" height="${panelH * 2 + gap}" fill="transparent" />` +
    `</svg><div class="drought-chart__tooltip" hidden></div>`;

  if (note) {
    note.textContent = `Anomalies respecte de la normal ${data.meta.climate.normals_period[0]}–${data.meta.climate.normals_period[1]} per trimestre. La franja ombrejada correspon als ${data.meta.inventory.drought_quarters.length} trimestres de 2022_1T a 2024_4T.`;
  }

  if (tableContainer) {
    const tableRows = rows
      .map(
        (row) =>
          `<tr><th scope="row">${escapeHtml(quarterLabel(row.quarter))}</th>` +
          `<td>${escapeHtml(isNumber(row.precipitation_mm) ? fmtDec(row.precipitation_mm, 1) : '—')}</td>` +
          `<td>${escapeHtml(isNumber(row.precipitation_anomaly_pct) ? fmtPct(row.precipitation_anomaly_pct) : '—')}</td>` +
          `<td>${escapeHtml(isNumber(row.temperature_c) ? fmtDec(row.temperature_c, 1) : '—')}</td>` +
          `<td>${escapeHtml(isNumber(row.temperature_anomaly_c) ? fmtSignedDec(row.temperature_anomaly_c, 2) : '—')}</td></tr>`,
      )
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Anomalies trimestrals de precipitació i temperatura de Barcelona</caption><thead><tr><th scope="col">Trimestre</th><th scope="col">Pluja (mm)</th><th scope="col">Anomalia pluja</th><th scope="col">Temperatura (°C)</th><th scope="col">Anomalia temperatura</th></tr></thead><tbody>${tableRows}</tbody></table></div>`;
  }

  const svg = container.querySelector('svg');
  const tooltip = container.querySelector<HTMLElement>('.drought-chart__tooltip');
  const crosshair = container.querySelector<SVGLineElement>('.drought-crosshair');
  if (!svg || !tooltip) return;
  let lastIndex = -1;
  let tooltipWidth = 180;
  const move = (event: PointerEvent) => {
    const rect = svg.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * width;
    const index = Math.min(rows.length - 1, Math.max(0, Math.floor((px - margin.left) / step)));
    const row = rows[index];
    if (!row) return;
    if (index !== lastIndex) {
      lastIndex = index;
      tooltip.hidden = false;
      tooltip.innerHTML =
        `<div class="timeline__tooltip-title">${escapeHtml(quarterLabel(row.quarter))}</div>` +
        `<div class="timeline__tooltip-row"><span>Pluja</span><strong>${escapeHtml(isNumber(row.precipitation_mm) ? `${fmtDec(row.precipitation_mm, 1)} mm` : '—')}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Anomalia pluja</span><strong>${escapeHtml(isNumber(row.precipitation_anomaly_pct) ? fmtPct(row.precipitation_anomaly_pct) : '—')}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Temperatura</span><strong>${escapeHtml(isNumber(row.temperature_c) ? `${fmtDec(row.temperature_c, 1)} °C` : '—')}</strong></div>` +
        `<div class="timeline__tooltip-row"><span>Anomalia temperatura</span><strong>${escapeHtml(isNumber(row.temperature_anomaly_c) ? `${fmtSignedDec(row.temperature_anomaly_c, 2)} °C` : '—')}</strong></div>`;
      tooltipWidth = tooltip.offsetWidth || 180;
      if (crosshair) {
        crosshair.setAttribute('x1', centerX(index).toFixed(1));
        crosshair.setAttribute('x2', centerX(index).toFixed(1));
        crosshair.removeAttribute('hidden');
      }
    } else {
      tooltip.hidden = false;
    }
    const svgRect = svg.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const center = (centerX(index) / width) * svgRect.width + (svgRect.left - containerRect.left);
    const left = Math.min(Math.max(4, center - tooltipWidth / 2), containerRect.width - tooltipWidth - 4);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = '12px';
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', () => {
    tooltip.hidden = true;
    if (crosshair) crosshair.setAttribute('hidden', '');
  });
}

function listItem(
  row: ChangeRecord,
  data: DroughtData,
  maxAbs: number,
  kind: 'loser' | 'gainer',
  criterion: CriterionKey,
): string {
  const value = criterion === 'percent' ? Math.abs(row.pct ?? 0) : Math.abs(row.delta);
  const width = maxAbs > 0 ? Math.min(100, (value / maxAbs) * 100) : 0;
  const mainValue =
    criterion === 'percent'
      ? fmtPct(row.pct)
      : fmtSignedInt(row.delta);
  const secondary =
    criterion === 'percent'
      ? `${fmtSignedInt(row.delta)} exemplars`
      : fmtPct(row.pct);
  return (
    `<li class="drought-list__item is-${kind}">` +
    `<div class="drought-list__head"><span class="drought-list__name">${speciesLink(row.key, data)}</span>` +
    `<strong class="drought-list__value">${escapeHtml(mainValue)}</strong></div>` +
    `<div class="drought-list__meta">${escapeHtml(fmtInt(row.base))} → ${escapeHtml(fmtInt(row.end))} exemplars · ${escapeHtml(secondary)}</div>` +
    `<div class="drought-bar" aria-hidden="true"><div class="drought-bar__fill" style="width:${width.toFixed(1)}%"></div></div>` +
    `</li>`
  );
}

function renderSpecies(data: DroughtData) {
  const scopeSelect = document.getElementById('drought-scope') as HTMLSelectElement | null;
  const criterionSelect = document.getElementById('drought-criterion') as HTMLSelectElement | null;
  const losersContainer = document.getElementById('drought-losers');
  const gainersContainer = document.getElementById('drought-gainers');
  const headline = document.getElementById('drought-species-headline');
  const note = document.getElementById('drought-species-note');
  const status = document.getElementById('drought-species-status');
  const tableContainer = document.getElementById('drought-species-table');
  if (!scopeSelect || !criterionSelect || !losersContainer || !gainersContainer || !headline) return;

  const render = () => {
    const scope = scopeSelect.value as ScopeKey;
    const criterion = criterionSelect.value as CriterionKey;
    const meta = data.meta.inventory;
    const minBaseline = meta.min_baseline_for_percent;
    const all = (data.changes[scope] ?? []).filter((row) => !row.break && !row.suspect);
    const eligible =
      criterion === 'percent'
        ? all.filter((row) => isNumber(row.pct) && row.base >= minBaseline)
        : all;
    const losers = eligible
      .filter((row) => row.delta < 0)
      .sort((a, b) =>
        criterion === 'percent' ? (a.pct ?? 0) - (b.pct ?? 0) : a.delta - b.delta,
      )
      .slice(0, 10);
    const gainers = eligible
      .filter((row) => row.delta > 0)
      .sort((a, b) =>
        criterion === 'percent' ? (b.pct ?? 0) - (a.pct ?? 0) : b.delta - a.delta,
      )
      .slice(0, 10);
    const values = [...losers, ...gainers].map((row) =>
      criterion === 'percent' ? Math.abs(row.pct ?? 0) : Math.abs(row.delta),
    );
    const maxAbs = Math.max(0, ...values);
    const scopeLabel = SCOPE_LABELS[scope] ?? data.meta.inventory.scopes[scope];
    const range = `${quarterLabel(meta.base_quarter)} → ${quarterLabel(meta.end_quarter)}`;

    if (losers.length) {
      losersContainer.innerHTML = losers
        .map((row) => listItem(row, data, maxAbs, 'loser', criterion))
        .join('');
    } else {
      losersContainer.innerHTML = '<li class="drought-list__item">No hi ha dades per a aquest criteri.</li>';
    }
    if (gainers.length) {
      gainersContainer.innerHTML = gainers
        .map((row) => listItem(row, data, maxAbs, 'gainer', criterion))
        .join('');
    } else {
      gainersContainer.innerHTML = '<li class="drought-list__item">No hi ha dades per a aquest criteri.</li>';
    }

    if (losers[0] && gainers[0]) {
      const criterionNote =
        criterion === 'percent' ? ` (només espècies amb almenys ${minBaseline} exemplars al 2021_4T)` : '';
      headline.textContent = `A ${scopeLabel} (${range})${criterionNote}, ${speciesName(losers[0].key, data)} és l’espècie que més baixa (${criterion === 'percent' ? fmtPct(losers[0].pct) : fmtSignedInt(losers[0].delta)}; ${criterion === 'percent' ? fmtSignedInt(losers[0].delta) : fmtPct(losers[0].pct)}) i ${speciesName(gainers[0].key, data)} la que més puja (${criterion === 'percent' ? fmtPct(gainers[0].pct) : fmtSignedInt(gainers[0].delta)}).`;
    } else if (losers[0]) {
      headline.textContent = `A ${scopeLabel} (${range}), ${speciesName(losers[0].key, data)} és l’espècie que més baixa (${fmtSignedInt(losers[0].delta)} exemplars).`;
    } else if (gainers[0]) {
      headline.textContent = `A ${scopeLabel} (${range}), ${speciesName(gainers[0].key, data)} és l’espècie que més puja (${fmtSignedInt(gainers[0].delta)} exemplars).`;
    } else {
      headline.textContent = `No hi ha canvis per mostrar a ${scopeLabel} amb aquest criteri.`;
    }

    const totalDelta = (data.changes[scope] ?? []).reduce((sum, row) => sum + row.delta, 0);
    const excluded =
      (data.changes[scope] ?? []).filter((row) => row.break || row.suspect).length;
    if (note) {
      note.textContent =
        `Variació total de l’àmbit (totes les espècies reals, incloses les no comparables): ${fmtSignedInt(totalDelta)} exemplars. ` +
        `${excluded} espècies d’aquest àmbit queden excloses dels rànquings per trencament o possible reclassificació. ` +
        (criterion === 'percent'
          ? `El criteri percentual exclou les espècies amb menys de ${minBaseline} exemplars al 2021_4T i les que comencen a zero.`
          : 'El criteri absolut ordena per nombre d’exemplars.');
    }
    if (status) status.textContent = '';

    if (tableContainer) {
      const tableRows = [...losers, ...gainers]
        .map(
          (row) =>
            `<tr><th scope="row">${escapeHtml(row.delta < 0 ? 'Perdedora' : 'Guanyadora')}</th>` +
            `<td>${speciesLink(row.key, data)}</td>` +
            `<td>${escapeHtml(fmtInt(row.base))}</td>` +
            `<td>${escapeHtml(fmtInt(row.end))}</td>` +
            `<td>${escapeHtml(fmtSignedInt(row.delta))}</td>` +
            `<td>${escapeHtml(fmtPct(row.pct))}</td></tr>`,
        )
        .join('');
      tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Principals variacions per espècie (${escapeHtml(scopeLabel)}, ${escapeHtml(range)})</caption><thead><tr><th scope="col">Tipus</th><th scope="col">Espècie</th><th scope="col">2021_4T</th><th scope="col">2024_4T</th><th scope="col">Variació</th><th scope="col">Variació %</th></tr></thead><tbody>${tableRows}</tbody></table></div>`;
    }
  };
  scopeSelect.addEventListener('change', render);
  criterionSelect.addEventListener('change', render);
  render();
}

function renderExcluded(data: DroughtData) {
  const container = document.getElementById('drought-excluded');
  const status = document.getElementById('drought-excluded-status');
  if (!container) return;
  const inventory = data.meta.inventory;
  const items: string[] = [];
  for (const [key, info] of Object.entries(inventory.excluded_breaks)) {
    const name = speciesName(key, data);
    const scientific = info.scientific && info.scientific !== name ? ` (${info.scientific})` : '';
    items.push(
      `<li><strong>Trencament documentat:</strong> ${speciesLink(key, data)}${escapeHtml(scientific)} · ${escapeHtml(info.breaks.join(', '))}${info.note ? ` — ${escapeHtml(info.note)}` : ''}</li>`,
    );
  }
  for (const item of inventory.suspect_reclassifications) {
    const scopeLabel = SCOPE_LABELS[item.scope as ScopeKey] ?? item.scope;
    items.push(
      `<li><strong>Possible reclassificació (${escapeHtml(scopeLabel)}):</strong> ${speciesLink(item.key, data)} ↔ ${speciesLink(item.counterpart, data)} · ${escapeHtml(quarterLabel(item.quarter))} (${escapeHtml(fmtSignedInt(item.delta))})</li>`,
    );
  }
  container.innerHTML = items.length
    ? `<ul class="drought-excluded-list">${items.join('')}</ul>`
    : '<p class="control-note">Cap espècie exclosa en aquesta finestra.</p>';
  if (status) {
    status.textContent = `${Object.keys(inventory.excluded_breaks).length} espècies amb trencament documentat i ${inventory.suspect_reclassifications.length} registres de possible reclassificació.`;
  }
}

function renderSources(data: DroughtData) {
  const sources = document.getElementById('drought-sources');
  if (!sources) return;
  const climate = data.meta.climate;
  sources.textContent =
    `Fonts: ${climate.precipitation.institution}, sèries «${climate.precipitation.dataset}» (${climate.precipitation.first_year}–${climate.precipitation.last_year}) i «${climate.temperature.dataset}» (${climate.temperature.first_year}–${climate.temperature.last_year}), publicades a Open Data BCN amb llicència ${climate.precipitation.license}; inventari d’arbrat de Barcelona (Open Data BCN, CC BY 4.0). Normal 1991–2020. ${data.meta.note}`;
}

async function init() {
  const headline = document.getElementById('drought-headline');
  const status = document.getElementById('drought-status');
  if (!headline) return;
  let data: DroughtData;
  try {
    data = await loadJson<DroughtData>('drought_metrics.json');
  } catch (error) {
    console.error(error);
    headline.textContent = 'No s’han pogut carregar les dades de sequera.';
    if (status) status.textContent = 'Torna-ho a provar més tard.';
    return;
  }
  renderSummary(data);
  renderAnnualChart(data);
  renderQuarterChart(data);
  renderSpecies(data);
  renderExcluded(data);
  renderSources(data);
}

void init();
