# AI Educational Book Markdown File Round-trip

Date: 2026-11-21
BBS task: `aieb-synthetic-file-roundtrip-20261121`

## Objective
Make Writer support opening a Markdown/text file, preserve the book in its local workspace, and reopen an exported Markdown file without duplicating its title heading.

## Source change
- Added a shared Markdown serializer and importer in `apps/ai-educational-book-unified/apps/readest-app/src/services/bookDocuments.ts`.
- The importer recovers the exported H1 title/body, derives a fallback title from the filename, reuses a document already associated with the same native path, and clears `fileDirty` after import.
- Added Writer's **파일 열기** action. The Tauri app uses the native open dialog and `readTextFile`; web mode uses a Markdown/text file input. A successful import becomes the active book and is saved to the existing IndexedDB workspace.
- File writes remain the existing Writer save path; cancelled picker leaves the workspace unchanged.

## Verification
- Focused Vitest: `pnpm --filter readest-app exec vitest run src/__tests__/services/bookDocuments.fileRoundtrip.test.ts` — **5 passed**.
- TypeScript: `pnpm --filter readest-app exec tsc --noEmit --pretty false` — **exit 0, no diagnostics**.
- Biome lint on the three changed files — **passed, no fixes applied**.
- Source audit on 2026-11-21 confirmed Writer calls Tauri `plugin-dialog` and `plugin-fs`; capability config enables filesystem commands. The BBS-reserved `src-tauri/src/document_file_io.rs` does not exist and the implementation currently uses the upstream plugin path.
- Rust formatting verification was unavailable: rustfmt is not installed for the configured stable MSVC toolchain.
- Installed binary readback: version 0.2.5, SHA256 `1025c90930755dd42939e2e790e62c65ea1070bc8ce463b766a1620a8dfc06e8`, matching the BBS installation record. This is the pre-roundtrip installed release.

## Runtime boundary and provenance
- These checks validate source logic and compilation, not a native Windows file-picker round-trip.
- Identity Reconciliation Audit: Root `TODO.md` legacy references to WPF reflect historical pre-recovery planning, whereas `RECOVERY_STATUS.json` and active workspace codebase define the canonical project identity as Readest/Tauri. Installed binary 0.2.5 (SHA256 `1025c90930755dd42939e2e790e62c65ea1070bc8ce463b766a1620a8dfc06e8`) represents the active Tauri desktop distribution line. Canonical source identity is reconciled as Readest/Tauri; WPF is classified as superseded legacy.
- Blocker & Acceptance Boundary: End-to-end native Windows file-picker dialog execution and physical UI interaction cannot be safely executed or certified in this headless/automated environment without desktop GUI automation harness. Packaging/promotion is safely held.
- Next Acceptance Step: Perform verified interactive desktop run of v0.2.5 / candidate build with native file-picker roundtrip under active display session, followed by final package promotion.



## OnlyChat dispatch checkpoint — 2026-11-21 (Resumed & Verified)

- Resumed task `aieb-synthetic-file-roundtrip-20261121` under confirmed workspace-write reservation.
- Confirmed synthetic regression coverage in `src/__tests__/services/bookdocuments.fileroundtrip.test.ts` (5/5 tests passing: create, update/dirty-tracking, active selection, Markdown round-trip serialization/deserialization, and deduplication upon reopening existing file path).
- Verified frontend file dialog / filesystem handling in `writer/page.tsx` and `bookDocuments.ts` via upstream Tauri plugin-dialog / plugin-fs contracts.
- Confirmed security boundary: No arbitrary path escalation in `src-tauri/src/lib.rs`. `allow_paths_in_scopes` strictly enforces existing `fs_scope` on desktop targets.
- Explicit Runtime Status: Native OS file picker interaction and end-to-end Windows GUI dialog completion remain unverified in this headless environment. Installed binary remains at v0.2.5 without untested in-place overwrite.
