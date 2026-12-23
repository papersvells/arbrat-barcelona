import { dataUrl } from '../config/paths';

export type TerritoryScope = 'viari' | 'zona' | 'parcs' | 'total';
export type Value = number | null;

export interface TerritorySelection {
  codiDistricte: string;
  codiBarri: string;
}

export interface DistrictOption {
  code: string;
  name: string;
}

export interface BarriOption {
  code: string;
  name: string;
  districtCode: string;
  districtName: string;
}

interface RawTerritory {
  scope: string;
  codi_barri: string;
  nom_barri: string;
  codi_districte: string;
  nom_districte: string;
}

interface RawTerritoryData {
  meta: {
    quarters: string[];
    species_index: string[];
    note?: string;
  };
  territories: RawTerritory[];
  rows: number[][];
}

interface TerritoryNode {
  scope: Exclude<TerritoryScope, 'total'>;
  codiBarri: string;
  nomBarri: string;
  codiDistricte: string;
  nomDistricte: string;
  covered: boolean[];
  totals: Float64Array;
  byQuarter: Array<Map<number, number> | null>;
}

const SCOPES: Array<Exclude<TerritoryScope, 'total'>> = ['viari', 'zona', 'parcs'];
const SCOPE_ALLOWED: Record<Exclude<TerritoryScope, 'total'>, string> = {
  viari: 'Viari',
  zona: 'Zona',
  parcs: 'Parcs',
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
}

function isUnknownName(value: string): boolean {
  return !value || /^(none|desconegut)$/i.test(value);
}

function resolveScopeList(scope: TerritoryScope): Array<Exclude<TerritoryScope, 'total'>> {
  return scope === 'total' ? SCOPES : [scope];
}

export class TerritoryData {
  readonly quarters: string[];
  readonly speciesKeys: string[];
  private speciesIndex: Map<string, number>;
  private nodes: TerritoryNode[];
  private districts: DistrictOption[];
  private barris: BarriOption[];
  private barriByCode: Map<string, BarriOption>;

  constructor(raw: RawTerritoryData) {
    this.quarters = raw.meta.quarters ?? [];
    this.speciesKeys = raw.meta.species_index ?? [];
    this.speciesIndex = new Map(this.speciesKeys.map((key, index) => [key, index]));
    const quarterCount = this.quarters.length;

    const rawToNode = new Map<number, TerritoryNode>();
    const nodes: TerritoryNode[] = [];
    raw.territories.forEach((territory, rawIndex) => {
      const scope = text(territory.scope) as Exclude<TerritoryScope, 'total'>;
      if (!SCOPES.includes(scope)) return;
      const codiDistricte = text(territory.codi_districte);
      const nomDistricte = text(territory.nom_districte);
      const codiBarri = text(territory.codi_barri);
      const nomBarri = text(territory.nom_barri);
      if (!/^\d{2}$/.test(codiDistricte)) return;
      if (!codiBarri || isUnknownName(nomBarri) || isUnknownName(nomDistricte)) return;
      const node: TerritoryNode = {
        scope,
        codiBarri,
        nomBarri,
        codiDistricte,
        nomDistricte,
        covered: new Array<boolean>(quarterCount).fill(false),
        totals: new Float64Array(quarterCount),
        byQuarter: new Array<Map<number, number> | null>(quarterCount).fill(null),
      };
      rawToNode.set(rawIndex, node);
      nodes.push(node);
    });

    for (const row of raw.rows ?? []) {
      const territoryIdx = Number(row[0]);
      const quarterIdx = Number(row[1]);
      const speciesIdx = Number(row[2]);
      const count = Number(row[3]);
      const node = rawToNode.get(territoryIdx);
      if (!node || !Number.isInteger(quarterIdx) || quarterIdx < 0 || quarterIdx >= quarterCount) {
        continue;
      }
      if (!Number.isFinite(count)) continue;
      node.covered[quarterIdx] = true;
      node.totals[quarterIdx] += count;
      if (!Number.isInteger(speciesIdx) || speciesIdx < 0 || speciesIdx >= this.speciesKeys.length) {
        continue;
      }
      let map = node.byQuarter[quarterIdx];
      if (!map) {
        map = new Map<number, number>();
        node.byQuarter[quarterIdx] = map;
      }
      map.set(speciesIdx, (map.get(speciesIdx) ?? 0) + count);
    }

    this.nodes = nodes;

    const districtMap = new Map<string, string>();
    const barriMap = new Map<string, BarriOption>();
    for (const node of nodes) {
      districtMap.set(node.codiDistricte, node.nomDistricte);
      if (!barriMap.has(node.codiBarri)) {
        barriMap.set(node.codiBarri, {
          code: node.codiBarri,
          name: node.nomBarri,
          districtCode: node.codiDistricte,
          districtName: node.nomDistricte,
        });
      }
    }
    this.districts = [...districtMap.entries()]
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.code.localeCompare(b.code));
    this.barris = [...barriMap.values()].sort(
      (a, b) => a.districtCode.localeCompare(b.districtCode) || a.name.localeCompare(b.name, 'ca'),
    );
    this.barriByCode = barriMap;
  }

  listDistricts(): DistrictOption[] {
    return this.districts;
  }

  listBarris(districtCode?: string): BarriOption[] {
    if (!districtCode) return this.barris;
    return this.barris.filter((barri) => barri.districtCode === districtCode);
  }

  getBarri(code: string): BarriOption | undefined {
    return this.barriByCode.get(code);
  }

  getSelectionLabel(selection: TerritorySelection): string {
    const barri = selection.codiBarri ? this.barriByCode.get(selection.codiBarri) : undefined;
    if (barri) return `${barri.name} (${barri.districtName})`;
    const district = this.districts.find((item) => item.code === selection.codiDistricte);
    return district ? district.name : '';
  }

  private resolveNodes(selection: TerritorySelection): TerritoryNode[] {
    if (selection.codiBarri) {
      return this.nodes.filter(
        (node) =>
          node.codiBarri === selection.codiBarri &&
          (!selection.codiDistricte || node.codiDistricte === selection.codiDistricte),
      );
    }
    if (selection.codiDistricte) {
      return this.nodes.filter((node) => node.codiDistricte === selection.codiDistricte);
    }
    return [];
  }

  getSeries(speciesKey: string, scope: TerritoryScope, selection: TerritorySelection): Value[] {
    const allowed = resolveScopeList(scope);
    const nodes = this.resolveNodes(selection);
    const speciesIdx = this.speciesIndex.get(speciesKey);
    const out: Value[] = new Array(this.quarters.length).fill(null);
    if (!nodes.length) return out;
    for (let quarter = 0; quarter < this.quarters.length; quarter++) {
      let covered = false;
      let sum = 0;
      for (const node of nodes) {
        if (!allowed.includes(node.scope) || !node.covered[quarter]) continue;
        covered = true;
        if (speciesIdx !== undefined) {
          sum += node.byQuarter[quarter]?.get(speciesIdx) ?? 0;
        }
      }
      if (covered) out[quarter] = sum;
    }
    return out;
  }

  getTotals(scope: TerritoryScope, selection: TerritorySelection): Value[] {
    const allowed = resolveScopeList(scope);
    const nodes = this.resolveNodes(selection);
    const out: Value[] = new Array(this.quarters.length).fill(null);
    if (!nodes.length) return out;
    for (let quarter = 0; quarter < this.quarters.length; quarter++) {
      let covered = false;
      let sum = 0;
      for (const node of nodes) {
        if (!allowed.includes(node.scope) || !node.covered[quarter]) continue;
        covered = true;
        sum += node.totals[quarter];
      }
      if (covered) out[quarter] = sum;
    }
    return out;
  }

  getCountsAt(
    selection: TerritorySelection,
    scope: TerritoryScope,
    quarterIndex: number,
  ): Map<string, number> {
    const allowed = resolveScopeList(scope);
    const counts = new Map<string, number>();
    if (quarterIndex < 0 || quarterIndex >= this.quarters.length) return counts;
    for (const node of this.resolveNodes(selection)) {
      if (!allowed.includes(node.scope) || !node.covered[quarterIndex]) continue;
      const map = node.byQuarter[quarterIndex];
      if (!map) continue;
      for (const [speciesIdx, count] of map) {
        const key = this.speciesKeys[speciesIdx];
        if (!key) continue;
        counts.set(key, (counts.get(key) ?? 0) + count);
      }
    }
    return counts;
  }

  getAllSeries(selection: TerritorySelection, scope: TerritoryScope): Map<string, Value[]> {
    const allowed = resolveScopeList(scope);
    const nodes = this.resolveNodes(selection);
    const quarterCount = this.quarters.length;
    const coverage = new Array<boolean>(quarterCount).fill(false);
    const accum = new Map<number, Float64Array>();
    for (const node of nodes) {
      if (!allowed.includes(node.scope)) continue;
      for (let quarter = 0; quarter < quarterCount; quarter++) {
        if (!node.covered[quarter]) continue;
        coverage[quarter] = true;
        const map = node.byQuarter[quarter];
        if (!map) continue;
        for (const [speciesIdx, count] of map) {
          let array = accum.get(speciesIdx);
          if (!array) {
            array = new Float64Array(quarterCount);
            accum.set(speciesIdx, array);
          }
          array[quarter] += count;
        }
      }
    }
    const result = new Map<string, Value[]>();
    for (const [speciesIdx, array] of accum) {
      const key = this.speciesKeys[speciesIdx];
      if (!key) continue;
      const values: Value[] = new Array(quarterCount);
      for (let quarter = 0; quarter < quarterCount; quarter++) {
        values[quarter] = coverage[quarter] ? array[quarter] : null;
      }
      result.set(key, values);
    }
    return result;
  }

  getSpeciesTerritoryRanking(
    speciesKey: string,
    scope: TerritoryScope,
    quarterIndex: number,
  ): {
    districts: Array<{ code: string; name: string; value: number }>;
    barris: Array<{ code: string; name: string; districtCode: string; districtName: string; value: number }>;
  } {
    const allowed = resolveScopeList(scope);
    const speciesIdx = this.speciesIndex.get(speciesKey);
    if (speciesIdx === undefined || quarterIndex < 0 || quarterIndex >= this.quarters.length) {
      return { districts: [], barris: [] };
    }
    const districtTotals = new Map<string, { name: string; value: number }>();
    const barriTotals = new Map<
      string,
      { name: string; districtCode: string; districtName: string; value: number }
    >();
    for (const node of this.nodes) {
      if (!allowed.includes(node.scope) || !node.covered[quarterIndex]) continue;
      const value = node.byQuarter[quarterIndex]?.get(speciesIdx) ?? 0;
      if (!value) continue;
      const district = districtTotals.get(node.codiDistricte);
      if (district) district.value += value;
      else districtTotals.set(node.codiDistricte, { name: node.nomDistricte, value });
      const barri = barriTotals.get(node.codiBarri);
      if (barri) barri.value += value;
      else {
        barriTotals.set(node.codiBarri, {
          name: node.nomBarri,
          districtCode: node.codiDistricte,
          districtName: node.nomDistricte,
          value,
        });
      }
    }
    const districts = [...districtTotals.entries()]
      .map(([code, item]) => ({ code, name: item.name, value: item.value }))
      .sort((a, b) => b.value - a.value);
    const barris = [...barriTotals.entries()]
      .map(([code, item]) => ({
        code,
        name: item.name,
        districtCode: item.districtCode,
        districtName: item.districtName,
        value: item.value,
      }))
      .sort((a, b) => b.value - a.value);
    return { districts, barris };
  }

  getScopeLabel(scope: TerritoryScope): string {
    return scope === 'total' ? 'Tota la ciutat' : SCOPE_ALLOWED[scope];
  }
}

let data: TerritoryData | null = null;
let loadPromise: Promise<TerritoryData> | null = null;
let selection: TerritorySelection | null = null;

export function loadTerritoryData(): Promise<TerritoryData> {
  if (data) return Promise.resolve(data);
  if (!loadPromise) {
    loadPromise = fetch(dataUrl('territory_timeseries.json'))
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((raw) => {
        data = new TerritoryData(raw as RawTerritoryData);
        return data;
      })
      .catch((error) => {
        loadPromise = null;
        throw error;
      });
  }
  return loadPromise;
}

export function getTerritoryData(): TerritoryData | null {
  return data;
}

export function getTerritorySelection(): TerritorySelection | null {
  return selection;
}

export function setTerritorySelection(next: TerritorySelection | null): void {
  selection =
    next && (next.codiBarri || next.codiDistricte)
      ? { codiDistricte: next.codiDistricte ?? '', codiBarri: next.codiBarri ?? '' }
      : null;
  document.dispatchEvent(new CustomEvent('territorychange', { detail: selection }));
}

export function onTerritoryChange(
  callback: (selection: TerritorySelection | null) => void,
): void {
  document.addEventListener('territorychange', () => callback(selection));
}
