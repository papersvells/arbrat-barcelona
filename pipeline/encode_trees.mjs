#!/usr/bin/env node
/**
 * Encode tree points (NDJSON of GeoJSON features) into gzipped MVT tiles.
 *
 * Called by pipeline/build_tiles.py. Low zoom levels use a deterministic
 * subset of real features to keep each vector tile small and interactive;
 * from z14 onwards every tree is present. No feature is ever invented.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import GeoJSONVT from 'geojson-vt';
import vtpbf from 'vt-pbf';

const [input, outDir, manifestPath, minZoomArg, maxZoomArg] = process.argv.slice(2);
if (!input || !outDir || !manifestPath) {
  console.error('Usage: encode_trees.mjs <ndjson> <out-dir> <manifest.json> <minzoom> <maxzoom>');
  process.exit(1);
}
const minZoom = Number(minZoomArg || 11);
const maxZoom = Number(maxZoomArg || 15);

const thinning = {
  // Keep every 1/16 of the real trees at z10, 1/8 at z11, 1/4 at z12 and 1/2 at z13.
  // From z14 all trees are included.
  10: 16,
  11: 8,
  12: 4,
  13: 2,
};

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const lines = fs.readFileSync(input, 'utf8').split('\n').filter(Boolean);
const features = new Array(lines.length);
const speciesCounts = new Map();
for (let i = 0; i < lines.length; i++) {
  features[i] = JSON.parse(lines[i]);
  const species = String(features[i].properties?.cientific || '').trim().toLowerCase();
  if (species) speciesCounts.set(species, (speciesCounts.get(species) || 0) + 1);
}
// Les espècies rares (≤100 exemplars al trimestre) no es poden perdre amb
// l'alleujament per hash: si algú les filtra al mapa, han de ser-hi a tots els zooms.
const RARE_SPECIES_MAX = 100;
const rareSpecies = new Set(
  [...speciesCounts.entries()].filter(([, count]) => count <= RARE_SPECIES_MAX).map(([name]) => name),
);

function shouldKeep(feature, z) {
  const divisor = thinning[z] || 1;
  if (divisor === 1) return true;
  const species = String(feature.tags?.cientific || '').trim().toLowerCase();
  if (rareSpecies.has(species)) return true;
  const key = String(feature.tags?.codi || feature.id || '');
  return hashString(key) % divisor === 0;
}

console.log(
  `Encoding ${features.length.toLocaleString('en-US')} real trees ` +
    `(${rareSpecies.size} rare species kept at all zooms)...`,
);

const index = new GeoJSONVT(
  { type: 'FeatureCollection', features },
  {
    maxZoom,
    indexMaxZoom: maxZoom,
    indexMaxPoints: 0,
    tolerance: 3,
    extent: 4096,
    buffer: 64,
  },
);

fs.mkdirSync(outDir, { recursive: true });
const tiles = [];
const stats = {};
const started = Date.now();

for (const coord of index.tileCoords) {
  const { z, x, y } = coord;
  if (z < minZoom || z > maxZoom) continue;
  const tile = index.getTile(z, x, y);
  if (!tile) continue;
  const kept = thinning[z]
    ? tile.features.filter((feature) => shouldKeep(feature, z))
    : tile.features;
  if (!kept.length) continue;
  const buffer = Buffer.from(
    vtpbf.fromGeojsonVt({ trees: { features: kept } }, { version: 2, extent: 4096 }),
  );
  const gzipped = zlib.gzipSync(buffer, { level: 9 });
  const file = `${z}_${x}_${y}.mvt.gz`;
  fs.writeFileSync(path.join(outDir, file), gzipped);
  tiles.push({
    z,
    x,
    y,
    file,
    bytes: buffer.length,
    gzBytes: gzipped.length,
    features: kept.length,
  });
  stats[z] = stats[z] || { tiles: 0, features: 0, gzBytes: 0, maxGzBytes: 0 };
  stats[z].tiles++;
  stats[z].features += kept.length;
  stats[z].gzBytes += gzipped.length;
  stats[z].maxGzBytes = Math.max(stats[z].maxGzBytes, gzipped.length);
}

tiles.sort((a, b) => a.z - b.z || a.x - b.x || a.y - b.y);
fs.writeFileSync(
  manifestPath,
  JSON.stringify(
    {
      minzoom: minZoom,
      maxzoom: maxZoom,
      tile_count: tiles.length,
      feature_count: features.length,
      thinning,
      stats,
      tiles,
    },
    null,
    2,
  ),
);
console.log(`Encoded ${tiles.length} tiles in ${((Date.now() - started) / 1000).toFixed(1)}s`);
for (const z of Object.keys(stats).sort()) {
  const s = stats[z];
  console.log(
    `  z${z}: ${s.tiles} tiles, ${s.features.toLocaleString('en-US')} features, ` +
      `${(s.gzBytes / 1e6).toFixed(2)} MB gz, max ${(s.maxGzBytes / 1024).toFixed(0)} KB gz`,
  );
}
