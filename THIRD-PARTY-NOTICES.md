# Third-party notices

## 0.2.7 Windows / Microsoft Store license & notice reconciliation — 2026-12-14

This section reconciles the mixed repository licenses, JavaScript/npm SBOM inventory, and Rust/Cargo compiled dependencies for the unified Windows Tauri v2 release (`0.2.7` / `0.2.7.0`, Microsoft Store MSIX submission `1152921505702619646`).

### 1. Mixed source & distribution license scope

- **Root repository (`LICENSE`) — MIT License**: applies to root wrapper scripts (`Install-Windows.ps1`, `Uninstall-Windows.ps1`, `Release-Windows.ps1`, `scripts/`), root documentation, and the legacy WPF round-trip utility (`AiEducationalBook.csproj`).
- **Unified desktop application (`apps/ai-educational-book-unified/LICENSE`) — GNU AGPL-3.0**: applies to the Readest-based Tauri v2 desktop application (`AiEducationalBook.exe`), the thumbnail shell helper (`readest_thumbnail.dll`), and internal workspace crates (`Readest@0.2.2`, `tauri-plugin-native-bridge@0.1.0`, `tauri-plugin-native-tts@0.1.0`, `windows_thumbnail@0.1.0`).
- **Packaged license & notice bundle**: `AI-Educational-Book-0.2.7.0-x64.msix` (and the Windows release packaging pipeline in `scripts/windows-release-lifecycle.psm1`) ships both `LICENSE.txt` (MIT) and `LICENSE-AGPL-3.0.txt` (GNU AGPL-3.0), along with `THIRD-PARTY-NOTICES.md` and `SBOM.spdx.json`. Corresponding source code is publicly available at `https://github.com/delight0517/ai-educational-book`.

### 2. JS/Node production inventory reconciliation (`artifacts/release-windows-x64/SBOM.spdx.json`)

The SPDX-2.3 SBOM (`created: 2026-12-06T01:55:19Z`, `Tool: pnpm-licenses-spdx-generator`) records **998** entries (`AI-Educational-Book@0.2.7` declared as `MIT AND AGPL-3.0-only`, plus **997** workspace/npm dependency records):

- **Permissive core (991 records)**: `MIT` (696), `Apache-2.0` (145), `ISC` (61), `BSD-3-Clause` (34), `MIT OR Apache-2.0` (20), `BSD-2-Clause` (16), `BlueOak-1.0.0` (6), `BSD` (3), `Apache-2.0 OR MIT` (2), `(MIT AND Zlib)` (1, `pako@1.0.11`), `0BSD` (1), `CC-BY-4.0` (1), `CC0-1.0` (1), `MIT-0` (1), `Unlicense` (1), plus dual-licensed permissive selections (`json-schema@0.4.0`: `AFL-2.1 OR BSD-3-Clause` -> `BSD-3-Clause`; `type-fest@5.6.0`: `MIT OR CC0-1.0` -> `MIT`).
- **`khroma@2.1.0` (`NOASSERTION` in SBOM)**: verified via installed `node_modules/.pnpm/khroma@2.1.0/node_modules/khroma/LICENSE` as **MIT** (`Copyright (c) 2019-present Fabio Spampinato, Andrew Maney`).
- **`jszip@3.10.1` (`MIT OR GPL-3.0-or-later`)**: reconciled under the **MIT** option.
- **`dompurify@3.4.17` (`MPL-2.0 OR Apache-2.0`)**: reconciled under the **Apache-2.0** option.
- **`lightningcss@1.32.0` & `lightningcss-win32-x64-msvc@1.32.0` (`MPL-2.0`)**: CSS build/minification tooling used during `next build`; native `.node` binaries are not bundled inside the MSIX.
- **`@img/sharp-win32-x64@0.35.5` (`Apache-2.0 AND LGPL-3.0-or-later`)**: optional Next.js server/build-time image optimizer; `apps/ai-educational-book-unified/apps/readest-app/next.config.mjs` sets `output: 'export'` and `images: { unoptimized: true }` for Tauri builds, so `sharp` is not shipped inside `out/`, `AiEducationalBook.exe`, or the MSIX.

### 3. Rust / Cargo compiled dependency reconciliation (`x86_64-pc-windows-msvc`)

`cargo metadata --format-version 1 --filter-platform x86_64-pc-windows-msvc` resolves **705** crates for `apps/ai-educational-book-unified/Cargo.toml` (`AiEducationalBook.exe`) and **57** crates for `extensions/windows-thumbnail/Cargo.toml` (`readest_thumbnail.dll`):

- **Permissive crates**: 690 of 705 main-workspace crates (and 56 of 57 `windows_thumbnail` crates) carry permissive licenses (`MIT OR Apache-2.0` 314, `MIT` 160, `Apache-2.0 OR MIT` 77, `MIT/Apache-2.0` 33, `Unicode-3.0` 18, `Apache-2.0` 13, `Unlicense OR MIT` 9, `BSD-3-Clause` 9, `Apache-2.0/MIT` 6, `CC0-1.0` 6, plus `Zlib`, `ISC`, `BSL-1.0`, `CDLA-Permissive-2.0`, `0BSD`, and permissive combinations).
- **`MPL-2.0` crates (compatible with `AGPL-3.0` per MPL-2.0 §3.3 Secondary License)**: `cssparser` (`0.36.0`, `0.37.0`), `cssparser-macros` (`0.6.1`, `0.7.0`), `dtoa-short` (`0.3.5`), `dwrote` (`0.11.5`), `option-ext` (`0.2.0`), `selectors` (`0.36.1`, `0.38.0`), and `htmlescape` (`0.3.1`, `Apache-2.0 / MIT / MPL-2.0`).
- **Unlabeled (`NONE` / empty `license` metadata) crates reconciled by source inspection**:
  - `cfg_block@0.1.1`: crate `LICENSE` file specifies **Apache-2.0** (`Copyright 2022 Trevor Gross`).
  - `localsend@0.1.0` (`https://github.com/readest/localsend`, rev `1609ca7cd5689e10cc4703e7ce178513e5d95b11`): repository `LICENSE` file specifies **Apache-2.0**.
  - `Readest@0.2.2`, `tauri-plugin-native-bridge@0.1.0`, `tauri-plugin-native-tts@0.1.0`, and `windows_thumbnail@0.1.0`: internal workspace crates governed by `apps/ai-educational-book-unified/LICENSE` (**GNU AGPL-3.0**).

---

## Historical preliminary audit (2026-12-03, pre-0.2.7)

This historical section is preserved for audit trail; it covered the earlier `0.2.5`/`unified-0.2.6` ZIP state prior to the `0.2.7` MSIX build and the 2026-12-14 reconciliation above.

## Readest workspace production dependency inventory — 2026-12-03

Running `pnpm licenses list --prod --json` from
`apps/ai-educational-book-unified` reported 935 installed package-license
records across 22 declared license expressions. This reflects installed
workspace production dependency metadata; it is not an SBOM of the exact
Windows release payload and does not prove that every listed package is shipped.

The inventory's only `Unknown` license metadata entry is
`khroma@2.1.0`; its official upstream README identifies MIT:
https://github.com/fabiospampinato/khroma. The inventory includes MPL-2.0 and
`Apache-2.0 AND LGPL-3.0-or-later` expressions, whose applicable notices and
distribution obligations still need package-by-package review.
The dev-only `css-value@0.0.1` is outside the production inventory; its
upstream README identifies MIT:
https://github.com/reworkcss/css-value.

Before publication, generate a release-specific SBOM, include required license
texts/notices for the packages actually shipped, and finish the source-release
audit for credentials, personal paths, and private samples. This preliminary
inventory is not a complete legal or source-content clearance.

## Public Windows release archive audit — 2026-12-03

The latest public GitHub release checked was [`unified-0.2.6`](https://github.com/delight0517/ai-educational-book/releases/tag/unified-0.2.6), published 2026-11-26. Its `AI-Educational-Book-Windows-x64.zip` asset is 60,428,174 bytes and declares SHA-256 `1d13cf527b47eecfe4edca07da0b89766454b3baab3e4233de74bd2cab0904a0`. The locally downloaded archive matched that digest. Read-only ZIP inventory found exactly five entries: `AiEducationalBook.exe`, `Install-Windows.ps1`, `LICENSE`, `README.md`, and `SHA256.txt`; it contains neither `THIRD-PARTY-NOTICES.md` nor an SBOM. No archive contents were executed. This confirms a gap in the currently published package; it does not establish the license inventory of the binary's actual dependency payload. Keep the release-specific SBOM, applicable notices, and source-content audit unchecked until a corrected candidate is assembled and verified.


## Unified app source and public release license audit — 2026-12-03

The repository has distinct source license files: root `LICENSE` is MIT, while `apps/ai-educational-book-unified/LICENSE` is GNU AGPL-3.0. The unified app package identifies as `@readest/readest-app`, version 0.2.5, and its Tauri configuration uses that package version. Do not describe the entire repository or unified app as MIT-only; the exact license scope of project-specific changes needs review.

The latest public release checked was [`unified-0.2.6`](https://github.com/delight0517/ai-educational-book/releases/tag/unified-0.2.6). Its Windows ZIP matched the official SHA-256 `1d13cf527b47eecfe4edca07da0b89766454b3baab3e4233de74bd2cab0904a0`. The archive has five entries: `AiEducationalBook.exe`, `Install-Windows.ps1`, `LICENSE`, `README.md`, and `SHA256.txt`. Its only license entry is the root MIT text; it omits the nested AGPL-3.0 license, third-party notices, and an SBOM. The embedded README describes the WPF/.NET starter, whereas the executable's static strings include `Tauri`, `tauri::`, and `wry::`; the same markers appear in the locally installed 0.2.5 executable. These are read-only metadata/string checks; neither executable was run for this audit.

The Windows CI workflow keeps the legacy WPF helper job on pushes/pull requests and adds a manual Tauri candidate job using the tracked non-secret Tauri environment example. The workflow now packages the executable, optional thumbnail helper, installer/uninstaller scripts, both repository license texts, this notice inventory, an SPDX source/dependency SBOM, provenance, and checksums. It has not run; the archive has not been reviewed, installed, signed, or published. The public download page still describes v1.0.0/.NET and the published 0.2.6 ZIP does not include a signing certificate. Keep license applicability, exact binary notices, clean install, and corrected public release copy open.


## Installed workspace package license details — 2026-12-03

A fresh `pnpm licenses list --prod --json` from `apps/ai-educational-book-unified` reported 935 installed package records across 22 license expressions. The inventory identifies:

- `@img/sharp-win32-x64@0.35.5`: `Apache-2.0 AND LGPL-3.0-or-later`. Its installed package has a `LICENSE` file whose text identifies Apache-2.0; the LGPL component's complete notice/source obligations and whether this native package ships in the candidate still need review.
- `lightningcss@1.32.0` and `lightningcss-win32-x64-msvc@1.32.0`: `MPL-2.0`; both installed packages contain a `LICENSE` file.
- `khroma@2.1.0`: package metadata says `Unknown`, while the installed package's `LICENSE` file contains the MIT license.
- The all-dependencies inventory (including development dependencies) reported 1,467 records across 27 expressions and additionally flags dev-only `css-value@0.0.1`. Its installed package has no license field or license file; the [upstream README](https://github.com/reworkcss/css-value) contains MIT terms and the 2013 copyright.

These are installed-workspace metadata and package-file checks, not a report of the exact Windows candidate's shipped dependencies. No candidate SBOM or clean package install has been produced; do not treat this section as legal clearance or a complete license bundle.
