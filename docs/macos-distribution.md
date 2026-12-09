# AI Educational Book for macOS

The macOS disk image contains a universal app for Apple Silicon and Intel Macs running macOS 12 or later. Open the DMG, drag **AI Educational Book** into **Applications**, then launch it from Applications. Quit the app with Command-Q before replacing it.

To uninstall, quit the app and run `Uninstall-macOS.command` from the installer in Terminal, or move the app to Trash in Finder. This preserves books, conversations and settings. To restore the removed app, move it back to Applications.

## Shared development

AIEB's desktop app uses the same React views, TypeScript logic, Rust code and locale catalogs on Mac and Windows. Work in `apps/ai-educational-book-unified/apps/readest-app`. Add UI strings through the existing translation hook and update `public/locales/<locale>/translation.json` once. Run `pnpm i18n:extract` from the app directory when adding new keys. Use platform-specific code for native actions such as window behavior, file access, installation and signing. Add platform differences to the shared interface so both builds use the same data model and feature code.

The macOS distribution workflow builds the shared app from the same revision as the Windows workflow. Pull requests get a review DMG. A review DMG uses an ad-hoc signature and has no update feed. It is intended for build verification.

## Official release

1. Configure the repository with `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_PASSWORD` and `TAURI_SIGNING_PRIVATE_KEY` secrets. If the Tauri signing key has a password, add `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Set `APPLE_SIGNING_IDENTITY`, `APPLE_TEAM_ID` and `AIEB_UPDATER_PUBLIC_KEY` as repository variables. Preserve the update signing key across releases.
2. Run **macOS distribution** on `main` with **signed** enabled. It checks the app signature, notarization ticket and both architectures before creating the DMG. Download the artifacts and verify `SHA256SUMS`.
3. Add the release DMG, signed update archive and signature, and `aieb-macos-update.json` to the shared GitHub release tagged `unified-<package version>` at the commit in `BUILD.txt`. Validate on a Mac before publishing. Test fresh install, launch, updates from the prior signed release, Quit and uninstall with test books/settings. Reinstall the previous verified installer if an update fails.
4. Keep the macOS update manifest attached to the latest stable release even when publishing a Windows-only revision. If the Mac build did not change, carry forward the prior manifest as-is so its URL still identifies the verified archive. The macOS app checks this feed and installs only archives accepted by its bundled Tauri public key. The existing update dialog asks the user before installing.

The public repository includes the source and license notices for both platforms. No account credentials or development environment file are required to build the review candidate.
