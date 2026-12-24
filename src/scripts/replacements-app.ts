import type { GeoJSONSource, Map as MapLibreMap, Popup as MapLibrePopup } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { MAP_CONFIG, mapPerformanceOptions } from '../config/map';
import { removePlaceLayers } from '../config/basemap';
import { loadJson } from './data-store';
import { whenNearViewport } from './lazy';

const CONFIDENCE_LABELS: Record<string, string> = {
  alta: 'Alta',
  mitjana: 'Mitjana',
  baixa: 'Baixa',
};
const CONFIDENCE_COLORS: Record<string, string> = {
  alta: '#1f7a4d',
  mitjana: '#b7791f',
  baixa: '#9b2c2c',
};
const PAGE_SIZE = 40;

interface CaseItem {
  id: string;
  from_quarter: string;
  to_quarter: string;
  old_code: string;
  new_code: string;
  old_species: string;
  new_species: string;
  same_species: boolean;
  distance_m: number;
  delay_quarters: number;
  confidence: string;
  old_address: string;
  new_address: string;
  barri: string;
  lat: number | null;
  lon: number | null;
  new_planting_date: string | null;
  flags: string[];
}

interface ReplacementsData {
  params: { window_quarters: number; tolerance_m: number };
  summary: any;
  validation: any;
  timeseries: any[];
  quarters: string[];
}

const FLAG_LABELS: Record<string, string> = {
  ambigu: 'diversos candidats',
  adreca_diferent: 'adreça diferent',
  plantacio_anterior: 'plantació anterior a la retirada',
  plantacio_compatible: 'data de plantació compatible',
  barri_diferent: 'barri diferent',
  grup: 'grup a la mateixa via',
};

let data: ReplacementsData | null = null;
let cases: CaseItem[] = [];
let filtered: CaseItem[] = [];
let page = 0;
let map: MapLibreMap | null = null;
let popup: MapLibrePopup | null = null;
let mapScheduled = false;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function esc(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function num(value: number | null | undefined): string {
  return value == null ? '—' : value.toLocaleString('ca-ES');
}

function pct(value: number | null | undefined): string {
  return value == null ? '—' : `${(value * 100).toLocaleString('ca-ES', { maximumFractionDigits: 1 })} %`;
}

function quarterLabel(q: string): string {
  return q.replace('_', ' ');
}

function speciesLabel(name: string): string {
  if (!name) return 'Desconeguda';
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function currentFilters() {
  return {
    period: ($('repl-period') as HTMLSelectElement).value,
    confidence: ($('repl-confidence') as HTMLSelectElement).value,
    oldSpecies: ($('repl-old-species') as HTMLSelectElement).value,
    newSpecies: ($('repl-new-species') as HTMLSelectElement).value,
  };
}

function applyFilters(resetPage = true) {
  if (!data) return;
  const f = currentFilters();
  filtered = cases.filter((c) => {
    if (f.period && `${c.from_quarter}>${c.to_quarter}` !== f.period) return false;
    if (f.confidence && c.confidence !== f.confidence) return false;
    if (f.oldSpecies && c.old_species !== f.oldSpecies) return false;
    if (f.newSpecies && c.new_species !== f.newSpecies) return false;
    return true;
  });
  if (resetPage) page = 0;
  const params = new URLSearchParams();
  if (f.period) params.set('període', f.period);
  if (f.confidence) params.set('confiança', f.confidence);
  if (f.oldSpecies) params.set('retirada', f.oldSpecies);
  if (f.newSpecies) params.set('nova', f.newSpecies);
  const query = params.toString();
  const url = new URL(location.href);
  url.search = query;
  history.replaceState(null, '', url);
  const status = $('repl-filter-status');
  status.textContent = `${filtered.length.toLocaleString('ca-ES')} casos amb els filtres actuals.`;
  renderFlows();
  buildMatrix();
  renderTable();
  renderMap();
}

function renderSummary() {
  const s = data!.summary;
  const headline = $('repl-headline');
  headline.textContent =
    `${num(s.cases)} substitucions inferides: ${pct(s.same_species_rate)} replantades amb la mateixa espècie ` +
    `i ${num(s.species_change)} amb canvi d’espècie.`;
  const v = data!.validation;
  const stats = [
    ['Substitucions inferides', num(s.cases)],
    ['Retirades elegibles', num(s.eligible_retirements)],
    ['% de retirades amb substitució propera', pct(s.replacement_rate)],
    ['Mateixa espècie', `${num(s.same_species)} (${pct(s.same_species_rate)})`],
    ['Temps mitjà fins al nou arbre', `${s.mean_delay_quarters ?? '—'} trimestres`],
    ['Confiança alta / mitjana / baixa', `${s.confidence.alta} / ${s.confidence.mitjana} / ${s.confidence.baixa}`],
    ['Precisió de la mostra validada', v && v.complete ? pct(v.precision) : 'Pendent'],
    ['Casos ambigus o en grup', num(s.ambiguous_cases)],
  ];
  $('repl-stats').innerHTML = stats
    .map(
      ([label, value]) =>
        `<li class="species-stat"><span class="species-stat__label">${esc(label)}</span><strong class="species-stat__value">${esc(value)}</strong></li>`,
    )
    .join('');
  $('repl-summary-intro').textContent =
    `Inventari viari (2018_1T–2026_3T), tolerància de ${data!.params.tolerance_m} m i finestra de ` +
    `${data!.params.window_quarters} trimestres. El tall 2020_4T→2021_1T queda exclòs de l’emparellament.`;

  const verdicts = v?.verdicts ?? {};
  const validation = $('repl-validation');
  if (v) {
    validation.innerHTML = `
      <ul class="species-stats">
        <li class="species-stat"><span class="species-stat__label">Casos revisats</span><strong class="species-stat__value">${v.reviewed ?? 0} / ${v.sample_size ?? 0}</strong></li>
        <li class="species-stat"><span class="species-stat__label">Substitució clara</span><strong class="species-stat__value">${verdicts.substitucio_clara ?? 0}</strong></li>
        <li class="species-stat"><span class="species-stat__label">Dubte</span><strong class="species-stat__value">${verdicts.dubte ?? 0}</strong></li>
        <li class="species-stat"><span class="species-stat__label">Error d’inventari</span><strong class="species-stat__value">${verdicts.error_inventari ?? 0}</strong></li>
        <li class="species-stat"><span class="species-stat__label">Precisió (clares / revisades)</span><strong class="species-stat__value">${pct(v.precision)}</strong></li>
        <li class="species-stat"><span class="species-stat__label">Alta / mitjana / baixa</span><strong class="species-stat__value">${pct(v.by_confidence?.alta)} / ${pct(v.by_confidence?.mitjana)} / ${pct(v.by_confidence?.baixa)}</strong></li>
      </ul>
      <p class="method-note">
        La precisió baixa reflecteix que molts casos són grups de canvis simultanis en una mateixa via
        que poden ser re-codificacions d’inventari i no substitucions físiques. Per això els casos es
        mostren amb nivell de confiança i no com un recompte tancat.
      </p>`;
    $('repl-validation-method').textContent = v.method || '';
  } else {
    validation.textContent = 'Mostra encara no validada.';
  }
}

function populateSelects() {
  const periods = new Set(cases.map((c) => `${c.from_quarter}>${c.to_quarter}`));
  const periodSelect = $('repl-period') as HTMLSelectElement;
  periodSelect.innerHTML =
    '<option value="">Tots els períodes</option>' +
    [...periods]
      .sort()
      .map(
        (p) =>
          `<option value="${esc(p)}">${esc(quarterLabel(p.split('>')[0]))} → ${esc(quarterLabel(p.split('>')[1]))}</option>`,
      )
      .join('');
  const oldSpecies = [...new Set(cases.map((c) => c.old_species))].sort((a, b) => a.localeCompare(b, 'ca'));
  const newSpecies = [...new Set(cases.map((c) => c.new_species))].sort((a, b) => a.localeCompare(b, 'ca'));
  ($('repl-old-species') as HTMLSelectElement).innerHTML =
    '<option value="">Totes</option>' +
    oldSpecies.map((s) => `<option value="${esc(s)}">${esc(speciesLabel(s))}</option>`).join('');
  ($('repl-new-species') as HTMLSelectElement).innerHTML =
    '<option value="">Totes</option>' +
    newSpecies.map((s) => `<option value="${esc(s)}">${esc(speciesLabel(s))}</option>`).join('');

  const params = new URLSearchParams(location.search);
  if (params.get('període')) periodSelect.value = params.get('període')!;
  const conf = params.get('confiança');
  if (conf) ($('repl-confidence') as HTMLSelectElement).value = conf;
  if (params.get('retirada')) ($('repl-old-species') as HTMLSelectElement).value = params.get('retirada')!;
  if (params.get('nova')) ($('repl-new-species') as HTMLSelectElement).value = params.get('nova')!;
}

function buildMatrix() {
  const oldCounts = new Map<string, number>();
  const newCounts = new Map<string, number>();
  for (const c of filtered) {
    oldCounts.set(c.old_species, (oldCounts.get(c.old_species) ?? 0) + 1);
    newCounts.set(c.new_species, (newCounts.get(c.new_species) ?? 0) + 1);
  }
  const topOld = [...oldCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k]) => k);
  const topNew = [...newCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k]) => k);
  const bucket = (name: string, top: string[]) => (top.includes(name) ? name : 'Altres');
  const cells = new Map<string, number>();
  for (const c of filtered) {
    const key = `${bucket(c.old_species, topOld)}→${bucket(c.new_species, topNew)}`;
    cells.set(key, (cells.get(key) ?? 0) + 1);
  }
  const rows = [...topOld, ...(oldCounts.size > topOld.length ? ['Altres'] : [])];
  const cols = [...topNew, ...(newCounts.size > topNew.length ? ['Altres'] : [])];
  const max = Math.max(1, ...cells.values());
  const container = $('repl-matrix');
  const status = $('repl-matrix-status');
  if (!filtered.length) {
    container.innerHTML = '<p class="control-note">Cap cas amb aquests filtres.</p>';
    if (status) status.textContent = '';
    return;
  }
  const header = cols
    .map((c) => `<th scope="col" title="${esc(speciesLabel(c))}">${esc(speciesLabel(c))}</th>`)
    .join('');
  const body = rows
    .map((r) => {
      const tds = cols
        .map((c) => {
          const count = cells.get(`${r}→${c}`) ?? 0;
          // El verd fosc amb text #1a1a1a no arriba a 4,5:1; el límit de 0,35 manté el contrast AA.
          const alpha = count ? Math.min(0.35, Math.max(0.12, count / max)) : 0;
          return `<td class="replacements__cell${count ? ' is-clickable' : ''}" data-old="${esc(r)}" data-new="${esc(c)}" style="background: rgba(31, 122, 77, ${alpha.toFixed(2)})" title="${esc(speciesLabel(r))} → ${esc(speciesLabel(c))}: ${count}">${count || ''}</td>`;
        })
        .join('');
      return `<tr><th scope="row" title="${esc(speciesLabel(r))}">${esc(speciesLabel(r))}</th>${tds}</tr>`;
    })
    .join('');
  container.innerHTML = `<table class="replacements__matrix"><thead><tr><th>Retirada ↓ / Nova →</th>${header}</tr></thead><tbody>${body}</tbody></table>`;
  if (status) {
    status.textContent = `${filtered.length.toLocaleString('ca-ES')} casos en ${rows.length} files × ${cols.length} columnes; les espècies menys freqüents s’agrupen a «Altres».`;
  }
  container.querySelectorAll<HTMLTableCellElement>('td.is-clickable').forEach((cell) => {
    cell.addEventListener('click', () => {
      const oldName = cell.dataset.old!;
      const newName = cell.dataset.new!;
      if (oldName !== 'Altres') ($('repl-old-species') as HTMLSelectElement).value = oldName;
      if (newName !== 'Altres') ($('repl-new-species') as HTMLSelectElement).value = newName;
      applyFilters();
    });
  });
}

function renderFlows() {
  const container = $('repl-flows');
  const table = $('repl-flows-table');
  const counts = new Map<string, { from: string; to: string; count: number }>();
  for (const c of filtered) {
    const key = `${c.old_species}→${c.new_species}`;
    const entry = counts.get(key) ?? { from: c.old_species, to: c.new_species, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  const flows = [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  if (!flows.length) {
    container.innerHTML = '<p class="control-note">Cap flux amb aquests filtres.</p>';
    table.innerHTML = '';
    return;
  }
  const left = [...new Set(flows.map((f) => f.from))];
  const right = [...new Set(flows.map((f) => f.to))];
  const rowHeight = 30;
  const width = 760;
  const labelWidth = 190;
  const height = Math.max(left.length, right.length) * rowHeight + 20;
  const leftY = new Map(left.map((name, i) => [name, 22 + i * rowHeight]));
  const rightY = new Map(right.map((name, i) => [name, 22 + i * rowHeight]));
  const maxCount = Math.max(...flows.map((f) => f.count));
  const paths = flows
    .map((f) => {
      const y1 = leftY.get(f.from)!;
      const y2 = rightY.get(f.to)!;
      const strokeWidth = 1.5 + (f.count / maxCount) * 9;
      const color = f.from === f.to ? '#1f7a4d' : '#4a6fa5';
      return `<path d="M ${labelWidth + 10} ${y1} C ${width / 2} ${y1}, ${width / 2} ${y2}, ${width - labelWidth - 10} ${y2}" fill="none" stroke="${color}" stroke-width="${strokeWidth.toFixed(1)}" stroke-opacity="0.55"><title>${esc(speciesLabel(f.from))} → ${esc(speciesLabel(f.to))}: ${f.count}</title></path>`;
    })
    .join('');
  const leftLabels = left
    .map(
      (name) =>
        `<text x="${labelWidth}" y="${leftY.get(name)}" text-anchor="end" dominant-baseline="middle" class="replacements__flow-label">${esc(speciesLabel(name).slice(0, 26))}</text>`,
    )
    .join('');
  const rightLabels = right
    .map(
      (name) =>
        `<text x="${width - labelWidth}" y="${rightY.get(name)}" text-anchor="start" dominant-baseline="middle" class="replacements__flow-label">${esc(speciesLabel(name).slice(0, 26))}</text>`,
    )
    .join('');
  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Diagrama de fluxos entre espècies retirades i noves">${paths}${leftLabels}${rightLabels}</svg>`;
  table.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table"><thead><tr><th>Espècie retirada</th><th>Espècie nova</th><th>Casos</th></tr></thead><tbody>${flows
    .map(
      (f) =>
        `<tr><td>${esc(speciesLabel(f.from))}</td><td>${esc(speciesLabel(f.to))}</td><td>${f.count}</td></tr>`,
    )
    .join('')}</tbody></table></div>`;
}

function renderTable() {
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (page >= pages) page = pages - 1;
  const slice = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const table = $('repl-table');
  if (!slice.length) {
    table.innerHTML = '<p class="control-note">Cap cas amb aquests filtres.</p>';
  } else {
    table.innerHTML = `<div class="timeline-table-wrap"><table class="timeline-table replacements__table">
      <thead><tr><th>Quarters</th><th>Espècie retirada</th><th>Espècie nova</th><th>Dist.</th><th>Retard</th><th>Confiança</th><th>Adreça</th><th>Marcadors</th></tr></thead>
      <tbody>${slice
        .map(
          (c) =>
            `<tr><td>${esc(quarterLabel(c.from_quarter))} → ${esc(quarterLabel(c.to_quarter))}</td><td>${esc(speciesLabel(c.old_species))}</td><td>${esc(speciesLabel(c.new_species))}</td><td>${c.distance_m} m</td><td>${c.delay_quarters} trim.</td><td>${esc(CONFIDENCE_LABELS[c.confidence] ?? c.confidence)}</td><td>${esc(c.new_address || c.old_address || '—')}</td><td>${esc(c.flags.map((f) => FLAG_LABELS[f] ?? f).join(', ') || '—')}</td></tr>`,
        )
        .join('')}</tbody></table></div>`;
  }
  $('repl-page-info').textContent = `Pàgina ${page + 1} de ${pages} · ${filtered.length} casos`;
  ($('repl-prev') as HTMLButtonElement).disabled = page === 0;
  ($('repl-next') as HTMLButtonElement).disabled = page >= pages - 1;
}

async function initMap() {
  const el = $('repl-map');
  if (!el) return;
  try {
    const [maplibregl, response] = await Promise.all([
      import('maplibre-gl'),
      fetch(MAP_CONFIG.basemapStyleUrl),
    ]);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    maplibregl.setWorkerUrl(maplibreWorkerUrl);
    const style = removePlaceLayers(await response.json());
    map = new maplibregl.Map({
      container: el,
      style,
      center: MAP_CONFIG.center,
      zoom: 11.5,
      minZoom: MAP_CONFIG.minZoomFloor,
      maxZoom: MAP_CONFIG.maxZoom,
      bounds: MAP_CONFIG.bounds,
      maxBounds: MAP_CONFIG.maxBounds,
      fitBoundsOptions: { padding: 20 },
      ...mapPerformanceOptions(),
    });
    map.on('load', () => {
      map!.addSource('substitutions', { type: 'geojson', data: emptyFC() });
      map!.addLayer({
        id: 'substitutions-points',
        type: 'circle',
        source: 'substitutions',
        paint: {
          'circle-color': [
            'match',
            ['get', 'confidence'],
            'alta',
            CONFIDENCE_COLORS.alta,
            'mitjana',
            CONFIDENCE_COLORS.mitjana,
            CONFIDENCE_COLORS.baixa,
          ],
          'circle-radius': 5,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1,
        },
      });
      map!.on('click', 'substitutions-points', (event) => {
        const feature = event.features?.[0];
        if (!feature) return;
        const p = feature.properties as any;
        popup?.remove();
        popup = new maplibregl.Popup({ offset: 8 })
          .setLngLat((feature.geometry as GeoJSON.Point).coordinates as [number, number])
          .setHTML(
            `<strong>${esc(speciesLabel(p.old_species))} → ${esc(speciesLabel(p.new_species))}</strong><br>` +
              `${esc(quarterLabel(p.from_quarter))} → ${esc(quarterLabel(p.to_quarter))}<br>` +
              `${p.distance_m} m · ${p.delay_quarters} trim. · confiança ${esc(CONFIDENCE_LABELS[p.confidence] ?? p.confidence)}<br>` +
              `${esc(p.new_address || p.old_address || '')}`,
          )
          .addTo(map!);
      });
      map!.on('mouseenter', 'substitutions-points', () => (map!.getCanvas().style.cursor = 'pointer'));
      map!.on('mouseleave', 'substitutions-points', () => (map!.getCanvas().style.cursor = ''));
      $('repl-map-status').hidden = true;
      renderMap();
    });
  } catch (error) {
    $('repl-map-status').textContent = 'No s’ha pogut carregar el mapa.';
  }
}

function emptyFC(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function renderMap() {
  if (!map || !map.isStyleLoaded()) return;
  popup?.remove();
  popup = null;
  const source = map.getSource('substitutions') as GeoJSONSource | undefined;
  if (!source) return;
  source.setData({
    type: 'FeatureCollection',
    features: filtered
      .filter(
        (c): c is CaseItem & { lat: number; lon: number } =>
          typeof c.lat === 'number' &&
          Number.isFinite(c.lat) &&
          typeof c.lon === 'number' &&
          Number.isFinite(c.lon),
      )
      .map((c) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
        properties: {
          id: c.id,
          old_species: c.old_species,
          new_species: c.new_species,
          from_quarter: c.from_quarter,
          to_quarter: c.to_quarter,
          confidence: c.confidence,
          distance_m: c.distance_m,
          delay_quarters: c.delay_quarters,
          old_address: c.old_address,
          new_address: c.new_address,
        },
      })),
  });
}

async function init() {
  try {
    const [aggregate, caseFile] = await Promise.all([
      loadJson<ReplacementsData>('replacements.json'),
      loadJson<{ cases: CaseItem[] }>('replacement_cases.json'),
    ]);
    data = aggregate;
    cases = caseFile.cases;
    populateSelects();
    renderSummary();
    (['repl-period', 'repl-confidence', 'repl-old-species', 'repl-new-species'] as const).forEach((id) => {
      $(id).addEventListener('change', () => applyFilters());
    });
    $('repl-prev').addEventListener('click', () => {
      if (page > 0) {
        page -= 1;
        renderTable();
      }
    });
    $('repl-next').addEventListener('click', () => {
      page += 1;
      renderTable();
    });
    applyFilters();
    if (!mapScheduled) {
      mapScheduled = true;
      whenNearViewport($('repl-map'), () => void initMap());
    }
  } catch (error) {
    console.error(error);
    $('repl-headline').textContent = 'No s’han pogut carregar les dades de substitucions.';
    $('repl-status').hidden = false;
    $('repl-status').textContent = 'Torna-ho a provar més tard.';
  }
}

init();
