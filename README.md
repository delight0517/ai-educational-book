# AI Educational Book — Windows unified app

This repository contains the Windows **AI Educational Book unified app**, built from the Readest-based frontend and a Tauri v2 desktop wrapper in `apps/ai-educational-book-unified/apps/readest-app`.

The root `AiEducationalBook.csproj` is a separate legacy WPF document round-trip acceptance utility. It is not the executable in the current unified Windows release.

## Source and release versions

- Unified app source version observed in `apps/ai-educational-book-unified/apps/readest-app/package.json`: `0.2.7` (the latest public ZIP remains `unified-0.2.6`).
- Installed executable readback on 2026-12-03 at `%LOCALAPPDATA%\\AI Educational Book\\AiEducationalBook.exe`: `0.2.5`, Windows x64, 94,111,744 bytes, SHA-256 `902105b7bf5a0f128f51c78d229d52ce6bfb1528f04674b74a29bcd23debd8f8`. The current source is `0.2.7`; this file readback does not prove the current source is installed or running.
- The latest public binary release is listed on GitHub Releases. Local source, release assets, and the installed app are tracked as separate versions.

The public 0.2.6 ZIP SHA-256 matched GitHub's asset digest, but its README describes the legacy WPF starter and its only license file is the root MIT license. Static inspection of the executable found Tauri/Wry markers; the archive was not executed. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) for the exact archive inventory and remaining license/SBOM gaps.

## Windows source features

The unified app source includes the reader/library, Writer, AIEB growth and skill-tree tracking, the 3D learning village, the tutor and recall flows, PDF vocabulary review, and EPUB tutor export. The [TODO](TODO.md) records which pieces have focused source tests and which still require an account, service, installed-app, or device check. A source test does not establish that a feature is present in the public release.

External account services remain owner-controlled. Bluecloud belongs to Focus Fense; Selah and Notion integrations retain their current account and data boundaries; no service or device result should be inferred from local tests.

## Windows build and installation

For everyday installation, download the [Windows installer (.exe)](https://github.com/delight0517/ai-educational-book/releases/latest/download/AI-Educational-Book-Setup.exe). It is one runnable installer; you do not need to download a ZIP, extract a folder, or open a PowerShell script. Run the downloaded file and choose **Install**. After installation, choose **Open app** to launch the native Windows app. The browser only downloads the installer; it does not run AIEB inside Chrome.

Use the canonical Tauri pipeline from the app workspace on Windows:

```powershell
$env:NODE_OPTIONS = '--max-old-space-size=8192'
Set-Location 'apps/ai-educational-book-unified/apps/readest-app'
node node_modules/dotenv-cli/cli.js -e .env.tauri -- node node_modules/next/dist/bin/next build --webpack
$env:CARGO_TARGET_DIR = (Join-Path (Get-Location).Path '..\..\..\..\recovery\cargo-target')
node scripts/tauri.mjs build --no-bundle --config '{"build":{"beforeBuildCommand":""}}'
```

Keep `.env.tauri` local and out of source control. Confirm that `recovery\cargo-target\release\AiEducationalBook.exe` contains the embedded frontend and is at least 75 MiB. From the app directory, return to the repository root and promote only through [Install-Windows.ps1](Install-Windows.ps1):

```powershell
Set-Location (Resolve-Path '..\\..\\..\\..')
powershell -NoProfile -File .\\Install-Windows.ps1
```

The installer checks the candidate, runs a visible-window smoke check, and records a rollback path. Never install the root WPF helper as the unified app.

The manual Tauri candidate job uses the tracked non-secret `.env.tauri.example`, builds the standalone executable, generates a source/dependency SPDX SBOM, and packages the executable, optional thumbnail helper, install/uninstall scripts, both repository license texts, current notices, provenance, and checksums into a candidate ZIP. It uploads only that ZIP and its checksum sidecar; it does not publish, install, or sign the app. The workflow has not yet run on GitHub, and clean-machine installation remains unverified.

## License scope

This repository currently contains more than one license scope:

- Root [LICENSE](LICENSE): MIT.
- Unified Readest source [LICENSE](apps/ai-educational-book-unified/LICENSE): GNU AGPL-3.0.

Do not describe the entire repository or unified application as MIT-only. The release-specific SBOM, applicable third-party notices, and the license contents of the public Windows package still need review. Current findings are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Public source and downloads

- [Windows installer (.exe)](https://github.com/delight0517/ai-educational-book/releases/latest/download/AI-Educational-Book-Setup.exe)
- [GitHub source](https://github.com/delight0517/ai-educational-book)
- [GitHub releases](https://github.com/delight0517/ai-educational-book/releases)
- [Download page source](distribution/index.html)

Source and installer candidates are not proof of publication or installation; check GitHub Releases and the local install receipt separately.
