import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const archiveUrl = 'https://registry.npmjs.org/simplecc-wasm/-/simplecc-wasm-1.1.0.tgz';
const expectedSha512 = '0nmH9WrzxpI8GOZkltH0NKAlcPe42rXek01noMSdelCmj8RYSL06SDDG/YWhvVTbMcuN1fq5imOeXpUJmhbcPQ==';
const response = await fetch(archiveUrl, { signal: AbortSignal.timeout(30_000) });
if (!response.ok) throw new Error('Could not download SimpleCC: HTTP ' + response.status);
const archive = Buffer.from(await response.arrayBuffer());
if (createHash('sha512').update(archive).digest('base64') !== expectedSha512) {
  throw new Error('SimpleCC archive does not match the pinned integrity hash.');
}

const scratch = mkdtempSync(join(tmpdir(), 'aieb-simplecc-'));
const packed = join(scratch, 'simplecc.tgz');
try {
  writeFileSync(packed, archive);
  const names = ['simplecc_wasm.js', 'simplecc_wasm.d.ts', 'simplecc_wasm_bg.wasm'];
  execFileSync('tar', ['-xzf', packed, '-C', scratch, ...names.map((name) => 'package/pkg/web/' + name)]);
  const destination = fileURLToPath(new URL('../../../packages/simplecc-wasm/dist/web/', import.meta.url));
  mkdirSync(destination, { recursive: true });
  for (const name of names) cpSync(join(scratch, 'package', 'pkg', 'web', name), join(destination, name));
} finally {
  const cleanupPath = realpathSync(scratch);
  if (dirname(cleanupPath) !== realpathSync(tmpdir())) throw new Error('Unexpected SimpleCC scratch path.');
  rmSync(cleanupPath, { recursive: true, force: true });
}
