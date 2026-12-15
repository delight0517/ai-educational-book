import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AIEB_MACOS_UPDATER_ENDPOINT,
  buildMacosProvenance,
  buildMacosUpdateManifest,
  buildTauriUpdaterConfig,
  parseReleaseTagVersion,
  resolveSigningMode,
} from './macos-release.mjs';

describe('macos-release helpers', () => {
  it('extracts version from unified-* release tags only', () => {
    assert.equal(parseReleaseTagVersion('unified-0.2.21'), '0.2.21');
    assert.equal(parseReleaseTagVersion('v1.0.0'), null);
    assert.equal(parseReleaseTagVersion('unified-'), null);
  });

  it('builds unsigned and signed Tauri updater configs safely', () => {
    assert.deepEqual(buildTauriUpdaterConfig({ signed: false }), {
      build: { beforeBuildCommand: '' },
    });

    assert.throws(() => buildTauriUpdaterConfig({ signed: true, publicKey: '   ' }), /AIEB_UPDATER_PUBLIC_KEY/);

    const signedCfg = buildTauriUpdaterConfig({ signed: true, publicKey: '  PUBKEY_ABC  ' });
    assert.deepEqual(signedCfg, {
      build: { beforeBuildCommand: '' },
      bundle: { createUpdaterArtifacts: true },
      plugins: {
        updater: {
          pubkey: 'PUBKEY_ABC',
          endpoints: [AIEB_MACOS_UPDATER_ENDPOINT],
        },
      },
    });
  });

  it('generates dual-arch macOS updater manifest matching the release tag', () => {
    const manifest = buildMacosUpdateManifest({
      version: '0.2.22',
      releaseTag: 'unified-0.2.22',
      assetName: 'AIEB-0.2.22-macos-universal.app.tar.gz',
      signature: 'SIG_CONTENT',
      notes: '1. macOS auto-update',
      pubDate: '2026-12-15T00:00:00Z',
    });

    assert.equal(manifest.version, '0.2.22');
    assert.equal(manifest.notes, '1. macOS auto-update');
    assert.equal(manifest.pub_date, '2026-12-15T00:00:00Z');
    assert.deepEqual(manifest.platforms['darwin-aarch64'], {
      url: 'https://github.com/delight0517/ai-educational-book/releases/download/unified-0.2.22/AIEB-0.2.22-macos-universal.app.tar.gz',
      signature: 'SIG_CONTENT',
    });
    assert.deepEqual(manifest.platforms['darwin-x86_64'], manifest.platforms['darwin-aarch64']);

    assert.throws(
      () =>
        buildMacosUpdateManifest({
          version: '0.2.22',
          releaseTag: 'unified-0.2.21',
          assetName: 'a.tar.gz',
          signature: 'sig',
        }),
      /does not match/,
    );
  });

  it('resolves signing mode in auto, unsigned, and strict signed modes', () => {
    assert.deepEqual(resolveSigningMode({ mode: 'unsigned', env: {} }), {
      signed: false,
      missing: [
        'AIEB_UPDATER_PUBLIC_KEY',
        'TAURI_SIGNING_PRIVATE_KEY',
        'APPLE_CERTIFICATE',
        'APPLE_CERTIFICATE_PASSWORD',
        'APPLE_SIGNING_IDENTITY',
        'APPLE_ID',
        'APPLE_PASSWORD',
        'APPLE_TEAM_ID',
      ],
    });
    assert.equal(resolveSigningMode({ mode: 'auto', env: {} }).signed, false);
    assert.throws(() => resolveSigningMode({ mode: 'signed', env: {} }), /Missing release signing configuration/);

    const fullEnv = {
      AIEB_UPDATER_PUBLIC_KEY: 'pk',
      TAURI_SIGNING_PRIVATE_KEY: 'sk',
      APPLE_CERTIFICATE: 'cert',
      APPLE_CERTIFICATE_PASSWORD: 'pw',
      APPLE_SIGNING_IDENTITY: 'Developer ID Application: Test',
      APPLE_ID: 'dev@example.com',
      APPLE_PASSWORD: 'app-pw',
      APPLE_TEAM_ID: 'TEAM123',
    };
    assert.deepEqual(resolveSigningMode({ mode: 'auto', env: fullEnv }), { signed: true, missing: [] });
    assert.deepEqual(resolveSigningMode({ mode: 'signed', env: fullEnv }), { signed: true, missing: [] });
  });

  it('creates provenance metadata for macOS releases', () => {
    const prov = buildMacosProvenance({
      sourceRevision: 'ec50be8',
      version: '0.2.21',
      releaseTag: 'unified-0.2.21',
      signed: false,
      notarized: false,
      dmgName: 'AIEB-0.2.21-macos-universal-review.dmg',
      dmgSha256: 'abc',
      binarySha256: 'def',
      binaryBytes: 90000000,
    });
    assert.equal(prov.signed, false);
    assert.equal(prov.updaterManifest, null);
    assert.deepEqual(prov.architectures, ['arm64', 'x86_64']);
  });
});
