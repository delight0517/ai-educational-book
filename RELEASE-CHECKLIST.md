# Public release checklist

- [x] Create/confirm the official GitHub repository and owner.
- [x] Confirm project name, public visibility, maintainers, issue policy, and release permissions.
- [ ] Reconcile mixed source licensing: root LICENSE is MIT; the unified Readest/Tauri source includes an AGPL-3.0 LICENSE. Confirm applicable terms and include required license materials.
- [ ] Review exact bundled source/runtime notices and transitive licenses. The manual Tauri job now adds an SPDX source/dependency SBOM and packages the current notice inventory, but the generated SBOM has not been inspected or reconciled against the built binary.
- [ ] Remove local paths, private book content, credentials, generated build files, and user-specific artifacts from version control.
- [ ] Run and verify the manual Tauri/Readest Windows candidate job. It now creates a ZIP with installer/uninstaller scripts, both repository license texts, current notices, an SPDX SBOM, provenance, and checksums. The workflow has not run; verify the archive and perform install/upgrade/rollback/uninstall checks on a clean Windows account before checking this item.
- [ ] Keep a separate clean build/test job for the legacy WPF headless round-trip utility.
- [ ] Obtain a CA-issued trusted code-signing certificate; current EXE/installer signatures are self-signed and untrusted by default.
- [ ] Test install, upgrade, rollback, and uninstall on a clean Windows account while preserving user data.
- [ ] Publish a corrected Tauri release bundle with matching source/license files, notices, install instructions, checksum/signature status, and accurate release notes. The public 0.2.6 ZIP currently contains only the root MIT LICENSE; see THIRD-PARTY-NOTICES.md.
- [ ] Configure the in-app update feed only to the verified official repository and release asset types.
- [x] Publish an initial responsive download page and Windows x64 ZIP with a latest-release link and SHA-256 data.
- [ ] Correct and republish the page/package after resolving the Tauri/WPF documentation mismatch and mixed MIT/AGPL license contents.
- [x] Confirm official GitHub repository owner and public hosting scope (`delight0517/ai-educational-book`).
- [ ] Obtain approved Focus Fense/Bluecloud, Only Chat/3F Browser, and Secom Career Desk integration contracts; don't advertise these bridges as available until the adapters work end to end.

## macOS & Windows–Mac synchronized release

- [x] Add macOS build/release GitHub Actions workflow (`.github/workflows/macos.yml`) and release metadata/manifest helper (`scripts/macos-release.mjs`) synced to `package.json` and `unified-*` release tags.
- [x] Add safe macOS install/uninstall scripts (`install-mac.sh`, `uninstall-mac.sh`, `scripts/Uninstall-macOS.command`) preserving user books and settings, and gate unsigned builds cleanly with `AIEB_MACOS_SIGNED_UPDATE`.
- [ ] Configure GitHub repository secrets (`TAURI_SIGNING_PRIVATE_KEY`, `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_ID`, `APPLE_PASSWORD`) and variables (`AIEB_UPDATER_PUBLIC_KEY`, `APPLE_SIGNING_IDENTITY`, `APPLE_TEAM_ID`) for notarized macOS releases and Tauri auto-updates.
- [ ] Run a signed `workflow_dispatch` or `unified-*` tag release on GitHub Actions, verify `aieb-macos-update.json` + `.app.tar.gz.sig` + notarization (`xcrun stapler validate`), and complete an end-to-end auto-update test on macOS from `N` to `N+1`.

`publish/`, `bin/`, and `obj/` are excluded from source; the reviewed release ZIP is attached only to the versioned GitHub release.
