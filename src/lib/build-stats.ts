import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { formatNumber } from '../scripts/format';

type JsonObject = Record<string, unknown>;
type Scope = 'viari' | 'zona' | 'parcs';

const SCOPES: Scope[] = ['viari', 'zona', 'parcs'];

export interface QuarterValue {
  quarter: string;
  value: number;
}

export interface BuildStats {
  lastQuarter: string | null;
  viariFirstQuarter: string | null;
  viariLastQuarter: string | null;
  viariQuarters: number | null;
  scopeFirstQuarter: Record<Scope, string | null>;
  latestByScope: Record<Scope, number | null>;
  latestTotal: number | null;
  viariShare: number | null;
  trendStartQuarter: string | null;
  tallBefore: QuarterValue | null;
  tallAfter: QuarterValue | null;
  speciesCount: number | null;
  markerCount: number | null;
  markerTotalRows: number | null;
  markerLatestRows: number | null;
  markerLatestQuarter: string | null;
  excludedUnknownTrees: number | null;
  cityPopulation: number | null;
  populationReference: string | null;
  populationYear: string | null;
  cityAreaKm2: number | null;
  cityTrees: number | null;
  treesPer1000: number | null;
  treesPerKm2: number | null;
  greenM2: number | null;
  greenHa: number | null;
  greenPerInhabitant: number | null;
  greenPerKm2: number | null;
  greenParksTotal: number | null;
  greenParksBarcelona: number | null;
  greenParksOutside: number | null;
  greenBarrisWithoutSpace: number | null;
  proximityPopulation: number | null;
  proximityReference: string | null;
  proximityYear: string | null;
  proximity75: { count: number | null; pct: number | null } | null;
  proximityKids: { count: number | null; pct: number | null } | null;
  proximityAll: { count: number | null; pct: number | null } | null;
  plantingKnown: number | null;
  plantingMissing: number | null;
  plantingKnownPct: number | null;
  originSpeciesTotal: number | null;
  originClassified: number | null;
  originCoveragePct: number | null;
}

function readJson(dataDir: string, file: string): JsonObject | null {
  const filePath = path.join(dataDir, file);
  if (!existsSync(filePath)) return null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as JsonObject)
      : null;
  } catch {
    return null;
  }
}

function obj(value: unknown): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function numericArray(value: unknown, length: number): Array<number | null> {
  if (!Array.isArray(value)) return Array.from({ length }, () => null);
  return Array.from({ length }, (_, index) => num(value[index]));
}

function firstAvailableQuarter(values: Array<number | null>, quarters: string[]): string | null {
  const index = values.findIndex((value) => value !== null);
  return index >= 0 ? (quarters[index] ?? null) : null;
}

function lastAvailableQuarter(values: Array<number | null>, quarters: string[]): string | null {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    if (values[index] !== null) return quarters[index] ?? null;
  }
  return null;
}

function quarterValue(
  values: Array<number | null>,
  quarters: string[],
  quarter: string,
): QuarterValue | null {
  const index = quarters.indexOf(quarter);
  if (index < 0) return null;
  const value = values[index];
  return value === null ? null : { quarter, value };
}

export function loadBuildStats(): BuildStats {
  const dataDir = path.join(process.cwd(), 'public', 'data');
  const scopeData = readJson(dataDir, 'scope_timeseries.json');
  const quality = readJson(dataDir, 'quality_report.json');
  const origin = readJson(dataDir, 'species_origin.json');
  const territoryMetrics = readJson(dataDir, 'territory_metrics.json');
  const greenMetrics = readJson(dataDir, 'green_metrics.json');
  const proximity = readJson(dataDir, 'proximity_metrics.json');
  const planting = readJson(dataDir, 'species_planting.json');

  const quarters = Array.isArray(scopeData?.quarters)
    ? scopeData.quarters.filter((quarter): quarter is string => typeof quarter === 'string')
    : [];
  const lastIndex = quarters.length - 1;
  const scopeSources = obj(scopeData?.scopes);
  const scopeValues = {} as Record<Scope, Array<number | null>>;
  for (const scope of SCOPES) {
    scopeValues[scope] = numericArray(obj(scopeSources[scope]).values, quarters.length);
  }

  const scopeFirstQuarter = {} as Record<Scope, string | null>;
  const latestByScope = {} as Record<Scope, number | null>;
  for (const scope of SCOPES) {
    scopeFirstQuarter[scope] = firstAvailableQuarter(scopeValues[scope], quarters);
    latestByScope[scope] = lastIndex >= 0 ? scopeValues[scope][lastIndex] ?? null : null;
  }
  const latestValues = SCOPES.map((scope) => latestByScope[scope]).filter(
    (value): value is number => value !== null,
  );
  const latestTotal = latestValues.length
    ? latestValues.reduce((sum, value) => sum + value, 0)
    : num(obj(scopeData?.meta).total_city);
  const viariQuarters = scopeValues.viari.filter((value) => value !== null).length || null;
  const viariShare =
    latestByScope.viari !== null && latestTotal !== null && latestTotal > 0
      ? (latestByScope.viari / latestTotal) * 100
      : null;

  const lastQuarter =
    str(obj(scopeData?.meta).latest_quarter) ?? (lastIndex >= 0 ? quarters[lastIndex] ?? null : null);
  const trendStartQuarter =
    lastIndex >= 12 ? quarters[lastIndex - 12] ?? null : quarters[0] ?? null;

  const markers = obj(quality?.species_markers);
  const plantingDates = obj(quality?.planting_dates);
  const plantingMeta = obj(planting?.meta);
  const plantingKnown = num(plantingMeta.known_total) ?? num(plantingDates.known_total);
  const plantingMissing = num(plantingMeta.missing_total) ?? num(plantingDates.missing_total);
  const plantingKnownPct =
    plantingKnown !== null && plantingMissing !== null && plantingKnown + plantingMissing > 0
      ? (plantingKnown / (plantingKnown + plantingMissing)) * 100
      : (() => {
          const ratio = num(plantingDates.known_ratio);
          return ratio === null ? null : ratio * 100;
        })();

  const originSummary = obj(obj(origin?.meta).summary);
  const qualityOrigin = obj(quality?.species_origin);
  const originSpeciesTotal =
    num(originSummary.species_total) ?? num(qualityOrigin.species_total);
  const originClassified =
    num(originSummary.species_classified) ?? num(qualityOrigin.species_classified);
  const originCoverageRatio = num(originSummary.latest_coverage_ratio);
  const originCoveragePct =
    originCoverageRatio !== null
      ? originCoverageRatio * 100
      : originClassified !== null && originSpeciesTotal !== null && originSpeciesTotal > 0
        ? (originClassified / originSpeciesTotal) * 100
        : null;

  const tmMeta = obj(territoryMetrics?.meta);
  const tmTotals = obj(tmMeta.totals);
  const tmCity = obj(tmTotals.city);
  const populationReference = str(tmMeta.population_reference);

  const greenMeta = obj(greenMetrics?.meta);
  const greenTotals = obj(greenMeta.totals);
  const greenCity = obj(greenTotals.city);
  const greenM2 = num(greenCity.green_m2);
  const greenBarris = obj(greenMetrics?.barris);
  const greenBarrisWithoutSpace = Object.keys(greenBarris).length
    ? Object.values(greenBarris).filter((entry) => num(obj(entry).green_spaces) === 0).length
    : null;

  const proximityMeta = obj(proximity?.meta);
  const proximityTotals = obj(proximityMeta.totals);
  const proximityCity = obj(proximityTotals.city);
  const proximityAge = obj(proximityCity.age_groups);
  const proximityReference = str(proximityMeta.population_reference);
  const proximityYear = num(proximityMeta.source_year);
  const ageGroup = (key: string) => {
    const entry = obj(proximityAge[key]);
    if (!Object.keys(entry).length) return null;
    return { count: num(entry.count_15_plus), pct: num(entry.pct_15_plus) };
  };

  return {
    lastQuarter,
    viariFirstQuarter: scopeFirstQuarter.viari,
    viariLastQuarter: lastAvailableQuarter(scopeValues.viari, quarters),
    viariQuarters,
    scopeFirstQuarter,
    latestByScope,
    latestTotal,
    viariShare,
    trendStartQuarter,
    tallBefore: quarterValue(scopeValues.viari, quarters, '2020_4T'),
    tallAfter: quarterValue(scopeValues.viari, quarters, '2021_1T'),
    speciesCount:
      num(quality?.species_count) ??
      num(originSummary.species_total) ??
      (origin?.species ? Object.keys(obj(origin.species)).length || null : null),
    markerCount: num(markers.count),
    markerTotalRows: num(markers.total_rows),
    markerLatestRows: num(markers.latest_quarter_rows),
    markerLatestQuarter: str(markers.latest_quarter),
    excludedUnknownTrees: num(tmTotals.excluded_unknown_trees),
    cityPopulation: num(tmCity.population),
    populationReference,
    populationYear: populationReference?.slice(0, 4) ?? null,
    cityAreaKm2: num(tmCity.area_km2),
    cityTrees: num(tmCity.trees),
    treesPer1000: num(tmCity.trees_per_1000_inhabitants),
    treesPerKm2: num(tmCity.trees_per_km2),
    greenM2,
    greenHa: greenM2 === null ? null : greenM2 / 10000,
    greenPerInhabitant: num(greenCity.green_m2_per_inhabitant),
    greenPerKm2: num(greenCity.green_m2_per_km2),
    greenParksTotal: num(greenTotals.parks_total),
    greenParksBarcelona: num(greenTotals.parks_barcelona),
    greenParksOutside: num(greenTotals.parks_outside_barcelona),
    greenBarrisWithoutSpace,
    proximityPopulation: num(proximityCity.population),
    proximityReference,
    proximityYear: proximityYear === null ? null : String(proximityYear),
    proximity75: ageGroup('75+'),
    proximityKids: ageGroup('0-4'),
    proximityAll: ageGroup('all'),
    plantingKnown,
    plantingMissing,
    plantingKnownPct,
    originSpeciesTotal,
    originClassified,
    originCoveragePct,
  };
}

export function formatStatNumber(
  value: number | null | undefined,
  fallback = '—',
): string {
  return typeof value === 'number' && Number.isFinite(value) ? formatNumber(value) : fallback;
}

export function formatStatDecimal(
  value: number | null | undefined,
  digits: number,
  fallback = '—',
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return value.toLocaleString('ca-ES', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatStatPercent(
  value: number | null | undefined,
  digits = 1,
  fallback = '—',
): string {
  return formatStatDecimal(value, digits, fallback);
}
