#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

if (!existsSync(join(dist, 'index.html'))) {
  console.error('No hi ha dist/index.html. Executa abans `npm run build`.');
  process.exit(1);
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

const workDir = join(tmpdir(), `arbrat-pages-${Date.now()}`);
mkdirSync(workDir, { recursive: true });
cpSync(dist, workDir, { recursive: true });

const run = (args) => execFileSync('git', args, { cwd: workDir, stdio: 'inherit' });
try {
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
