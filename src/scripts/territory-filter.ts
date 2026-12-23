import {
  getTerritoryData,
  loadTerritoryData,
  setTerritorySelection,
  type TerritoryData,
} from './territory-store';

const DEFAULT_NOTE = 'Filtre territorial per a la distribució, les tendències, el rànquing i el timeline';

async function initTerritoryFilter() {
  const root = document.getElementById('territory-filter');
  const districtSelect = document.getElementById('territory-district') as HTMLSelectElement | null;
  const barriSelect = document.getElementById('territory-barri') as HTMLSelectElement | null;
  const resetButton = document.getElementById('territory-reset') as HTMLButtonElement | null;
  const note = document.getElementById('territory-note');
  if (!root || !districtSelect || !barriSelect) return;

  let territoryData: TerritoryData | null = getTerritoryData();
  let loading = false;
  let loaded = Boolean(territoryData);

  const setNote = (message: string) => {
    if (note) note.textContent = message;
  };

  const updateNote = () => {
    const districtCode = districtSelect.value;
    const barriCode = barriSelect.value;
    if (!territoryData || (!districtCode && !barriCode)) {
      setNote(DEFAULT_NOTE);
      if (resetButton) resetButton.hidden = true;
      return;
    }
    if (barriCode) {
      const barri = territoryData.getBarri(barriCode);
      if (barri) {
        setNote(`Territori: ${barri.name} (${barri.districtName})`);
        if (resetButton) resetButton.hidden = false;
        return;
      }
    }
    const district = territoryData.listDistricts().find((item) => item.code === districtCode);
    setNote(district ? `Districte: ${district.name}` : DEFAULT_NOTE);
    if (resetButton) resetButton.hidden = !district;
  };

  const populateBarris = () => {
    if (!territoryData) return;
    const districtCode = districtSelect.value;
    const currentBarri = barriSelect.value;
    const barris = territoryData.listBarris(districtCode || undefined);
    barriSelect.replaceChildren();
    const all = document.createElement('option');
    all.value = '';
    all.textContent = districtCode ? 'Tots els barris del districte' : 'Tots els barris';
    barriSelect.appendChild(all);
    if (districtCode) {
      for (const barri of barris) {
        const option = document.createElement('option');
        option.value = barri.code;
        option.textContent = barri.name;
        barriSelect.appendChild(option);
      }
    } else {
      const groups = new Map<string, HTMLOptGroupElement>();
      for (const barri of barris) {
        let group = groups.get(barri.districtCode);
        if (!group) {
          group = document.createElement('optgroup');
          group.label = barri.districtName;
          groups.set(barri.districtCode, group);
        }
        const option = document.createElement('option');
        option.value = barri.code;
        option.textContent = barri.name;
        group.appendChild(option);
      }
      for (const group of groups.values()) barriSelect.appendChild(group);
    }
    if (currentBarri && barris.some((barri) => barri.code === currentBarri)) {
      barriSelect.value = currentBarri;
    } else if (districtCode && currentBarri) {
      barriSelect.value = '';
    }
  };

  const populateDistricts = () => {
    if (!territoryData) return;
    const current = districtSelect.value;
    districtSelect.replaceChildren();
    const all = document.createElement('option');
    all.value = '';
    all.textContent = 'Tots els districtes';
    districtSelect.appendChild(all);
    for (const district of territoryData.listDistricts()) {
      const option = document.createElement('option');
      option.value = district.code;
      option.textContent = district.name;
      districtSelect.appendChild(option);
    }
    if (territoryData.listDistricts().some((district) => district.code === current)) {
      districtSelect.value = current;
    }
    populateBarris();
  };

  const ensureLoaded = async () => {
    if (loaded || loading) return;
    loading = true;
    setNote('Carregant dades territorials…');
    try {
      territoryData = await loadTerritoryData();
      loaded = true;
      populateDistricts();
      updateNote();
    } catch (error) {
      console.error(error);
      setNote('No s’han pogut carregar les dades territorials. Torna-ho a provar més tard.');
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
    if (barriSelect.value && territoryData) {
      const barri = territoryData.getBarri(barriSelect.value);
      if (barri && districtSelect.value !== barri.districtCode) {
        districtSelect.value = barri.districtCode;
        populateBarris();
        barriSelect.value = barri.code;
      }
    }
    applySelection();
  });
  resetButton?.addEventListener('click', () => {
    districtSelect.value = '';
    if (territoryData) populateBarris();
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
      { rootMargin: '200px' },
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
