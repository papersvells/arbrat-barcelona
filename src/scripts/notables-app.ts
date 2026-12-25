import { prefersReducedMotion } from './format';
import type { Map as MapLibreMap } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { loadJson } from './data-store';
import { MAP_CONFIG, mapBaseOptions } from '../config/map';
import { removePlaceLayers } from '../config/basemap';
import { whenNearViewport } from './lazy';

interface Photo {
  url: string;
  thumb?: string;
  autor?: string;
  llicencia?: string;
  origen?: string;
  origen_detall?: string | null;
  url_origen?: string;
}

interface Source {
  nom: string;
  url?: string | null;
  llicencia?: string | null;
}

interface NotableTreeSummary {
  id: string;
  nom: string;
  cientific: string;
  catala: string;
  lat: number;
  lon: number;
  adreca: string;
  barri: string;
  districte: string;
  proteccio: string;
  font_principal: string;
  fotos: Photo[];
}

interface NotableTree extends NotableTreeSummary {
  tipus: string;
  unitats: number | null;
  any_estimat: number | null;
  any_font: string;
  descripcio: string;
  fonts: Source[];
  codi_inventari: string;
  catalog_number: string | null;
  catalog_year: number | null;
  dimensions: Record<string, number> | null;
  codi_proteccio?: string | null;
  inventari?: {
    catalogacio?: string | null;
    categoria?: string | null;
    data_plantacio?: string | null;
    tipus_reg?: string | null;
    tipus_aigua?: string | null;
  };
}

interface NotableData {
  meta: {
    counts: Record<string, unknown>;
    note: string;
  };
  trees: NotableTreeSummary[];
}

const PAGE_SIZE = 48;
const SOURCE_LABELS: Record<string, string> = {
  municipal: 'Fitxa municipal',
  wiki: 'Viquipèdia',
  inventari: 'Inventari viari',
};

function text(value: unknown): string {
  return value == null ? '' : String(value).trim();
}

function normalize(value: unknown): string {
  return text(value)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function speciesLine(tree: NotableTreeSummary): string {
  const parts = [tree.catala, tree.cientific].filter(Boolean);
  if (parts.length === 2 && normalize(parts[0]) === normalize(parts[1])) return parts[0];
  return parts.join(' · ');
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  content?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function link(href: string, label: string, className?: string): HTMLElement {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return el('span', className, label);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return el('span', className, label);
  }
  const anchor = el('a', className, label);
  anchor.href = url.href;
  anchor.target = '_blank';
  anchor.rel = 'noreferrer';
  anchor.title = 'S’obre en una pestanya nova';
  return anchor;
}

function readHashId(): string {
  const raw = window.location.hash.slice(1);
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return '';
  }
}

async function initNotablesPage() {
  const list = document.getElementById('notables-list');
  const status = document.getElementById('notables-status');
  const detail = document.getElementById('notable-detail');
  const searchInput = document.getElementById('notables-search') as HTMLInputElement | null;
  const districtSelect = document.getElementById('notables-district') as HTMLSelectElement | null;
  const protectionSelect = document.getElementById('notables-protection') as HTMLSelectElement | null;
  const sourceSelect = document.getElementById('notables-source') as HTMLSelectElement | null;
  const resetButton = document.getElementById('notables-reset');
  const moreButton = document.getElementById('notables-more') as HTMLButtonElement | null;
  if (!list || !status) return;

  let trees: NotableTreeSummary[] = [];
  let filtered: NotableTreeSummary[] = [];
  let searchHaystack = new Map<string, string>();
  let shown = 0;
  let activeId = '';
  let notablesMap: MapLibreMap | null = null;
  let notablesMapLoaded = false;
  let mapScheduled = false;
  let selectedSource: any = null;
  const detailCache = new Map<string, NotableTree>();
  const detailRequests = new Map<string, Promise<NotableTree | null>>();

  const loadTreeDetail = (id: string): Promise<NotableTree | null> => {
    const cached = detailCache.get(id);
    if (cached) return Promise.resolve(cached);
    const pending = detailRequests.get(id);
    if (pending) return pending;
    const request = loadJson<NotableTree>(`notable_trees/${encodeURIComponent(id)}.json`)
      .then((tree) => {
        detailCache.set(id, tree);
        return tree;
      })
      .catch((error) => {
        console.error(error);
        detailRequests.delete(id);
        return null;
      });
    detailRequests.set(id, request);
    return request;
  };

  const selectedFC = (tree: NotableTreeSummary | NotableTree | null): GeoJSON.FeatureCollection =>
    tree && Number.isFinite(tree.lat) && Number.isFinite(tree.lon)
      ? {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [tree.lon, tree.lat] },
              properties: { id: tree.id },
            },
          ],
        }
      : { type: 'FeatureCollection', features: [] };

  const updateSelectedOnMap = (tree: NotableTreeSummary | NotableTree | null) => {
    if (selectedSource) selectedSource.setData(selectedFC(tree));
  };

  const focusTreeOnMap = (tree: NotableTreeSummary | NotableTree) => {
    if (!notablesMap || !Number.isFinite(tree.lat) || !Number.isFinite(tree.lon)) return;
    const go = () => {
      const reduced = prefersReducedMotion();
      notablesMap?.flyTo({
        center: [tree.lon, tree.lat],
        zoom: 16,
        duration: reduced ? 0 : 700,
        essential: !reduced,
      });
    };
    if (notablesMapLoaded) go();
    else notablesMap.once('load', go);
  };

  const setStatus = (message: string) => {
    status.textContent = message;
  };

  const closeDetail = (updateHistory = true) => {
    if (!detail) return;
    detail.hidden = true;
    activeId = '';
    list.querySelectorAll('.notable-card.is-active').forEach((node) =>
      node.classList.remove('is-active'),
    );
    updateSelectedOnMap(null);
    if (updateHistory) {
      const url = new URL(window.location.href);
      url.hash = '';
      history.replaceState(null, '', url);
    }
  };

  const treeIllustration = (className: string): HTMLElement => {
    const node = el('span', className);
    node.innerHTML =
      '<svg viewBox="0 0 160 120" aria-hidden="true" focusable="false">' +
      '<path d="M80 108V72M80 82 60 62M80 78l19-22M80 66V44" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M80 20c-16-10-35-3-39 11-13 2-21 12-19 24-8 9-4 22 7 27 2 10 12 15 22 12 7 9 21 9 29 1 8 8 22 8 29-1 10 3 20-2 22-12 11-5 15-18 7-27 2-12-6-22-19-24-4-14-23-21-39-11Z" fill="currentColor" fill-opacity=".12" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M66 94c-5-3-9-7-10-12M94 95c5-2 9-6 10-11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
      '</svg>';
    return node;
  };

  const photoNode = (
    photo: Photo,
    alt: string,
    fallbackClass = 'notable-tree-placeholder',
  ): HTMLImageElement | null => {
    const source = text(photo.thumb) || text(photo.url);
    if (!source) return null;
    const img = document.createElement('img');
    img.src = source;
    img.alt = alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener(
      'error',
      () => {
        const placeholder = treeIllustration(fallbackClass);
        placeholder.setAttribute('role', 'img');
        placeholder.setAttribute('aria-label', 'Il·lustració esquemàtica d’una alzina');
        img.replaceWith(placeholder);
      },
      { once: true },
    );
    return img;
  };

  const renderCard = (tree: NotableTreeSummary): HTMLLIElement => {
    const item = el('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'notable-card';
    button.dataset.id = tree.id;
    if (tree.id === activeId) button.classList.add('is-active');

    const photo = tree.fotos?.[0];
    const img = photo ? photoNode(photo, tree.nom, 'notable-card__placeholder') : null;
    if (img) {
      img.className = 'notable-card__photo';
      button.appendChild(img);
    } else {
      const placeholder = treeIllustration('notable-card__placeholder');
      placeholder.setAttribute('aria-hidden', 'true');
      button.appendChild(placeholder);
    }

    const body = el('span', 'notable-card__body');
    body.appendChild(el('span', 'notable-card__name', tree.nom));
    const species = speciesLine(tree);
    if (species) body.appendChild(el('span', 'notable-card__species', species));
    const metaParts = [tree.barri, tree.districte].filter(Boolean);
    if (metaParts.length) body.appendChild(el('span', 'notable-card__meta', metaParts.join(' · ')));
    const tags = el('span', 'notable-card__tags');
    for (const label of [tree.proteccio, SOURCE_LABELS[tree.font_principal] || tree.font_principal]) {
      if (label) tags.appendChild(el('span', 'notable-tag', label));
    }
    body.appendChild(tags);
    button.appendChild(body);

    button.addEventListener('click', () => void openDetail(tree.id, true));
    item.appendChild(button);
    return item;
  };

  const renderList = (reset = false) => {
    if (reset) {
      list.replaceChildren();
      shown = 0;
    }
    const slice = filtered.slice(shown, shown + PAGE_SIZE);
    for (const tree of slice) list.appendChild(renderCard(tree));
    shown += slice.length;
    if (moreButton) {
      moreButton.hidden = shown >= filtered.length;
      moreButton.textContent = `Mostra’n més (${filtered.length - shown})`;
    }
    if (!filtered.length) {
      setStatus('Cap arbre notable coincideix amb els filtres.');
    } else if (shown >= filtered.length) {
      setStatus(
        `${filtered.length} ${filtered.length === 1 ? 'arbre notable' : 'arbres notables'} ${filtered.length === 1 ? 'mostrat' : 'mostrats'} de ${trees.length}.`,
      );
    } else {
      setStatus(
        `Es mostren ${shown} de ${filtered.length} resultats (${trees.length} en total).`,
      );
    }
  };

  const addFact = (dl: HTMLDListElement, term: string, value: string) => {
    if (!value) return;
    const row = el('div', 'fact-list__row');
    row.appendChild(el('dt', 'fact-list__term', term));
    row.appendChild(el('dd', undefined, value));
    dl.appendChild(row);
  };

  const renderDetail = (tree: NotableTree) => {
    if (!detail) return;
    detail.replaceChildren();
    detail.hidden = false;

    const header = el('header', 'notable-detail__header');
    const close = el('button', 'button notable-detail__close', 'Tanca');
    close.type = 'button';
    close.addEventListener('click', () => closeDetail());
    header.appendChild(close);
    header.appendChild(el('p', 'section-label', 'Fitxa d’arbre notable'));
    header.appendChild(el('h2', 'notable-detail__name', tree.nom));
    const species = speciesLine(tree);
    if (species) header.appendChild(el('p', 'notable-detail__species', species));
    detail.appendChild(header);

    const heroPhoto = tree.fotos?.[0];
    if (heroPhoto) {
      const figure = el('figure', 'notable-figure');
      const img = photoNode(heroPhoto, tree.nom, 'notable-figure__placeholder');
      if (img) figure.appendChild(img);
      const caption = el('figcaption', 'notable-figure__caption');
      const attribution = [heroPhoto.autor, heroPhoto.llicencia].filter(Boolean).join(' · ');
      if (attribution) caption.appendChild(document.createTextNode(attribution + ' '));
      if (heroPhoto.url_origen) {
        caption.appendChild(link(heroPhoto.url_origen, `Veure la imatge a ${heroPhoto.origen || 'la font'}`));
      }
      figure.appendChild(caption);
      detail.appendChild(figure);
    } else {
      const figure = el('figure', 'notable-figure');
      const placeholder = treeIllustration('notable-figure__placeholder');
      placeholder.setAttribute('role', 'img');
      placeholder.setAttribute('aria-label', 'Il·lustració esquemàtica d’una alzina');
      figure.appendChild(placeholder);
      detail.appendChild(figure);
    }

    if (tree.descripcio) {
      const description = el('div', 'notable-detail__description');
      for (const paragraph of tree.descripcio.split(/\n\s*\n/)) {
        if (paragraph.trim()) description.appendChild(el('p', undefined, paragraph.trim()));
      }
      detail.appendChild(description);
    }

    const facts = el('dl', 'fact-list notable-facts');
    addFact(facts, 'Adreça', [tree.adreca, tree.barri, tree.districte].filter(Boolean).join(' · '));
    if (tree.any_estimat) {
      addFact(facts, 'Any estimat de naixement', `${tree.any_estimat} (${tree.any_font || 'font no indicada'})`);
    } else if (tree.any_font) {
      addFact(facts, 'Any de naixement', tree.any_font);
    }
    addFact(facts, 'Protecció', tree.proteccio);
    if (tree.codi_proteccio) addFact(facts, 'Codi de protecció', tree.codi_proteccio);
    if (tree.unitats && tree.unitats > 1) addFact(facts, 'Unitats', String(tree.unitats));
    if (tree.dimensions) {
      const labels: Record<string, string> = {
        alcada: 'alçària',
        volta_cano: 'volta de canó',
        capcada: 'capçada',
      };
      const dims = Object.entries(tree.dimensions)
        .filter(([, value]) => Number.isFinite(value))
        .map(([key, value]) => `${labels[key] || key} ${value} m`);
      if (dims.length) addFact(facts, 'Dimensions', dims.join(' · '));
    }
    if (tree.codi_inventari) addFact(facts, 'Codi a l’inventari viari', tree.codi_inventari);
    if (tree.catalog_number) addFact(facts, 'Número de catàleg', tree.catalog_number);
    if (tree.catalog_year) addFact(facts, 'Any de catalogació', String(tree.catalog_year));
    const inv = tree.inventari;
    if (inv?.categoria) addFact(facts, 'Categoria a l’inventari', inv.categoria);
    if (inv?.data_plantacio) addFact(facts, 'Data de plantació declarada', inv.data_plantacio);
    if (Number.isFinite(tree.lat) && Number.isFinite(tree.lon)) {
      addFact(facts, 'Coordenades', `${tree.lat.toFixed(6)}, ${tree.lon.toFixed(6)}`);
    }
    detail.appendChild(facts);

    if (tree.fotos?.length > 1) {
      const gallery = el('div', 'notable-gallery');
      for (const photo of tree.fotos.slice(1)) {
        const img = photoNode(photo, `${tree.nom} (foto)`, 'notable-gallery__placeholder');
        if (img) gallery.appendChild(img);
      }
      if (gallery.childElementCount) detail.appendChild(gallery);
    }

    if (tree.fonts?.length) {
      const sourcesBlock = el('div', 'notable-sources');
      sourcesBlock.appendChild(el('h3', 'notable-sources__title', 'Fonts'));
      const sourceList = el('ul');
      for (const source of tree.fonts) {
        const li = el('li');
        if (source.url) {
          li.appendChild(link(source.url, source.nom));
        } else {
          li.appendChild(document.createTextNode(source.nom));
        }
        if (source.llicencia) li.appendChild(document.createTextNode(` (${source.llicencia})`));
        sourceList.appendChild(li);
      }
      sourcesBlock.appendChild(sourceList);
      detail.appendChild(sourcesBlock);
    }

    const actions = el('p', 'notable-detail__actions');
    const mapLink = el('a', 'button', 'Veure al mapa');
    mapLink.href = '#notables-map';
    mapLink.addEventListener('click', (event) => {
      event.preventDefault();
      document.getElementById('notables-map')?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'center',
      });
      focusTreeOnMap(tree);
    });
    actions.appendChild(mapLink);
    detail.appendChild(actions);
  };

  const openDetail = async (id: string, scroll: boolean, push = true) => {
    const summary = trees.find((item) => item.id === id);
    if (!summary || !detail) return;
    activeId = id;
    updateSelectedOnMap(summary);
    if (push) {
      const hash = `#${encodeURIComponent(id)}`;
      if (window.location.hash !== hash) history.pushState(null, '', hash);
    }
    list.querySelectorAll<HTMLButtonElement>('.notable-card').forEach((card) => {
      card.classList.toggle('is-active', card.dataset.id === id);
    });
    const tree = await loadTreeDetail(id);
    if (!tree || activeId !== id) {
      if (!tree && activeId === id) {
        setStatus('No s’ha pogut carregar la fitxa de l’arbre. Torna-ho a provar més tard.');
      }
      return;
    }
    renderDetail(tree);
    updateSelectedOnMap(tree);
    if (scroll) {
      const isNarrow = window.matchMedia('(max-width: 63.999rem)').matches;
      detail.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: isNarrow ? 'start' : 'nearest',
      });
    }
  };

  const initNotablesMap = async () => {
    const container = document.getElementById('notables-map');
    const mapStatus = document.getElementById('notables-map-status');
    if (!container || mapScheduled) return;
    mapScheduled = true;
    try {
      const [maplibregl, response] = await Promise.all([
        import('maplibre-gl'),
        fetch(MAP_CONFIG.basemapStyleUrl, { headers: { Accept: 'application/json' } }),
      ]);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      maplibregl.setWorkerUrl(maplibreWorkerUrl);
      const style = removePlaceLayers(await response.json());
      const map = new maplibregl.Map({
        container,
        style,
        ...mapBaseOptions({
          maxZoom: 17,
          fitBoundsOptions: { padding: 20, maxZoom: 11.5 },
        }),
      });
      notablesMap = map;
      map.touchZoomRotate.disableRotation();
      map.addControl(
        new maplibregl.NavigationControl({ showCompass: false, visualizePitch: false }),
        'top-right',
      );
      map.on('load', () => {
        const fc: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: trees
            .filter((tree) => Number.isFinite(tree.lat) && Number.isFinite(tree.lon))
            .map((tree) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [tree.lon, tree.lat] },
              properties: { id: tree.id, nom: tree.nom },
            })),
        };
        map.addSource('notable-points', { type: 'geojson', data: fc });
        map.addSource('notable-selected', {
          type: 'geojson',
          data: selectedFC(trees.find((tree) => tree.id === activeId) || null),
        });
        map.addLayer({
          id: 'notable-points',
          type: 'circle',
          source: 'notable-points',
          paint: {
            'circle-color': '#1a1a1a',
            'circle-opacity': 0.9,
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 14, 6, 17, 8],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1.5,
          },
        });
        map.addLayer({
          id: 'notable-selected',
          type: 'circle',
          source: 'notable-selected',
          paint: {
            'circle-color': '#ffffff',
            'circle-radius': 8,
            'circle-stroke-color': '#1a1a1a',
            'circle-stroke-width': 3,
          },
        });
        selectedSource = map.getSource('notable-selected');
        map.on('click', 'notable-points', (event) => {
          const id = text(event.features?.[0]?.properties?.id);
          if (id) void openDetail(id, true);
        });
        map.on('mouseenter', 'notable-points', () => {
          map.getCanvas().style.cursor = 'pointer';
        });
        map.on('mouseleave', 'notable-points', () => {
          map.getCanvas().style.cursor = '';
        });
        notablesMapLoaded = true;
        if (mapStatus) mapStatus.hidden = true;
      });
      map.on('error', (event) => console.error('MapLibre error:', event.error));
    } catch (error) {
      console.error(error);
      if (mapStatus) mapStatus.textContent = 'No s’ha pogut carregar el mapa.';
    }
  };

  const applyFilters = () => {
    const query = normalize(searchInput?.value || '');
    const district = districtSelect?.value || '';
    const protection = protectionSelect?.value || '';
    const source = sourceSelect?.value || '';
    const tokens = query.split(/\s+/).filter(Boolean);
    filtered = trees.filter((tree) => {
      if (district && tree.districte !== district) return false;
      if (protection && tree.proteccio !== protection) return false;
      if (source && tree.font_principal !== source) return false;
      if (!tokens.length) return true;
      const haystack = searchHaystack.get(tree.id) ?? '';
      return tokens.every((token) => haystack.includes(token));
    });
    renderList(true);
  };

  const fillSelect = (select: HTMLSelectElement | null, values: string[]) => {
    if (!select) return;
    for (const value of values) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      select.appendChild(option);
    }
  };

  let filterTimer: number | undefined;
  const scheduleFilters = () => {
    window.clearTimeout(filterTimer);
    filterTimer = window.setTimeout(applyFilters, 150);
  };
  searchInput?.addEventListener('input', scheduleFilters);
  districtSelect?.addEventListener('change', applyFilters);
  protectionSelect?.addEventListener('change', applyFilters);
  sourceSelect?.addEventListener('change', applyFilters);
  resetButton?.addEventListener('click', () => {
    window.clearTimeout(filterTimer);
    if (searchInput) searchInput.value = '';
    if (districtSelect) districtSelect.value = '';
    if (protectionSelect) protectionSelect.value = '';
    if (sourceSelect) sourceSelect.value = '';
    applyFilters();
  });
  moreButton?.addEventListener('click', () => renderList(false));

  const syncDetailFromLocation = () => {
    const id = readHashId();
    if (id && trees.some((item) => item.id === id)) {
      void openDetail(id, false, false);
    } else {
      closeDetail(false);
    }
  };
  window.addEventListener('popstate', syncDetailFromLocation);
  window.addEventListener('hashchange', syncDetailFromLocation);

  try {
    const data = await loadJson<NotableData>('notable_trees_index.json');
    trees = data.trees || [];
    searchHaystack = new Map(
      trees.map((tree) => [
        tree.id,
        normalize(
          [tree.nom, tree.cientific, tree.catala, tree.adreca, tree.barri, tree.districte].join(' '),
        ),
      ]),
    );
    const districts = [...new Set(trees.map((tree) => tree.districte).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'ca'),
    );
    const protections = [...new Set(trees.map((tree) => tree.proteccio).filter(Boolean))].sort(
      (a, b) => a.localeCompare(b, 'ca'),
    );
    fillSelect(districtSelect, districts);
    fillSelect(protectionSelect, protections);
    filtered = trees;
    const requestedSpecies = new URLSearchParams(window.location.search).get('especie');
    if (requestedSpecies && searchInput) {
      searchInput.value = requestedSpecies;
      applyFilters();
    } else {
      renderList(true);
    }
    const initialId = readHashId();
    if (initialId) void openDetail(initialId, false, false);
  } catch (error) {
    console.error(error);
    setStatus('No s’han pogut carregar els arbres notables. Torna-ho a provar més tard.');
  }
  whenNearViewport(document.getElementById('notables-map'), () => void initNotablesMap());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void initNotablesPage());
} else {
  void initNotablesPage();
}
