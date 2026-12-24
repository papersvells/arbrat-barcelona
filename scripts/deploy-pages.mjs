#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const dataDir = join(root, 'public', 'data');

const criticalDataFiles = [
  'trees.pmtiles',
  'species_timeseries.json',
  'territory_timeseries.json',
  'territoris_barris.geojson',
  'quality_report.json',
];
const missingData = criticalDataFiles.filter((name) => !existsSync(join(dataDir, name)));
if (missingData.length) {
  console.error(
    `Falten fitxers de dades a public/data: ${missingData.join(', ')}. ` +
      'Regenera els agregats amb el pipeline abans de desplegar.',
  );
  process.exit(1);
}

let qualityReport;
try {
  qualityReport = JSON.parse(readFileSync(join(dataDir, 'quality_report.json'), 'utf8'));
} catch (error) {
  console.error(`No s'ha pogut llegir public/data/quality_report.json: ${error.message}`);
  process.exit(1);
}
if (qualityReport.all_valid !== true) {
  console.error(
    'public/data/quality_report.json no és vàlid (all_valid !== true). ' +
      'Revisa la validació del pipeline abans de desplegar.',
  );
  process.exit(1);
}

if (!existsSync(join(dist, 'index.html'))) {
  console.error('No hi ha dist/index.html. Executa abans `npm run build`.');
  process.exit(1);
}
for (const name of criticalDataFiles) {
  if (!existsSync(join(dist, 'data', name))) {
    console.error(`Falta dist/data/${name}. Torna a executar \`npm run build\`.`);
    process.exit(1);
  }
}

const git = (args, cwd) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const remote = git(['remote', 'get-url', 'origin'], root);
let name = 'deploy';
let email = 'deploy@users.noreply.github.com';
try {
  name = git(['config', 'user.name'], root) || name;
} catch {}
try {
  email = git(['config', 'user.email'], root) || email;
} catch {}

const workDir = mkdtempSync(join(tmpdir(), 'arbrat-pages-'));
const run = (args) => execFileSync('git', args, { cwd: workDir, stdio: 'inherit' });
try {
  cpSync(dist, workDir, { recursive: true });
  run(['init', '-b', 'gh-pages']);
  run(['config', 'user.name', name]);
  run(['config', 'user.email', email]);
  run(['add', '-A']);
  let hasChanges = true;
  try {
    execFileSync('git', ['diff', '--cached', '--quiet'], { cwd: workDir, stdio: 'ignore' });
    hasChanges = false;
  } catch {}
  if (hasChanges) run(['commit', '-m', `Deploy ${new Date().toISOString()}`]);
  run(['push', '--force', remote, 'HEAD:refs/heads/gh-pages']);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
console.log('Publicat a la branca gh-pages.');
