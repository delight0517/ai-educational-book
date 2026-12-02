# Third-party notices

The Windows release bundles the .NET 8 Windows Desktop runtime and WPF framework
as a self-contained application. Microsoft runtime licensing and notices are
available from Microsoft's .NET documentation and the .NET repository.

The app also uses .NET platform libraries for ZIP/XML processing. No additional
NuGet packages are referenced by the app project. Confirm the exact runtime
component notices and include the release-specific SBOM before public release.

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
