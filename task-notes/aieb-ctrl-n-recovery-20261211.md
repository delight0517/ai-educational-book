# AIEB Ctrl+N recovery fix — 2026-12-11

- BBS task: `bb-0ad49082-1103-4582-8fc3-0b689e4b47e4`
- Codex session: `01a2641f-1c1f-73c1-8d82-cf73ee7eb8e0`
- Canonical source: `C:\Users\delig\Desktop\app dev\ai-educational-book`
- App: `apps/ai-educational-book-unified/apps/readest-app`
- Initial total changed-path count: 306 observed; existing work was preserved.

## Diagnosis

The writer keeps live text in the title/body DOM fields and synchronizes edits into its workspace on a 450 ms debounce. `createBook()` previously changed the active document immediately and never awaited `flushSave()`. Switching the active ID reinitialized the editor from a new empty document before that debounce/persistence completed. The previous document's emergency localStorage mirror could then be newer than IndexedDB, so opening it again showed the crash-recovery banner. This is source-level reproduction in a synthetic writer test; no real user document or app data was opened or changed.

The banner appears when an active document's emergency mirror differs from its IndexedDB title/body and the mirror body is longer than the stored body, or stored body is empty. The mirror is retained; dismissing the banner does not delete it. Ctrl+N was already intercepted on a single window keydown listener with `preventDefault()`; no second new-book handler or repository-level Ctrl+N duplicate was found.

## Changes

- `src/app/writer/page.tsx`: serialize Ctrl+N creation; call `flushSave()` first and switch only after IndexedDB and any linked Markdown file write succeed. A failed/uncertain save leaves the current editor and emergency mirror intact. Repeated key events while a save is pending cannot create duplicate books.
- Ctrl+N remains active while the writer title/body is focused. In dialogs and unrelated form controls it is consumed without creating a document, and browser default new-window behavior is prevented.
- `src/__tests__/app/writer-recovery.test.tsx`: added coverage for saving live DOM text before switching, IndexedDB failure preserving the current editor, and one-shot writer handling versus modal form focus. Existing crash-mirror/restore coverage remains.
- Existing dirty changes in `bookDocuments.ts` and `DocumentRecoveryStore.ts` were reviewed read-only and preserved.

## Verification

- Regression selection `pnpm exec vitest run src/__tests__/app/writer-recovery.test.tsx --testNamePattern='Ctrl\\+N|crash mirror' --testTimeout 10000`: passed, 5 tests (7 skipped).
- Biome on the two changed files: passed.
- `git diff --check` on the changed source/test: passed.
- Whole TypeScript check still reports two existing out-of-scope errors: unused `RECENT_BOOK_MAX_AGE_MS` in `ReadingStatsTracker.tsx`, and missing declaration for `@pdfjs/pdf.worker.min.mjs` in `chatContextService.ts`.
- Running the entire existing `writer-recovery.test.tsx` file yields 11 passing tests and one unrelated stale UI assertion: it expects a share button titled `이 앱 공유하기`, absent from the already-dirty writer UI. The targeted recovery/Ctrl+N selection passes.
- No production build, installation, or runtime launch was performed. The source tree has extensive pre-existing dirty work and no isolated UI smoke destination was verified. User data was not reset or modified.
