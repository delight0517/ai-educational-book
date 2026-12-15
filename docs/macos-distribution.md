# AI Educational Book for macOS & Windows–Mac Release Sync

## 1. Installation & Uninstallation (macOS)

The official macOS package (`AIEB-<version>-macos-universal-release.dmg` for signed releases, or `-review.dmg` for unsigned/ad-hoc candidates) contains a universal binary (`arm64` + `x86_64`) for macOS 12+:

- **GUI install**: Open the `.dmg`, drag **AI Educational Book.app** into **Applications**, and launch from Applications. Quit with `Cmd+Q` before replacing an existing version.
- **Scripted safe install (with rollback & receipt)**:
  ```bash
  ./install-mac.sh --candidate /path/to/AIEB-<version>-macos-universal-*.dmg --close-running --launch
  ```
  `install-mac.sh` verifies `CFBundleIdentifier` (`com.delight0517.ai-educational-book`), minimum embedded-frontend binary size (`>= 50 MiB`), `codesign --verify --deep --strict`, and SHA-256 integrity, keeps up to 2 rollback backups in `~/Library/Application Support/com.delight0517.ai-educational-book/recovery/install-rollback`, and writes `install-receipt.txt`.
- **Uninstall (preserving books & settings)**:
  - Double-click `Uninstall-macOS.command` inside the DMG, or run `./uninstall-mac.sh --close-running`.
  - User data under `~/Library/Application Support/com.delight0517.ai-educational-book` (`Readest/`, `settings.json`, `recovery/`), preferences, and `~/Documents/서재` are preserved.

---

## 2. Windows–Mac Shared Development & Version Sync

AIEB's Windows and macOS desktop apps build from the same source tree in `apps/ai-educational-book-unified/apps/readest-app`:

- **Single version source of truth**: `apps/ai-educational-book-unified/apps/readest-app/package.json` (`version`). `src-tauri/tauri.conf.json` resolves `"version": "../package.json"`, and `scripts/macos-release.mjs check-version` enforces that `package.json`, `Info.plist` (`CFBundleShortVersionString`), and the GitHub release tag (`unified-<version>`) all match.
- **Shared UI & locales**: Add UI strings through `useTranslation()` and update `public/locales/<locale>/translation.json` once (`pnpm i18n:extract`).
- **Platform-specific update paths**:
  - **Windows**: Uses `UpdateFloatingBadge.tsx` + `aieb_install_release_update` (`AI-Educational-Book-Setup.exe` + `SHA256SUMS.txt` verified in Rust).
  - **macOS (signed official builds)**: Built with `AIEB_MACOS_SIGNED_UPDATE=1` and `scripts/macos-release.mjs tauri-config --signed`, enabling `tauri_plugin_updater` against:
    `https://github.com/delight0517/ai-educational-book/releases/latest/download/aieb-macos-update.json`
    Triggered automatically on launch (when `settings.autoCheckUpdates` is enabled) and manually from **About -> macOS 업데이트 확인**.
  - **macOS (unsigned / local / PR builds)**: `AIEB_MACOS_SIGNED_UPDATE` is unset. `updater_disabled()` returns `true`, `tauri_plugin_updater` is omitted at startup, `Nightly Builds` stays hidden, and **About** guides the user to `.dmg` / `install-mac.sh` updates cleanly.

---

## 3. GitHub Actions CI & Synchronized Release Pipeline

Workflow: [`.github/workflows/macos.yml`](../.github/workflows/macos.yml) (helper: [`scripts/macos-release.mjs`](../scripts/macos-release.mjs))

- **Pull requests & `main` pushes**:
  - Runs `scripts/macos-release.test.mjs`, Vitest updater/About/constants tests, `cargo test -p Readest --lib`, builds an unsigned universal `.dmg` (`-review.dmg`), and smoke-tests `install-mac.sh` + `uninstall-mac.sh`.
- **Automatic sync on `unified-*` tags or published GitHub Releases (`release: [published]`)**:
  - Triggered automatically whenever a `unified-<version>` release is published (including Windows releases) or a `unified-*` tag is pushed.
  - Verifies `tag == unified-<package.json version>`.
  - If all Apple Developer ID & Tauri updater secrets/variables are configured, builds a **signed & notarized** `.dmg`, `.app.tar.gz`, `.app.tar.gz.sig`, and `aieb-macos-update.json`.
  - If signing secrets/variables are not yet configured, builds an **unsigned review DMG** (`-review.dmg`) without emitting `aieb-macos-update.json`, and uploads the DMG + `SHA256SUMS-macos.txt` + `macos-release-provenance.json` + `install-mac.sh` / `uninstall-mac.sh` to the `unified-<version>` release (when the release exists).
- **Manual dispatch (`workflow_dispatch`)**:
  - `signed: true` enforces strict signed+notarized release mode (fails if any signing secret/variable is missing).
  - `publish_release: true` uploads the produced macOS assets to `unified-<version>`.

### Required Repository Secrets & Variables for Official Signed macOS Releases

Configure on `delight0517/ai-educational-book`:

- **Secrets**:
  - `TAURI_SIGNING_PRIVATE_KEY` (minisign private key for Tauri updater `.app.tar.gz.sig` — preserve across releases!)
  - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (if the key is password-protected)
  - `APPLE_CERTIFICATE` (base64-encoded `.p12` Developer ID Application certificate)
  - `APPLE_CERTIFICATE_PASSWORD`
  - `APPLE_ID` (Apple account email for `notarytool`)
  - `APPLE_PASSWORD` (app-specific password for notarization)
- **Variables**:
  - `AIEB_UPDATER_PUBLIC_KEY` (matching minisign public key embedded into `plugins.updater.pubkey`)
  - `APPLE_SIGNING_IDENTITY` (e.g., `Developer ID Application: ...`)
  - `APPLE_TEAM_ID`

> [!IMPORTANT]
> If a Windows-only hotfix release is ever published without re-running the macOS release build, carry forward the prior verified `aieb-macos-update.json` onto the new `latest` GitHub release so macOS clients checking `releases/latest/download/aieb-macos-update.json` continue resolving a valid signed archive.

---

## 4. Local macOS Verification Commands

```bash
# Ensure Rust cargo is in PATH
export PATH="$HOME/.cargo/bin:$PATH"

# 1. Release helper & Rust unit tests
node --test scripts/macos-release.test.mjs
cd apps/ai-educational-book-unified/apps/readest-app
cargo test -p Readest --lib

# 2. Frontend build + local ad-hoc macOS app bundle (host arch)
pnpm install --frozen-lockfile
node scripts/setup-simplecc.mjs
pnpm setup-vendors
cp .env.tauri.example .env.tauri
pnpm build
APPLE_SIGNING_IDENTITY='-' node scripts/tauri.mjs build --bundles app --config '{"build":{"beforeBuildCommand":""}}'

# 3. Safe local install & uninstall test
cd ../../../..
./install-mac.sh --close-running --launch
```

*(Note: CI builds `--target universal-apple-darwin` after adding both `aarch64-apple-darwin` and `x86_64-apple-darwin` via `rustup`.)*
