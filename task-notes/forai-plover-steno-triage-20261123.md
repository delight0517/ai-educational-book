# ForAI Plover/Steno read-only triage — 2026-11-23

- BBS task: aieb-forai-plover-steno-triage-20261123.
- Canonical root: C:\\Users\\delig\\Desktop\\app dev\\ai-educational-book (workspace ocws-5c7c78753a52a9464cdc06af).
- Source feedback ID: note-ff70e16d-1dc7-4ced-a6fd-d3abd609316f-d09573bfbc; state queued; target Windows; project key plover_steno; 371 characters.
- User request summary: cross-OS Windows/Mac synchronization in both directions; add an OnlyChat Tutor for questions about setup/app use; route AI via router with low-cost default; produce a beginner path from setup through first stenotype word.
- Verified project match: canonical AIEB root contains apps/ai-educational-book-unified/apps/readest-app/src-tauri/src/plover_steno.rs and lib.rs registers its Plover commands.
- Existing dirty paths observed: apps/ai-educational-book-unified/apps/readest-app/src-tauri/Cargo.toml modified, src/lib.rs modified, src/plover_steno.rs untracked. No active BBS tasks in this workspace at check time. This triage must remain read-only; do not overwrite or adopt these changes without recording full before-state and exact ownership.
- Planned OnlyChat ForAI dispatch: sourceIds restricted to this item; workspace override set to the verified AIEB root; sandboxPolicy=read-only; forceComplex=true so Gemini 3.8 Flash Medium handles the complex cross-OS request. Secom feedback remains excluded.


## Dispatch result and blocker — 2026-11-23

- Manual read-only OnlyChat ForAI dispatch was attempted for this exact source ID with workspace override set to the verified AIEB Git root. OnlyChat rejected it with HTTP 409 reason `workspace-project-mismatch`; no manager run started, feedback remains queued, and no project files changed.
- Policy evidence: `inferWorkspaceProject` only classifies the workspace directory basename. The AIEB root basename `ai-educational-book` does not map to `plover_steno`; manual dispatch also validates that inferred project key, so the override cannot bypass mapping.
- Next safe route: use an explicit configuration workspaceMap entry `plover_steno -> C:\\Users\\delig\\Desktop\\app dev\\ai-educational-book` with `sandboxPolicy=read-only`, after an exact OnlyChat BBS runtime-config reservation. This is distinct from writing any AIEB source; read-only triage only. Secom stays unmapped.
