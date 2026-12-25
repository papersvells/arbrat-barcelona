import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  formatNumber,
  formatPercent,
  formatSigned,
  formatSignedPercent,
  quarterLabel,
} from '../scripts/format';
import { speciesSlug } from './species-slug';

type Value = number | null;

interface SpeciesTimeseriesEntry {
  scientific?: string;
  catalan?: string;
  note?: string;
  breaks?: string[];
  values?: {
    total?: Value[];
    viari?: Value[];
    zona?: Value[];
    parcs?: Value[];
  };
}

interface SpeciesTimeseries {
  quarters?: string[];
  species?: Record<string, SpeciesTimeseriesEntry>;
}

interface SpeciesOriginEntry {
  origen?: string;
  invasora?: boolean | null;
}

interface SpeciesOrigin {
  species?: Record<string, SpeciesOriginEntry>;
}

export interface SpeciesBuildPage {
  key: string;
  slug: string;
  name: string;
  scientific: string;
  catalan: string;
  namesLine: string;
  stats: Array<{ label: string; value: string }>;
  latestCount: number;
  latestShare: number;
  lastQuarter: string;
  originLabel: string | null;
  invasive: boolean | null;
  summary: string;
  description: string;
  note: string;
  breaks: string[];
}

export interface SpeciesBuildData {
  pages: SpeciesBuildPage[];
  quarters: string[];
  lastQuarter: string;
}

const ORIGIN_LABELS: Record<string, string> = {
  autoctona: 'Autòctona',
  exotica: 'Exòtica',
  hibrida: 'Híbrida',
  desconeguda: 'Desconeguda',
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value).trim();
}

function displayName(key: string, entry: SpeciesTimeseriesEntry): string {
  const catalan = text(entry.catalan);
  const common = catalan && catalan !== '-' ? catalan : '';
  return common || text(entry.scientific) || key;
}

function numericValue(value: Value | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function crossesBreak(
  quarters: string[],
  breaks: string[],
  lastIndex: number,
  targetIndex: number,
): boolean {
  if (targetIndex < 0 || breaks.length === 0) return false;
  return breaks.some((quarter) => {
    const breakIndex = quarters.indexOf(quarter);
    return breakIndex > targetIndex && breakIndex <= lastIndex;
  });
}

function variationText(
  values: Value[],
  quarters: string[],
  breaks: string[],
  lastIndex: number,
  targetIndex: number,
): string {
  if (targetIndex < 0) return '—';
  if (crossesBreak(quarters, breaks, lastIndex, targetIndex)) {
    return 'No comparable (canvi d’inventari)';
  }
  const current = values[lastIndex];
  const then = values[targetIndex];
  if (typeof current !== 'number' || !Number.isFinite(current)) return '—';
  if (typeof then !== 'number' || !Number.isFinite(then) || then <= 0) return '—';
  const delta = current - then;
  return `${formatSigned(delta)} (${formatSignedPercent((delta / then) * 100)})`;
}

export function loadSpeciesBuildData(): SpeciesBuildData | null {
  const dataDir = path.join(process.cwd(), 'public', 'data');
  const timeseriesPath = path.join(dataDir, 'species_timeseries.json');
  const originPath = path.join(dataDir, 'species_origin.json');
  if (!existsSync(timeseriesPath) || !existsSync(originPath)) {
    console.warn(
      '[species-build] Falten public/data/species_timeseries.json o species_origin.json; no es generen les pàgines estàtiques d’espècie.',
    );
    return null;
  }
  const timeseries = JSON.parse(readFileSync(timeseriesPath, 'utf8')) as SpeciesTimeseries;
  const origin = JSON.parse(readFileSync(originPath, 'utf8')) as SpeciesOrigin;
  const quarters = Array.isArray(timeseries.quarters) ? timeseries.quarters : [];
  const lastIndex = quarters.length - 1;
  const lastQuarter = quarters[lastIndex] ?? '';
  const speciesTimeseries = timeseries.species ?? {};
  const originSpecies = origin.species ?? {};
  const realKeys = Object.keys(originSpecies).filter((key) => Object.hasOwn(speciesTimeseries, key));

  const cityTotal = realKeys.reduce((sum, key) => {
    const values = speciesTimeseries[key].values?.total ?? [];
    return sum + numericValue(values[lastIndex]);
  }, 0);

  const sortedByTotal = [...realKeys].sort((a, b) => {
    const totalA = numericValue(speciesTimeseries[a].values?.total?.[lastIndex]);
    const totalB = numericValue(speciesTimeseries[b].values?.total?.[lastIndex]);
    return totalB - totalA || a.localeCompare(b, 'ca');
  });
  const rankByKey = new Map<string, number>();
  sortedByTotal.forEach((key, index) => rankByKey.set(key, index + 1));

  const seenSlugs = new Map<string, string>();
  const pages = realKeys.map((key) => {
    const entry = speciesTimeseries[key];
    const originEntry = originSpecies[key] ?? {};
    const slug = speciesSlug(key);
    const duplicate = seenSlugs.get(slug);
    if (duplicate) {
      throw new Error(`Slug d'espècie duplicat «${slug}» per a «${duplicate}» i «${key}».`);
    }
    seenSlugs.set(slug, key);

    const name = displayName(key, entry);
    const scientific = text(entry.scientific);
    const catalan = text(entry.catalan);
    const totalValues = entry.values?.total ?? [];
    const breaks = Array.isArray(entry.breaks) ? entry.breaks.filter((q) => typeof q === 'string') : [];
    const note = text(entry.note);
    const latestCount = numericValue(totalValues[lastIndex]);
    const latestShare = cityTotal > 0 ? (latestCount / cityTotal) * 100 : 0;
    const rank = rankByKey.get(key) ?? null;
    const originKey = text(originEntry.origen);
    const originLabel = ORIGIN_LABELS[originKey] ?? null;
    const invasive = typeof originEntry.invasora === 'boolean' ? originEntry.invasora : null;

    const aliasParts = [
      catalan && catalan !== name ? `Català: ${catalan}` : '',
      scientific ? `Científic: ${scientific}` : '',
    ].filter(Boolean);

    const stats = [
      { label: `Exemplars (${quarterLabel(lastQuarter)})`, value: formatNumber(latestCount) },
      { label: 'Quota a la ciutat', value: `${formatPercent(latestShare)} %` },
      { label: 'Rànquing', value: latestCount > 0 && rank ? `#${rank} de ${realKeys.length}` : '—' },
      {
        label: 'Variació en 1 any',
        value: variationText(totalValues, quarters, breaks, lastIndex, lastIndex - 4),
      },
      {
        label: 'Variació en 3 anys',
        value: variationText(totalValues, quarters, breaks, lastIndex, lastIndex - 12),
      },
    ];

    const originPhrase = originLabel
      ? `És una espècie ${originLabel.toLowerCase()}${invasive === true ? ' i invasora' : ''}.`
      : '';
    const summary =
      `A l’arbrat de Barcelona hi ha ${formatNumber(latestCount)} exemplars d’aquesta espècie el ${quarterLabel(lastQuarter)} (${formatPercent(latestShare)} % del total). ` +
      `${originPhrase} Aquí trobaràs l’evolució per trimestre, la distribució per districte i barri, l’origen i l’edat estimada a partir de l’any de plantació.`;
    const description =
      `${name} a l’arbrat de Barcelona: ${formatNumber(latestCount)} exemplars el ${quarterLabel(lastQuarter)}. ` +
      'Evolució, distribució per districte i barri, origen i edat estimada.';

    return {
      key,
      slug,
      name,
      scientific,
      catalan,
      namesLine: aliasParts.join(' · '),
      stats,
      latestCount,
      latestShare,
      lastQuarter,
      originLabel,
      invasive,
      summary,
      description,
      note,
      breaks,
    };
  });

  return { pages, quarters, lastQuarter };
}
