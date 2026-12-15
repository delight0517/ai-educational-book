#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const AIEB_GITHUB_REPO = 'delight0517/ai-educational-book';
export const AIEB_MACOS_UPDATER_ENDPOINT =
  `https://github.com/${AIEB_GITHUB_REPO}/releases/latest/download/aieb-macos-update.json`;

export const REQUIRED_SIGNING_CONFIG = [
  'AIEB_UPDATER_PUBLIC_KEY',
  'TAURI_SIGNING_PRIVATE_KEY',
  'APPLE_CERTIFICATE',
  'APPLE_CERTIFICATE_PASSWORD',
  'APPLE_SIGNING_IDENTITY',
  'APPLE_ID',
  'APPLE_PASSWORD',
  'APPLE_TEAM_ID',
];

export function parseReleaseTagVersion(tag) {
  if (typeof tag !== 'string' || !tag.startsWith('unified-')) {
    return null;
  }
  const version = tag.slice('unified-'.length).trim();
  return version.length > 0 ? version : null;
}

export function findMissingSigningConfig(env = process.env) {
  return REQUIRED_SIGNING_CONFIG.filter((key) => {
    const val = env[key];
    return typeof val !== 'string' || val.trim().length === 0;
  });
}

export function resolveSigningMode({ mode = 'auto', env = process.env } = {}) {
  const missing = findMissingSigningConfig(env);
  if (mode === 'unsigned') {
    return { signed: false, missing };
  }
  if (mode === 'signed') {
    if (missing.length > 0) {
      throw new Error(`Missing release signing configuration: ${missing.join(', ')}`);
    }
    return { signed: true, missing: [] };
  }
  if (mode === 'auto') {
    return { signed: missing.length === 0, missing };
  }
  throw new Error(`Unsupported signing mode: ${mode}`);
}

export function buildTauriUpdaterConfig({
  signed = false,
  publicKey = '',
  endpoint = AIEB_MACOS_UPDATER_ENDPOINT,
} = {}) {
  const baseConfig = {
    build: { beforeBuildCommand: '' },
  };
  if (!signed) {
    return baseConfig;
  }
  const trimmedKey = String(publicKey).trim();
  if (!trimmedKey) {
    throw new Error('AIEB_UPDATER_PUBLIC_KEY is required when signed=true');
  }
  if (!endpoint || !String(endpoint).startsWith('https://')) {
    throw new Error('A valid https updater endpoint is required when signed=true');
  }
  return {
    ...baseConfig,
    bundle: { createUpdaterArtifacts: true },
    plugins: {
      updater: {
        pubkey: trimmedKey,
        endpoints: [endpoint],
      },
    },
  };
}

export function buildMacosUpdateManifest({
  version,
  releaseTag,
  assetName,
  signature,
  notes = '',
  pubDate = new Date().toISOString(),
  repo = AIEB_GITHUB_REPO,
}) {
  const cleanVersion = String(version ?? '').trim();
  const cleanTag = String(releaseTag ?? '').trim();
  const cleanAsset = String(assetName ?? '').trim();
  const cleanSig = String(signature ?? '').trim();

  if (!cleanVersion || !cleanTag || !cleanAsset || !cleanSig) {
    throw new Error('version, releaseTag, assetName, and signature are all required');
  }
  const tagVersion = parseReleaseTagVersion(cleanTag);
  if (tagVersion && tagVersion !== cleanVersion) {
    throw new Error(`Release tag ${cleanTag} does not match app version ${cleanVersion}`);
  }

  const url = `https://github.com/${repo}/releases/download/${cleanTag}/${cleanAsset}`;
  const entry = { url, signature: cleanSig };
  const manifest = {
    version: cleanVersion,
    pub_date: pubDate,
    platforms: {
      'darwin-aarch64': entry,
      'darwin-x86_64': entry,
    },
  };
  if (notes && String(notes).trim().length > 0) {
    manifest.notes = String(notes).trim();
  }
  return manifest;
}

export function buildMacosProvenance({
  sourceRevision,
  version,
  releaseTag,
  signed,
  notarized,
  architectures = ['arm64', 'x86_64'],
  dmgName,
  dmgSha256,
  binarySha256,
  binaryBytes,
  updaterArchive = null,
  updaterManifest = null,
}) {
  return {
    product: 'AI Educational Book macOS universal',
    sourceRevision,
    version,
    releaseTag,
    architectures,
    signed: Boolean(signed),
    notarized: Boolean(notarized),
    dmgName,
    dmgSha256,
    binarySha256,
    binaryBytes,
    updaterArchive,
    updaterManifest,
  };
}

function parseArgs(argv) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else {
      positionals.push(token);
    }
  }
  return { flags, positionals };
}

function readPackageVersion(packageJsonPath) {
  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  if (!pkg?.version || typeof pkg.version !== 'string') {
    throw new Error(`Missing version in ${packageJsonPath}`);
  }
  return pkg.version.trim();
}

function runCli(argv) {
  const [command, ...rest] = argv;
  const { flags } = parseArgs(rest);

  if (command === 'check-version') {
    const packageJsonPath = path.resolve(
      String(flags['package-json'] ?? 'apps/ai-educational-book-unified/apps/readest-app/package.json'),
    );
    const version = readPackageVersion(packageJsonPath);
    if (typeof flags.tag === 'string' && flags.tag.trim().length > 0) {
      const tagVersion = parseReleaseTagVersion(flags.tag.trim());
      if (!tagVersion) {
        throw new Error(`Unsupported release tag '${flags.tag}'; expected 'unified-<version>'.`);
      }
      if (tagVersion !== version) {
        throw new Error(`Tag version '${tagVersion}' != package.json version '${version}'.`);
      }
    }
    if (typeof flags['bundle-version'] === 'string' && flags['bundle-version'].trim() !== version) {
      throw new Error(
        `App bundle CFBundleShortVersionString '${flags['bundle-version']}' != package.json version '${version}'.`,
      );
    }
    process.stdout.write(`${version}\n`);
    return;
  }

  if (command === 'resolve-signing-mode') {
    const mode = typeof flags.mode === 'string' ? flags.mode : 'auto';
    const result = resolveSigningMode({ mode, env: process.env });
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }

  if (command === 'tauri-config') {
    const signed = Boolean(flags.signed);
    const config = buildTauriUpdaterConfig({
      signed,
      publicKey: process.env.AIEB_UPDATER_PUBLIC_KEY ?? '',
      endpoint:
        typeof flags.endpoint === 'string' ? flags.endpoint : AIEB_MACOS_UPDATER_ENDPOINT,
    });
    process.stdout.write(`${JSON.stringify(config)}\n`);
    return;
  }

  if (command === 'manifest') {
    const sigPath = String(flags.sig ?? '');
    const outPath = String(flags.out ?? '');
    const version = String(flags.version ?? '');
    const releaseTag = String(flags.tag ?? `unified-${version}`);
    const assetName = String(flags.asset ?? '');
    const notes = typeof flags.notes === 'string' ? flags.notes : '';
    const pubDate = typeof flags['pub-date'] === 'string' ? flags['pub-date'] : new Date().toISOString();
    if (!sigPath || !outPath) {
      throw new Error('--sig and --out are required for manifest');
    }
    const signature = fs.readFileSync(sigPath, 'utf8').trim();
    const manifest = buildMacosUpdateManifest({
      version,
      releaseTag,
      assetName,
      signature,
      notes,
      pubDate,
    });
    fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    return;
  }

  if (command === 'provenance') {
    const outPath = String(flags.out ?? '');
    if (!outPath) {
      throw new Error('--out is required for provenance');
    }
    const provenance = buildMacosProvenance({
      sourceRevision: String(flags['source-revision'] ?? ''),
      version: String(flags.version ?? ''),
      releaseTag: String(flags.tag ?? ''),
      signed: flags.signed === true || flags.signed === 'true',
      notarized: flags.notarized === true || flags.notarized === 'true',
      dmgName: String(flags['dmg-name'] ?? ''),
      dmgSha256: String(flags['dmg-sha256'] ?? ''),
      binarySha256: String(flags['binary-sha256'] ?? ''),
      binaryBytes: Number(flags['binary-bytes'] ?? 0),
      updaterArchive: typeof flags['updater-archive'] === 'string' ? flags['updater-archive'] : null,
      updaterManifest: typeof flags['updater-manifest'] === 'string' ? flags['updater-manifest'] : null,
    });
    fs.writeFileSync(outPath, `${JSON.stringify(provenance, null, 2)}\n`, 'utf8');
    return;
  }

  console.error(
    'Usage: node scripts/macos-release.mjs <check-version|resolve-signing-mode|tauri-config|manifest|provenance> [options]',
  );
  process.exit(2);
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  try {
    runCli(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
