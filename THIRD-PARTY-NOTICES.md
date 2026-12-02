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
