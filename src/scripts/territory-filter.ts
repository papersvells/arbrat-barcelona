import { loadJson } from './data-store';
import { setTerritorySelection } from './territory-store';

interface DistrictOption {
  codi: string;
  nom: string;
}

interface BarriOption {
  codi: string;
  nom: string;
  codi_districte: string;
  nom_districte: string;
}

interface TerritoryCatalog {
  districtes: DistrictOption[];
  barris: BarriOption[];
}

const DEFAULT_NOTE = 'Filtre territorial per a la distribució, les tendències, el rànquing i el timeline';

async function initTerritoryFilter() {
  const root = document.getElementById('territory-filter');
  const districtSelect = document.getElementById('territory-district') as HTMLSelectElement | null;
  const barriSelect = document.getElementById('territory-barri') as HTMLSelectElement | null;
  const resetButton = document.getElementById('territory-reset') as HTMLButtonElement | null;
  const note = document.getElementById('territory-note');
  if (!root || !districtSelect || !barriSelect) return;

  let catalog: TerritoryCatalog | null = null;
  let loading = false;
  let loaded = false;

  const setNote = (message: string) => {
    if (note) note.textContent = message;
  };

  const barriByCode = () => new Map((catalog?.barris ?? []).map((item) => [item.codi, item]));
  const districtByCode = () =>
    new Map((catalog?.districtes ?? []).map((item) => [item.codi, item]));

  const updateNote = () => {
    const districtCode = districtSelect.value;
    const barriCode = barriSelect.value;
    if (!catalog || (!districtCode && !barriCode)) {
      setNote(DEFAULT_NOTE);
      if (resetButton) resetButton.hidden = true;
      return;
    }
    if (barriCode) {
      const barri = barriByCode().get(barriCode);
      if (barri) {
        setNote(`Territori: ${barri.nom} (${barri.nom_districte})`);
        if (resetButton) resetButton.hidden = false;
        return;
      }
    }
    const district = districtByCode().get(districtCode);
    setNote(district ? `Districte: ${district.nom}` : DEFAULT_NOTE);
    if (resetButton) resetButton.hidden = !district;
  };

  const populateBarris = () => {
    if (!catalog) return;
    const districtCode = districtSelect.value;
    const currentBarri = barriSelect.value;
    const barris = districtCode
      ? catalog.barris.filter((item) => item.codi_districte === districtCode)
      : catalog.barris;
    barriSelect.replaceChildren();
    const all = document.createElement('option');
    all.value = '';
    all.textContent = districtCode ? 'Tots els barris del districte' : 'Tots els barris';
    barriSelect.appendChild(all);
    if (districtCode) {
      for (const barri of barris) {
        const option = document.createElement('option');
        option.value = barri.codi;
        option.textContent = barri.nom;
        barriSelect.appendChild(option);
      }
    } else {
      const groups = new Map<string, HTMLOptGroupElement>();
      for (const barri of barris) {
        let group = groups.get(barri.codi_districte);
        if (!group) {
          group = document.createElement('optgroup');
          group.label = barri.nom_districte;
          groups.set(barri.codi_districte, group);
        }
        const option = document.createElement('option');
        option.value = barri.codi;
        option.textContent = barri.nom;
        group.appendChild(option);
      }
      for (const group of groups.values()) barriSelect.appendChild(group);
    }
    if (currentBarri && barris.some((item) => item.codi === currentBarri)) {
      barriSelect.value = currentBarri;
    } else if (districtCode && currentBarri) {
      barriSelect.value = '';
    }
  };

  const populateDistricts = () => {
    if (!catalog) return;
    const current = districtSelect.value;
    districtSelect.replaceChildren();
    const all = document.createElement('option');
    all.value = '';
    all.textContent = 'Tots els districtes';
    districtSelect.appendChild(all);
    for (const district of catalog.districtes) {
      const option = document.createElement('option');
      option.value = district.codi;
      option.textContent = district.nom;
      districtSelect.appendChild(option);
    }
    if (catalog.districtes.some((item) => item.codi === current)) {
      districtSelect.value = current;
    }
    populateBarris();
  };

  const ensureLoaded = async () => {
    if (loaded || loading) return;
    loading = true;
    setNote('Carregant territoris…');
    try {
      catalog = await loadJson<TerritoryCatalog>('territories.json');
      loaded = true;
      populateDistricts();
      updateNote();
    } catch (error) {
      console.error(error);
      setNote('No s’han pogut carregar els territoris. Torna-ho a provar més tard.');
    } finally {
      loading = false;
    }
  };

  const applySelection = () => {
    const districtCode = districtSelect.value;
    const barriCode = barriSelect.value;
    setTerritorySelection({ codiDistricte: districtCode, codiBarri: barriCode });
    updateNote();
  };

  districtSelect.addEventListener('focus', () => void ensureLoaded());
  districtSelect.addEventListener('pointerdown', () => void ensureLoaded());
  barriSelect.addEventListener('focus', () => void ensureLoaded());
  barriSelect.addEventListener('pointerdown', () => void ensureLoaded());

  districtSelect.addEventListener('change', () => {
    populateBarris();
    applySelection();
  });
  barriSelect.addEventListener('change', () => {
    if (barriSelect.value && catalog) {
      const barri = barriByCode().get(barriSelect.value);
      if (barri && districtSelect.value !== barri.codi_districte) {
        districtSelect.value = barri.codi_districte;
        populateBarris();
        barriSelect.value = barri.codi;
      }
    }
    applySelection();
  });
  resetButton?.addEventListener('click', () => {
    districtSelect.value = '';
    if (catalog) populateBarris();
    barriSelect.value = '';
    applySelection();
  });

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          void ensureLoaded();
        }
      },
      { rootMargin: '300px 0px' },
    );
    observer.observe(root);
  } else {
    void ensureLoaded();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => void initTerritoryFilter());
} else {
  void initTerritoryFilter();
}
