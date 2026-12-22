type Value = number | null;

interface ScopeData {
  quarters: string[];
  scopes: Record<'viari' | 'zona' | 'parcs', { label: string; values: Value[] }>;
}

interface Point {
  quarter: string;
  value: number;
}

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

function formatSignedPercent(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  const abs = Math.abs(value).toLocaleString('ca-ES', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${sign}${abs} %`;
}

function formatAxis(value: number): string {
  if (Math.abs(value) >= 1000) {
    return `${(value / 1000).toLocaleString('ca-ES', { maximumFractionDigits: 0 })}k`;
  }
  return Math.round(value).toLocaleString('ca-ES');
}

function quarterLabel(quarter: string): string {
  return quarter.replace('_', ' ');
}

function changePhrase(start: number, end: number): string {
  const delta = end - start;
  const pct = start ? (delta / start) * 100 : 0;
  return `${formatSigned(delta)}, ${formatSignedPercent(pct)}`;
}

async function initTotals() {
  const root = document.getElementById('totals-summary');
  const chartContainer = document.getElementById('totals-chart');
  const headline = document.getElementById('totals-headline');
  const explain = document.getElementById('totals-explain');
  const status = document.getElementById('totals-status');
  const tableContainer = document.getElementById('totals-table');
  if (!root || !chartContainer || !headline || !explain || !status || !tableContainer) return;

  const setStatus = (message: string) => {
    status.textContent = message;
    status.hidden = !message;
  };

  const buildPoints = (data: ScopeData): Point[] => {
    const points: Point[] = [];
    data.quarters.forEach((quarter, index) => {
      const value = data.scopes.viari.values[index];
      if (typeof value === 'number') points.push({ quarter, value });
    });
    return points;
  };

  const renderSummary = (points: Point[]) => {
    if (!points.length) {
      headline.textContent = 'No hi ha dades disponibles.';
      explain.replaceChildren();
      return;
    }
    const first = points[0];
    const last = points[points.length - 1];
    const peak = points.reduce((best, point) => (point.value > best.value ? point : best), first);
    const matured = points.find((point) => point.quarter === '2021_1T');

    headline.textContent = `L’arbrat viari baixa de ${formatNumber(first.value)} exemplars el ${quarterLabel(first.quarter)} a ${formatNumber(last.value)} el ${quarterLabel(last.quarter)} (${changePhrase(first.value, last.value)}). El màxim va ser de ${formatNumber(peak.value)} el ${quarterLabel(peak.quarter)}.`;

    const items: string[] = [];
    const breakIndex = points.findIndex((point) => point.quarter === '2021_1T');
    if (breakIndex > 0) {
      const before = points[breakIndex - 1];
      const after = points[breakIndex];
      items.push(
        `El tall metodològic del 23/03/2021 fa caure la sèrie de ${formatNumber(before.value)} a ${formatNumber(after.value)} exemplars (${changePhrase(before.value, after.value)}).`,
      );
    }
    if (matured && matured !== last) {
      items.push(
        `Des del 2021_1T fins al ${quarterLabel(last.quarter)} també baixa: de ${formatNumber(matured.value)} a ${formatNumber(last.value)} (${changePhrase(matured.value, last.value)}).`,
      );
    }
    items.push(
      'Aquesta és la sèrie comparable més llarga perquè viari és l’únic inventari amb dades a tots els 35 trimestres. Zona i parcs també baixen des del seu primer trimestre.',
    );
    explain.innerHTML = items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
  };

  const renderTable = (points: Point[]) => {
    const rows = points
      .map(
        (point) =>
          `<tr><th scope="row">${escapeHtml(quarterLabel(point.quarter))}</th><td>${escapeHtml(formatNumber(point.value))}</td></tr>`,
      )
      .join('');
    tableContainer.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><caption class="visually-hidden">Total d’exemplars de l’arbrat viari per trimestre</caption><thead><tr><th scope="col">Trimestre</th><th scope="col">Exemplars viaris</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  };

  const renderChart = (points: Point[]) => {
    if (!points.length) {
      chartContainer.innerHTML =
        '<p class="timeline__empty">No hi ha cap trimestre amb dades de l’arbrat viari.</p>';
      renderTable([]);
      return;
    }

    const width = Math.max(320, Math.min(chartContainer.clientWidth || 900, 960));
    const height = width < 560 ? 300 : 360;
    const margin = { top: 26, right: 20, bottom: 38, left: width < 560 ? 46 : 60 };
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    const count = points.length;
    const xFor = (index: number) =>
      count <= 1 ? margin.left + plotWidth / 2 : margin.left + (index / (count - 1)) * plotWidth;

    const values = points.map((point) => point.value);
    const minValue = Math.min(...values);
    const maxValue = Math.max(...values);
    const span = Math.max(maxValue - minValue, 1);
    const yMin = Math.floor((minValue - span * 0.15) / 1000) * 1000;
    const yMax = Math.ceil((maxValue + span * 0.15) / 1000) * 1000;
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
        `<text x="${margin.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#555555">${escapeHtml(formatAxis(value))}</text>`,
      );
    }

    parts.push(
      `<line x1="${margin.left}" y1="${(margin.top + plotHeight).toFixed(1)}" x2="${(width - margin.right).toFixed(1)}" y2="${(margin.top + plotHeight).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" />`,
    );
    const seenYears = new Set<string>();
    points.forEach((point, index) => {
      const year = point.quarter.slice(0, 4);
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

    const breakIndex = points.findIndex((point) => point.quarter === '2021_1T');
    if (breakIndex >= 0) {
      const breakX = xFor(breakIndex);
      parts.push(
        `<line x1="${breakX.toFixed(1)}" y1="${margin.top}" x2="${breakX.toFixed(1)}" y2="${(margin.top + plotHeight).toFixed(1)}" stroke="#8a8a8a" stroke-width="1" stroke-dasharray="4 4" />`,
      );
      parts.push(
        `<text x="${Math.min(breakX + 5, width - margin.right - 4).toFixed(1)}" y="${margin.top - 10}" text-anchor="start" font-size="11" fill="#555555">Tall 23/03/2021</text>`,
      );
    }

    let path = '';
    points.forEach((point, index) => {
      path += `${index === 0 ? 'M' : 'L'}${xFor(index).toFixed(1)} ${yFor(point.value).toFixed(1)} `;
    });
    parts.push(
      `<path d="${path.trim()}" fill="none" stroke="#333333" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" />`,
    );

    const lastIndex = count - 1;
    const lastPoint = points[lastIndex];
    parts.push(
      `<circle cx="${xFor(lastIndex).toFixed(1)}" cy="${yFor(lastPoint.value).toFixed(1)}" r="4" fill="#333333" stroke="#ffffff" stroke-width="2" />`,
    );

    const ariaLabel = `Total d’exemplars de l’arbrat viari per trimestre, del ${quarterLabel(points[0].quarter)} al ${quarterLabel(lastPoint.quarter)}`;
    chartContainer.innerHTML = `<svg role="img" aria-label="${escapeHtml(ariaLabel)}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${parts.join('')}</svg><div class="timeline__tooltip" id="totals-tooltip" hidden></div>`;

    const svg = chartContainer.querySelector('svg');
    const tooltip = chartContainer.querySelector<HTMLElement>('#totals-tooltip');
    if (svg && tooltip) {
      const showTooltip = (clientX: number, clientY: number, index: number) => {
        const point = points[index];
        const prev = index > 0 ? points[index - 1] : null;
        let changeHtml = '';
        if (prev) {
          const delta = point.value - prev.value;
          const pct = prev.value ? (delta / prev.value) * 100 : 0;
          changeHtml = `<div class="timeline__tooltip-row"><span>Respecte al trimestre anterior</span><strong>${escapeHtml(formatSigned(delta))} (${escapeHtml(formatSignedPercent(pct))})</strong></div>`;
        }
        tooltip.innerHTML = `<div class="timeline__tooltip-title">${escapeHtml(quarterLabel(point.quarter))}</div><div class="timeline__tooltip-row timeline__tooltip-total"><span>Exemplars viaris</span><strong>${escapeHtml(formatNumber(point.value))}</strong></div>${changeHtml}`;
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

    renderTable(points);
  };

  try {
    const response = await fetch(new URL('/data/scope_timeseries.json', document.baseURI));
    if (!response.ok) throw new Error('No s’han pogut carregar les dades dels àmbits');
    const data = (await response.json()) as ScopeData;
    const points = buildPoints(data);
    renderSummary(points);
    renderChart(points);

    let resizeTimer: number | undefined;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => renderChart(points), 150);
    });
  } catch (error) {
    console.error(error);
    headline.textContent = 'No s’han pogut carregar les dades. Torna-ho a provar més tard.';
    explain.replaceChildren();
    setStatus('');
    chartContainer.innerHTML = '';
    renderTable([]);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void initTotals());
} else {
  void initTotals();
}
