# AIEB editor simplification — 2026-12-11

- BBS task: `bb-7d2e0828-b0d2-4d1a-8c12-31b0eef6f885`
- Codex session: `01a263ff-5fe5-7230-8aeb-05b0a4856afc`
- Canonical source: `C:\Users\delig\Desktop\app dev\ai-educational-book`
- Baseline commit: `cf6fdd9f7aefc1ba0826cc4c2f7c3b8aa34042f8`
- Initial working tree count: 302 changed paths; existing user changes were preserved.

## Source changes

- `apps/ai-educational-book-unified/apps/readest-app/src/app/writer/page.tsx`
- `apps/ai-educational-book-unified/apps/readest-app/src/components/writer/NotionTopRibbon.tsx`
- `apps/ai-educational-book-unified/apps/readest-app/src/components/writer/NotionFloatingToolbar.tsx`
- `apps/ai-educational-book-unified/apps/readest-app/src/components/writer/HighlightMarkdown.tsx`

The writer now opens its existing editable text surface in the read-style mode. The separate 집필/읽기 buttons, undo button, editor word/character count displays, AI 첨삭/피드백 toolbar buttons, and lower Plover strip are hidden. Redo and keyboard undo/redo history remain available. Plover services and the separate Plover panel remain in place.

Paragraph alignment is stored as `<!-- aieb-align:left|center|right -->` Markdown metadata in the document body. Existing autosave and document reopen flows persist it; the Markdown preview applies the alignment to the paragraph renderer. No saved documents or history records were deleted.

## Verification

- `pnpm exec biome check --formatter-enabled=false src/app/writer/page.tsx src/components/writer/NotionTopRibbon.tsx src/components/writer/NotionFloatingToolbar.tsx src/components/writer/HighlightMarkdown.tsx` — passed (exit 0).
- `git diff --check -- [four source paths]` — passed (exit 0).
- `pnpm exec tsc --noEmit --pretty false` — still exits 1 on two unrelated issues: unused `RECENT_BOOK_MAX_AGE_MS` in `src/app/reader/components/ReadingStatsTracker.tsx`, and missing declaration for `@pdfjs/pdf.worker.min.mjs` in `src/services/chat/chatContextService.ts`. No AIEB writer/alignment TypeScript errors remain.
- Automated UI tests were not run. No build, install, launch, or physical desktop interaction was performed; installed/runtime behavior is unverified.
