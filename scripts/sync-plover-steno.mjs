#!/usr/bin/env node
/**
 * Cross-OS (Windows <-> macOS) two-way development sync helper for the
 * `plover_steno` module inside `ai-educational-book`.
 *
 * Usage:
 *   node scripts/sync-plover-steno.mjs status
 *   node scripts/sync-plover-steno.mjs manifest
 *   node scripts/sync-plover-steno.mjs pull [--apply]
 *   node scripts/sync-plover-steno.mjs push [--message "..."]
 */

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
export const REPO_ROOT = resolve(__dirname, '..');

export const PLOVER_STENO_FILES = [
  'apps/ai-educational-book-unified/apps/readest-app/src-tauri/src/plover_steno.rs',
  'apps/ai-educational-book-unified/apps/readest-app/src/components/steno/StenoPanel.tsx',
  'apps/ai-educational-book-unified/apps/readest-app/src/components/steno/ViaPresetManager.tsx',
  'apps/ai-educational-book-unified/apps/readest-app/src/services/steno/ploverService.ts',
  'apps/ai-educational-book-unified/apps/readest-app/src/services/steno/stenoCourse.ts',
  'apps/ai-educational-book-unified/apps/readest-app/src/services/steno/stenoCourse.test.ts',
  'apps/ai-educational-book-unified/apps/readest-app/src/services/steno/stenoTutorService.ts',
  'apps/ai-educational-book-unified/apps/readest-app/src/services/steno/stenoTutorService.test.ts',
  'scripts/sync-plover-steno.mjs',
];

export const MANIFEST_PATH = 'task-notes/plover-steno-sync-manifest.json';

function git(args, allowFailure = false) {
  try {
    return execFileSync('git', args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    if (allowFailure) return '';
    throw err;
  }
}

export function sha256File(relPath) {
  const abs = resolve(REPO_ROOT, relPath);
  if (!existsSync(abs)) return null;
  return createHash('sha256').update(readFileSync(abs)).digest('hex');
}

export function buildSyncManifest() {
  const files = {};
  for (const rel of PLOVER_STENO_FILES) {
    files[rel] = {
      exists: existsSync(resolve(REPO_ROOT, rel)),
      sha256: sha256File(rel),
    };
  }
  return {
    module: 'plover_steno',
    platform: process.platform,
    branch: git(['rev-parse', '--abbrev-ref', 'HEAD'], true) || 'unknown',
    head: git(['rev-parse', '--short', 'HEAD'], true) || 'unknown',
    generatedAt: new Date().toISOString(),
    files,
  };
}

export function getStenoSyncStatus() {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], true);
  const head = git(['rev-parse', '--short', 'HEAD'], true);
  const counts = git(['rev-list', '--left-right', '--count', 'origin/main...HEAD'], true);
  const [behindStr = '0', aheadStr = '0'] = counts ? counts.split(/\s+/) : [];
  const dirtyRaw = git(['status', '--porcelain', '--', ...PLOVER_STENO_FILES], true);
  const dirtyFiles = dirtyRaw
    ? dirtyRaw.split(/\r?\n/).filter(Boolean)
    : [];

  return {
    platform: process.platform,
    branch,
    head,
    behindOriginMain: Number(behindStr) || 0,
    aheadOriginMain: Number(aheadStr) || 0,
    dirtyFiles,
    trackedCount: PLOVER_STENO_FILES.filter((f) => existsSync(resolve(REPO_ROOT, f))).length,
    totalCount: PLOVER_STENO_FILES.length,
  };
}

function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'status';

  if (cmd === 'status') {
    console.log(JSON.stringify(getStenoSyncStatus(), null, 2));
    return;
  }

  if (cmd === 'manifest') {
    const manifest = buildSyncManifest();
    writeFileSync(resolve(REPO_ROOT, MANIFEST_PATH), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log(`Wrote ${MANIFEST_PATH} (${Object.keys(manifest.files).length} files)`);
    return;
  }

  if (cmd === 'pull') {
    git(['fetch', 'origin'], true);
    const status = getStenoSyncStatus();
    if (!args.includes('--apply')) {
      console.log(JSON.stringify({ action: 'pull-dry-run', ...status }, null, 2));
      return;
    }
    if (status.dirtyFiles.length > 0) {
      console.error('Refusing pull --apply: local plover_steno files have uncommitted changes:', status.dirtyFiles);
      process.exitCode = 1;
      return;
    }
    git(['pull', '--rebase', 'origin', 'main']);
    console.log('Pulled latest origin/main cleanly.');
    return;
  }

  if (cmd === 'push') {
    const msgIdx = args.indexOf('--message');
    const message = msgIdx >= 0 && args[msgIdx + 1]
      ? args[msgIdx + 1]
      : `sync(plover_steno): ${process.platform} update`;
    const manifest = buildSyncManifest();
    writeFileSync(resolve(REPO_ROOT, MANIFEST_PATH), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    git(['add', '--', ...PLOVER_STENO_FILES, MANIFEST_PATH]);
    const staged = git(['diff', '--cached', '--name-only'], true);
    if (!staged) {
      console.log('No plover_steno changes to commit.');
      return;
    }
    git(['commit', '-m', message]);
    git(['push', 'origin', 'HEAD']);
    console.log(`Committed and pushed plover_steno slice: ${message}`);
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  main();
}
