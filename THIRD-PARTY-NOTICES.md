# Third-party notices

This is a preliminary source and package audit, not a complete release notice or SBOM. The current unified Windows application is the Readest-based Tauri v2 app under `apps/ai-educational-book-unified/apps/readest-app`. The root WPF project is a separate legacy document round-trip utility and is not the current unified release application.

The source tree has mixed license scopes: the root `LICENSE` is MIT and the unified app subtree includes a GNU AGPL-3.0 `LICENSE`. The public Windows ZIP checked on 2026-12-03 includes only the root MIT license, not the nested AGPL license, third-party notices, or a release-specific SBOM. Do not treat this document as clearance to publish that package.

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
