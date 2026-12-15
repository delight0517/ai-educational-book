# Public release checklist

- [x] Create/confirm the official GitHub repository and owner.
- [x] Confirm project name, public visibility, maintainers, issue policy, and release permissions.
- [x] Reconcile mixed source licensing: root LICENSE is MIT; the unified Readest/Tauri source includes an AGPL-3.0 LICENSE. Both `LICENSE.txt` (MIT) and `LICENSE-AGPL-3.0.txt` (GNU AGPL-3.0) are packaged in `AI-Educational-Book-0.2.7.0-x64.msix` and documented in `THIRD-PARTY-NOTICES.md` (reconciled 2026-12-14).
- [x] Review exact bundled source/runtime notices and transitive licenses. Reconciled `artifacts/release-windows-x64/SBOM.spdx.json` (998 JS/monorepo records) plus Cargo metadata (705 main + 57 thumbnail Rust crates for `x86_64-pc-windows-msvc`), including `khroma@2.1.0` (MIT), `cfg_block@0.1.1` (Apache-2.0), `localsend@0.1.0` (Apache-2.0), `MPL-2.0` secondary-license compatibility, and non-inclusion of `sharp` / `lightningcss` native binaries in the static Tauri export (`THIRD-PARTY-NOTICES.md`, 2026-12-14).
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

`publish/`, `bin/`, and `obj/` are excluded from source; the reviewed release ZIP is attached only to the versioned GitHub release.
