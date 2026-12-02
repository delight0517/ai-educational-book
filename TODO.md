# AI Educational Book — Product TODO

Project: `ai-educational-book-windows` (Windows WPF app)
Canonical source: this folder. Current install: `%LOCALAPPDATA%\AI Educational Book`.
Owner: `/root` (current Codex task); source work is serialized through `work/01-AIEB-WIN-001.md`.
Status updated: 2026-11-10.

## Requested product roadmap

### 1. Service integrations and blog publishing — Planned
- [ ] Integrate with Only Chat's 3F Browser (Only Chat's dedicated browser) through its supported local/API contract; display truthful connection state.
- [ ] Reuse the existing Secom Career Desk web-posting system through an approved API/plugin/IPC contract. The app should hand off a finished-book post payload and display the resulting destination/status without copying or replacing Secom's publishing engine.
- [ ] Add destination selection, formatted preview, publish action/status, safe idempotent retry, and canonical post URL. Start in a test/draft destination.
- [ ] Require explicit confirmation for external publication until a clearly scoped user automation rule with visible state/stop controls exists.
- [ ] Keep credentials in the owning app or Windows-protected storage; don't copy Focus Fense, Only Chat, or Secom secrets into this app.
- [ ] Add safe retries/idempotency and show the canonical post URL/result. Keep provider credentials in Windows-protected credential storage, not source or plain-text settings.
- [ ] Verify with a private/test blog or draft-only mode before enabling live publishing.

### 2. Shareable books and synchronized files — Planned
- [ ] Decide the share format and collaboration semantics (exported EPUB/PDF/Docx vs shared editable project; who can read/edit; version conflict behavior).
- [ ] Design a portable book package with content, metadata, assets, and version history; keep local originals and backups.
- [ ] Use the user's clarification: Bluecloud sign-in is handled in FF Focus Fense. Identify its approved sync/share API, account permissions, and ownership boundary.
- [ ] Implement opt-in upload, invite/link permissions, revoke access, sync status, conflict handling, and recovery. Verify with two test accounts/devices before sharing real books.

### 3. Open-source, one-download distribution — Published v1.0.0
- [x] Establish canonical public GitHub repository, owner/org, MIT license, and release policy.
- [ ] Review dependency licenses and remove secrets/personal paths/sample private content.
- [ ] Create a reproducible one-download Windows package with installer/uninstaller, architecture/runtime requirements, checksums, and release notes; document build-from-source.
- [ ] Add CI build and clean-machine/sandbox install verification. Publish only after repository ownership and release contents are confirmed.

### 4. FF Focus Fense / Bluecloud account — Planned
- [ ] Reuse FF Focus Fense's Bluecloud account and login flow; the book app must not create a parallel account system.
- [ ] Obtain the supported handoff/status contract, API scopes, consent UX, token refresh/revocation behavior, and data-retention rules from Focus Fense's owner.
- [ ] Implement user-initiated “Connect using Focus Fense,” cancel/disconnect/status, and minimum required book sync/share scopes. Leave secrets in the owning app/OS credential store.
- [ ] Verify with a dedicated test account and two devices before uploading real books.

### 5. GitHub update prompt and download button — Planned
- [ ] Establish the official repository/release channel and signing/checksum trust policy.
- [ ] Add unobtrusive bottom-right update status/button; show current and available versions, release notes, and download progress.
- [ ] Query releases without credentials where possible; verify downloaded package against trusted signature/checksum before offering installation.
- [ ] Preserve drafts/settings/account state; block update during saves, uploads, authentication, or active chat. Provide cancel, restart-later, rollback, and visible update status.
- [ ] Test no-update, new-release, bad-checksum, interrupted-download, cancel, and rollback cases before enabling updates.

### 6. Download website and all-in-one Windows package — Published
- [x] Publish an attractive responsive download page with a real Windows x64 package link, version, installation steps, feature/status table, and transparent integration requirements.
- [x] Bundle the current self-contained Windows app, signed installer, certificate, checksums, and quick-start instructions in one ZIP; verify package integrity.
- [ ] Include all application-owned features and required runtime in the package; connect optional AI/services only through their owning apps and supported adapters.
- [ ] Do not claim the package includes all AI models or every external account service. The current AI feature is the Only Chat adapter, which uses the provider configured in Only Chat after the user connects and sends a message. Bluecloud/Secom/3F integrations require their owners' contracts.
- [x] Deploy the page/package to the official GitHub Pages/release site.

### 7. Authenticode signing — Self-signed; publisher trust not established
- [x] Sign EXE and installer with app-specific self-signed certificate; publish public certificate and thumbprint for integrity/source verification.
- [ ] Replace self-signed certificate with a CA-issued trusted code-signing certificate so Windows validates the publisher and SmartScreen trust can be established.

## Current product foundation
- [x] Windows editor/reader shell; DOCX text import; RTF save; module reload seam.
- [x] Only Chat local connector module; user-initiated messages only, read-only request mode, no saved bridge secret.
- [x] Desktop shortcut points to the current installed executable.
- [ ] User-reported first-launch failure fix has passed hidden checks and was installed, but visible open/interaction was not yet confirmed by user.
- [ ] Headless export/import regression route (Task `aieb-runtime-acceptance-20261120`): Add non-modal programmatic serialization/deserialization IPC or CLI route to bypass physical OS modal file dialogs (`IFileDialog`) for automated end-to-end document verification without desktop input.

## Current task limits and safety
- User clarified: Bluecloud login belongs to FF Focus Fense; 3F Browser is Only Chat's dedicated browser; Secom Career Desk owns an existing web posting system to share. Its shortcut resolves to `C:\Users\delig\AppData\Local\Programs\secom-career-desk\Secom Career Desk.exe`; its internals remain untouched.
- The official GitHub owner/repository and release-signing trust root are unresolved. The local page/package can be prepared but public hosting/release remains pending.
- External publication, account creation, OAuth, file upload/share, public GitHub release, and update installation are not authorized by this roadmap entry; implement preview/sandbox/local flows first and use explicit user-owned actions for real external side effects.
- Source/build verification can continue in disjoint paths. Do not claim these integrations are implemented until exercised against their real service in a test account.

See `../../work/01-AIEB-WIN-001.md` for origin, ownership, checkpoints, and integration sequence.

## Implementation order and ownership
1. Prepare the local one-download Windows package and download page.
2. Obtain approved integration contracts from Focus Fense (Bluecloud), Only Chat (3F Browser), and Secom Career Desk (posting system).
3. Implement account connection and sync metadata/permissions with dedicated test accounts.
4. Implement draft/preview publishing and explicit publish confirmation for each supported blog.
5. Add share invitations, revocation, version conflict resolution, and offline sync.
6. Add the bottom-right update prompt/download/apply flow after verified releases exist.
7. Produce one signed/checksummed public bundle, verify clean install and upgrade, then publish source/release.

Task owner and exact writable paths for active changes are recorded in `../../work/01-AIEB-WIN-001.md`. The installed app process at PID 3032 is protected until its session state is known. Current checkpoint changes only this TODO, README, `.gitignore`, LICENSE, THIRD-PARTY-NOTICES, and RELEASE-CHECKLIST; there are no source edits for these planned features yet.

## Open-source signed release task (2026-11-10)
- User explicitly asked to sign the Windows build and publish it as open source.
- Project: ai-educational-book-windows; source: this folder; release candidate: `distribution/AI-Educational-Book-Windows-x64.zip`; owner `/root`.
- Preflight: GitHub CLI is authenticated to account `delight0517` with `repo` and `workflow` scopes. No git remote/repository is configured here. No code-signing certificate with a private key was found in CurrentUser/My or LocalMachine/My. Existing package is unsigned.
- Exact paths for this turn: `outputs/AI-Educational-Book/TODO.md`, `RELEASE-CHECKLIST.md`, and new public release metadata/CI files in this project root. Existing binary/package/installer/UI source remain frozen until release signing choice and signature method are established. No user personal private key or purchased certificate is present.
- Allowed action: create the official public GitHub repository for this project using authenticated `delight0517` only if exact repo name is available; create a clean source-release allowlist excluding local binaries, outputs, personal workspace paths, and user content; publish a GitHub release only with truthful “unsigned” status unless a trusted signing certificate is supplied.
- User-provided signing intent does not provide a CA-issued code-signing certificate/private key. Do not generate a self-signed cert and call it trusted Windows publisher signing. A self-signed signature may be prepared as optional integrity metadata only if explicitly useful, but won't remove SmartScreen warnings.
- Verification: inspect repository visibility, files and release assets; calculate/publish SHA-256; distinguish public source, binary release, signature, and installed app verification. No user account, cloud, or blog service side effects.

## 2026-11-24 — AIEB Unbundled Binary Recovery & Permanent Build/Install Guardrails (task bb-5d1ddabf)

- Root cause of launch failure: an unbundled `49,188,864`-byte `cargo build --release` binary (missing `tauri/custom-protocol` static `out/` assets) overwrote `%LOCALAPPDATA%\AI Educational Book\AiEducationalBook.exe` and left headless zombie processes holding `tauri-plugin-single-instance`.
- Hardened `apps/ai-educational-book-unified/apps/readest-app/package.json`: switched `build`, `build-web`, and `build-tauri` to `next build --webpack` (preventing Next 16.4.2 Turbopack hangs).
- Hardened `Install-Windows.ps1`: enforces minimum embedded binary size gate (`>= 75 MiB` / `78,643,200` bytes), terminates headless zombies (and visible instances with `-CloseRunning`), runs an isolated pre-promotion Win32 visible-window smoke test (`WEBVIEW2_USER_DATA_FOLDER`, `>= 400x300` within 15s), performs atomic rollback backup to `recovery/install-rollback/`, and records `install-receipt.txt`.
- Documented mandatory webpack + `tauri.mjs build --no-bundle` + `Install-Windows.ps1` release workflow in `AGENTS.md`.
- Rebuilt static export (`out/`, 30 pages) + embedded Tauri binary (`93,085,696` bytes), passed pre-promotion smoke check (`>= 400x300`), promoted to `%LOCALAPPDATA%\AI Educational Book\AiEducationalBook.exe` (`SHA-256: 9221756FBA78F9D945CB8DF91DF8A511BF719E1A14365E911E267E6DBF88B1AB`), and verified live launch (`AI Educational Book — Write and Read`).

## 2026-11-24 — AIEB Writer Typing Latency & GPU Overhead Elimination (task bb-2de38eee)

- Root causes identified: synchronous per-keystroke `setLiveBody`/`setLiveTitle` React state updates re-rendering full Writer page/metrics/Markdown tree, synchronous `window.localStorage.setItem` on every keystroke (`DocumentRecoveryStore.ts`), `TextEditor.tsx` synchronous reflow (`scrollHeight`/`getComputedStyle`) per keystroke, full-document word splitting on every character for `currentWordSteno`, and heavy GPU/compositor `backdrop-blur-md` + infinite `animate-pulse` + `transition-all`.
- Applied optimizations:
  - `src/services/DocumentRecoveryStore.ts`: leading + `600ms` trailing-edge throttled `localStorage.setItem` mirror with `flushEmergencyMirror()` on `blur`/`Ctrl+S`/`pagehide`.
  - `src/app/writer/page.tsx`: zero React `setState` on individual keystrokes (`liveBodyRef`/`liveTitleRef` in O(1), `startTransition` UI sync debounced 220ms, IndexedDB commit debounced 450ms, immediate flush on `blur`/`Ctrl+S`), `useDeferredValue(liveBody)` for word/char metrics + `HighlightMarkdown` + `OnlyChatMiniPanel`, O(1) trailing 64-char steno lookup, `hasSelectionRef` selection fast-path, stable 10s snapshot interval & keydown listener, removed `backdrop-blur-md`/`animate-pulse`/`transition-all`, added `contain: 'layout style'`.
  - `src/components/TextEditor.tsx`: `requestAnimationFrame`-throttled `adjustHeight()`.
  - `src/components/chat/OnlyChatMiniPanel.tsx`: wrapped in `React.memo` and removed static `animate-pulse`.
- Verification: `writer-recovery.test.tsx` **9/9 passed** (640ms); note pre-existing `writer-save.test.tsx` suite fails load on missing `getAPIBaseUrl` in its own `@/services/environment` mock. Static build (`next build --webpack` with 8GB heap, 30 routes) + `tauri.mjs build --no-bundle` (`93,089,792` bytes) + `Install-Windows.ps1 -CloseRunning` smoke check (`>= 400x300`) passed; deployed to `%LOCALAPPDATA%\AI Educational Book\AiEducationalBook.exe` (`SHA-256: A443B095F6832CD0FCD89003D2E8FEA6411E487E1B562044AB2375C83B9E7703`).
- Pending note: `next build` reported a Next.js `16.4.2` security advisory (`next upgrade --agent=security --internal-nudge-id=e9857406-baec-4914-bdf5-425893fd8098`).



## 2026-12-02 — User-requested AIEB Windows backlog

Canonical project: `ai-educational-book-windows`; source root: this repository. The user requested direct progress through this list and check-off only when done. Existing source tree has extensive pre-existing changes; this task changed only this TODO. OnlyChat is out of scope.

Source audit found that some AIEB subfeatures already exist and are wired into the Writer. Focused TypeScript validation passed with `pnpm exec tsc --noEmit --incremental false` (exit 0). This is source/type validation, not installed-app or runtime UI verification.

- [x] AIEB: 독서·스킬트리 학습 진도 및 지표, 1만 시간 진행률 시각화. Added an elapsed-time reading timer (sessions under 3 minutes are ignored); focused UI test passed (1/1), asserting measured hours sent to the Rust command plus updated hours/session metrics displayed. TypeScript validation and Biome lint passed. The Rust command loads, updates and saves the growth database. Installed-app smoke was not run.
- [x] AIEB: Three.js 가상 마을, 튜터 NPC 상호작용, 주/야간 조명, 성장 나무/숲. Existing scene includes day/night lighting, skill-stage trees, classroom and teacher NPC. Focused component integration tests passed (2/2): renders the scene canvas, WASD movement reaches a quest orb and the classroom dialogue, calls the forest-quest growth save command, and toggles to night (hour 22). Rust command source loads the growth database, increments quest count, updates learning hours/tree stage, and saves the JSON database (src-tauri/src/aieb_growth_engine.rs:568-581). WebGL itself was mocked in the UI test; installed-app/runtime smoke was not run.
- [ ] AIEB: Selah 설교 노트·Notion 연동 및 오래된 자료 감쇠형 회상 퀴즈. Existing Notion filtering excludes stale/undated notes (focused UI test 2/2); Rust `recall_engine` tests passed 6/6 for quiz cue generation, Korean chat quiz intent, SM-2 intervals, answer grading, and quiz expiry. Selah intake still requires pasted text; automatic Selah/Notion ingestion and end-to-end age-weighted recall remain unverified.
- [ ] AIEB: 연구원 회의 기반 부정 피드백 분석 및 이미지/원문 링크 포함 개인화 라우팅. Focused UI test verifies negative-feedback input reaches the Rust council command and the returned modality label/meeting summary render (GrowthSkillTreeDrawer suite 3/3); focused Rust scoring test `test_researcher_council_evolves_on_negative_feedback` passed (1/1; Cargo reports one pre-existing unused-import warning in `transfer_file.rs`). Multi-agent deliberation and downstream image/source-link content routing remain unimplemented or unverified.
- [ ] AIEB: YouTube 튜터 pipeline (자막/스크립트 RAG, 웹 인터뷰 폴백, 1년 TTL). Tutor questions now call the selected local AI Router model and include query-retrieved transcript excerpts plus the video URL; focused mocked UI test passed (1/1) and TypeScript validation passed. Transcript entry is still manual; automatic caption ingestion, persistent RAG indexing, web-interview fallback, and end-to-end TTL expiry remain unverified.
- [ ] AIEB: 튜터 상담 기록을 챕터별 PDF/전자책으로 내보내기. Tutor export now groups each student question and tutor answer as a chapter and the UI routes returned Markdown into a new Writer book document; focused UI tests passed (2/2). Rust formatter test source now checks chapter headings, source URL and assistant content, and passed in a focused debug-profile cargo test (1/1). Actual installed export/PDF was not verified.
- [ ] AIEB: PDF/원서 어휘 난이도별 추출·하이라이트 및 에빙하우스 간격 반복 암기. Partial local implementation now imports selectable PDF text, ranks terms into approximate Word Lens frequency tiers, saves selected words as Learning entries, and schedules word reviews through existing SM-2. Focused component/service tests passed 5/5; combined vocabulary suite passed 39/39; Biome and TypeScript passed. Still needs a real PDF parser/use smoke and highlighting anchored in the uploaded PDF itself (current Learning hints apply through reader Word Lens).
- [x] AIEB: 에디터 다중 이미지 Ctrl+V 및 드래그앤드롭 구현. Writer collects multiple clipboard image files and dropped image files; TypeScript check passed.
  - [x] For AI counterpart: Explorer multi-image file paste implemented; focused request-screen integration with two PNG files passed (1/1), plus Windows Debug build. OS clipboard contents and installed-app behavior were not physically exercised.
- [x] AIEB: Night Star 전체화면, 마지막 12자 강조/나머지 페이드, ESC 종료 구현. Component is wired into Writer and implements these behaviors; TypeScript check passed.
  - [x] For AI counterpart: full-screen Night Star implemented with 12-character glow/fade and ESC exit; focused Flutter widget test passed (1/1) in For AI. Source/runtime evidence is local to `For_AI/For_AI_Windows_Edition`.
- [x] AIEB: 손그림 캔버스와 문서 인라인 이미지 삽입 구현. Pointer canvas and inline insertion are wired into Writer; TypeScript check passed.
  - [x] For AI counterpart: sketch canvas saves PNG into the request attachment directory and adds it to the draft; focused request-screen integration passed (1/1). Format check passed and test-file analyze found no issues. Physical app behavior remains unverified.
- [x] AIEB: `[[문서명]]` 양방향 링크 parser/index와 클릭 이동 구현. Rust link/backlink index, rendered link button and Writer document-jump callback are present; TypeScript check passed. Rust focused test not run.
- [ ] AIEB: '서재' 앱 외부 이탈 수정 및 도서·교재·자료 통합 목록.
- [x] AIEB: Ctrl +/- 전체 UI 및 에디터 폰트 동적 크기 조절. Root UI scale persists 70–200%; Ctrl+/Ctrl− changes app-wide rem-based UI and Ctrl+0 resets it. Writer's existing editor font zoom also responds to these shortcuts. Focused scale/persistence/clamp/reset tests passed 2/2; Biome and TypeScript passed. Installed-app runtime smoke not run.
- [ ] AIEB: 미니멀 대화 전용 뷰 및 이전 대화 컨텍스트 기반 심층 질의.

Acceptance record (2026-12-02): AIEB reading timer UI passed a focused test (1/1) and its updated progress/session metrics were asserted; its Rust handler persists to the local growth database. Four other AIEB source implementations passed TypeScript validation. For AI clipboard paste (two PNG attachments) and sketch save/persistence each passed focused widget integration (1/1); Night Star passed its focused widget regression (1/1). For AI format check passed and test-file analyze found no issues. No install or physical app verification. Remaining items stay unchecked.

Additional acceptance record (2026-12-02): Forest village interaction/day-night UI test passed 2/2; Rust quest command persistence was confirmed by source inspection. Component test uses a mocked WebGL renderer, so installed-app rendering/interaction remains unverified.

Local recall checks (2026-12-02): GrowthSkillTreeDrawer excludes old and invalid-date Notion notes (focused UI suite 2/2); Rust `recall_engine` suite passed 6/6, covering quiz cue generation, Korean chat intent, SM-2, answer grading and expiry. Automatic Notion sync, Selah intake and age-weighted quiz integration remain unverified.

Researcher council UI slice (2026-12-02): negative feedback is passed with its trigger reason to the growth command; selected modality now displays its human-readable label. Focused drawer suite passed 3/3 including reading and stale-note regressions. Actual generated-content routing to images/source links remains incomplete.

Tutor generation slice (2026-12-02): the fabricated response was replaced by a user-triggered request to local AI Router (selected profile model), with recent chat history and up to six query-matching transcript excerpts plus video-source URL. Mocked UI test passed 1/1; TypeScript passed. No live Router request/credits used. Caption acquisition and web fallback remain incomplete.

Tutor-book export slice (2026-12-02): export output now has one chapter per student question with the corresponding teacher answer and preserves the transcript/video source. UI test confirms export IPC result reaches Writer book creation; UI suite passed 2/2, TypeScript and Biome passed. Rust formatter test passed (1/1) in debug profile; no installed/PDF export smoke.

Vocabulary/recall progress (2026-12-02): added a PDF import flow using DocumentLoader text layers, approximate Word Lens frequency-rank tiers, selection/save to Learning entries, and a due-word review using persisted SM-2. Focused importer/review/extraction tests passed 5/5; the combined vocabulary suite passed 39/39, with Biome and TypeScript clean. Real PDF parsing and highlighting anchored inside the uploaded PDF remain unverified; TODO stays open.

