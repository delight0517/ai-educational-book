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
- [ ] AIEB: Selah 설교 노트·Notion 연동 및 오래된 자료 감쇠형 회상 퀴즈. The recent-note filter excludes stale/undated documents; the Notion tab and stored Selah transcripts create quizzes. Recall quiz UI collects a learner answer and self-rating, calls the persisted Rust SM-2 attempt command, and shows its next-review date/interval. Focused GrowthSkillTreeDrawer test passed 5/5; TypeScript/Biome pass. Note timestamps now flow into Rust; cue selection applies exponential recency decay with a 30-day half-life, and the Notion batch-quiz UI forwards all recent notes. Focused age-decay ordering test passed 1/1. Existing Rust recall_engine tests passed 6/6. Still incomplete: Selah transcript transfer currently uses user-pasted text rather than automatic account sync; live Notion account access and installed-runtime scheduling have not been exercised; the UI submission test mocks the Rust response.
  - [x] Local Selah transcript intake is verified: the drawer accepts title/transcript, trims both, invokes `growth_ingest_selah_sermon`, and shows the saved entry/success state. Focused GrowthSkillTreeDrawer suite passed 7/7; the Rust handler's local-database save path was source-inspected. No automatic Selah account sync or installed-app storage readback was verified.
  - [x] Official Selah portable backup v1 can be imported locally: the drawer validates the backup identity/version and bounded reflection fields, saves new records through `growth_ingest_selah_sermon`, and skips records already identified by backup ID/update timestamp. Focused GrowthSkillTreeDrawer suite passed 8/8, including import and duplicate re-import. This does not enable automatic Selah account sync or prove installed-app storage readback.
  - [x] Local Notion recall retrieval is implemented: opening the Notion tab queries the configured data source newest-first, excludes pages beyond the selected age cutoff, reads bounded page text, displays the source link, and passes page text into the persisted recall-quiz flow. NotionClient + GrowthSkillTreeDrawer focused tests passed 40/40; TypeScript --noEmit and Biome lint-only passed. Full Biome formatter check still reports format drift across these files; no bulk formatting was applied. Live account access and installed-runtime behavior remain unverified.
- [ ] AIEB: 연구원 회의 기반 부정 피드백 분석 및 이미지/원문 링크 포함 개인화 라우팅. Rust council now simulates separate visual, roleplay, Socratic and story researcher votes: each vote combines persisted learner-response scores with modality-specific feedback signals, records its score/rationale, and the UI exposes the vote breakdown. Negative feedback updates the selected modality; the AI Tutor applies mode-specific guidance, with all four Rust modality IDs matched and mocked Router-payload tests covering each mode. Focused GrowthSkillTreeDrawer + AiTutorDrawer suites passed 10/10, focused Rust council test passed 1/1, TypeScript and Biome lint passed. Still incomplete: live Router provider execution, generated images and installed-runtime behavior remain unverified.
  - [x] Local Router council recommendation implemented: negative feedback sends the four researcher metrics and feedback text to `127.0.0.1:18880`, validates the returned modality, and persists the selected route/rationale in the Rust growth database; invalid/unavailable responses fall back to the existing vote. Mocked GrowthSkillTreeDrawer suite passed 5/5, TypeScript `--noEmit` passed, Biome passed, and focused Rust persistence test passed 1/1. No live provider generation or installed-app check was run.
  - [x] Visual tutor source routing uses Wikimedia Commons in `visual_diagram` mode: searches only the tutor subject plus current question, renders up to four HTTPS thumbnails from `upload.wikimedia.org`, labels license and links to each Commons source page, and saves citations with the assistant reply. Focused AiTutorDrawer suite passed 9/9, including an assertion that transcript text is excluded from the Commons search query; TypeScript `--noEmit` and Biome check passed. Network responses were mocked; no live Commons or Router request was made.
  - [x] Shared local Auto Router provider connectivity smoke: one direct request to Hongik BAZE `gemini-3.5-flash-lite` returned `OK` (5 prompt + 1 completion token). This verifies Router/provider connectivity only; the AIEB tutor’s researcher-selected route, generated image output and installed-app runtime remain unverified.
- [ ] AIEB: YouTube 튜터 pipeline (자막/스크립트 RAG, 웹 인터뷰 폴백, 1년 TTL). Tutor questions use query-matched transcript excerpts plus the video URL; focused AiTutorDrawer suite passed 6/6 and TypeScript/Biome checks passed. Saved transcript profiles now build and persist a sentence/term lexical retrieval index; the Unicode character-offset index unit test passed 1/1. Focused on-disk migration test `test_loading_tutor_db_persists_expired_profile_pruning` passed 1/1 after using its reserved temp directory. Transcript entry remains manual. Official YouTube `captions.list` requires OAuth `youtube.force-ssl`; `captions.download` additionally requires permission to edit that video and costs 200 YouTube API quota units. The app’s existing Google Drive OAuth uses only `drive.file`, which cannot authorize caption access. Therefore public videos the account cannot edit remain un-fetchable through this official caption API; future opt-in support would require a separate consent flow and works only for editable videos. Sources: [captions.list](https://developers.google.com/youtube/data/reference/rest/v3/captions/list?hl=en), [captions.download](https://developers.google.com/youtube/data/reference/rest/v3/captions/download?hl=en), [OAuth scopes](https://developers.google.com/identity/protocols/oauth2/scopes). No authorized YouTube account connection exists. The official YouTube Data API v3 `search.list` is a machine-readable public-video search candidate; its current quota documentation gives it a separate 100-calls/day bucket at 1 unit/call. Public-data requests require an API key and an enabled API project; the app now has OS-secure key entry and opt-in search, but no restricted key is configured, so no real request was made. Caption access is separate: `captions.list` requires OAuth, and `captions.download` additionally requires permission to edit the video plus `youtube.force-ssl`, and costs 200 quota units. No OAuth consent was initiated. Local search fallback is implemented (see checked sub-item); actual API/account verification and caption acquisition remain incomplete. Sources: [Search: list](https://developers.google.com/youtube/data/reference/rest/v3/search/list), [Quota Calculator](https://developers.google.com/youtube/data/determine_quota_cost), [Implement authorization](https://developers.google.com/youtube/data/guides/authentication), [Captions: download](https://developers.google.com/youtube/data/reference/rest/v3/captions/download). Installed-app/Router operation remains unverified.
  - [x] Public YouTube interview-search fallback is implemented behind explicit opt-in. The tutor’s Google API key is saved only in the existing OS secure store; requests send it in `X-Goog-Api-Key`, never the URL. A source-less question searches only subject + current question, renders up to five validated HTTPS video links, and labels search results as unverified leads. Service + tutor focused tests passed 21/21; TypeScript `--noEmit`, Biome check, and `git diff --check` passed. No live Google request was made because no key is configured; real quota/account verification, caption OAuth, and installed-app behavior remain open.
  - [x] A provided YouTube source is now shown as a clickable `원문 영상 열기` link in the tutor view only when it is HTTPS on a youtube.com subdomain or youtu.be; unsafe or unrelated URLs are not rendered as links. Focused AiTutorDrawer tests passed 7/7, TypeScript noEmit passed, and Biome lint-only passed. No external source discovery or image generation was added.
  - [x] User-provided WebVTT, SRT, and TXT captions can be imported into the current tutor transcript (4 MB cap); cue numbers/timestamps and markup are removed, HTML entities decoded, and unsupported extensions rejected. Focused AiTutorDrawer suite passed 12/12, TypeScript `--noEmit` and Biome lint-only passed. This prepares captions for the existing RAG profile; YouTube caption fetching, interview-search fallback, and account/installed-runtime verification remain incomplete.
- [x] AIEB: 튜터 상담 기록을 챕터별 PDF/전자책으로 내보내기. Tutor export groups each student question and answer into chapters; `EPUB 저장` builds a portable EPUB 3 archive and sends it to the app's existing `saveFile` picker. Focused UI/helper tests passed 5/5: mocked picker receives bytes, ZIP starts with uncompressed `mimetype`, container/package/navigation/chapter XHTML parse, chapter TOC is present, scripts are stripped, and Readest `DocumentLoader` opens the generated EPUB and reads its dialogue chapter. TypeScript and Biome lint passed; existing Rust formatter test passed 1/1. Installed-app save dialog/readback was not exercised.
- [x] AIEB: PDF/원서 어휘 난이도별 추출·하이라이트 및 에빙하우스 간격 반복 암기. Local flow imports selectable PDF text, ranks terms into approximate Word Lens tiers, saves selected words as Learning entries and schedules them through existing SM-2. Fixed-layout Reader PDF.js text layers highlight active Learning words and clear/reapply them without duplicate wrappers. Focused PDF.js parser/text-layer test passed 1/1 using a generated one-page PDF; helper test 1/1, TypeScript, helper/test Biome check, and Reader component Biome lint passed. Prior focused importer/review tests passed 5/5 and combined vocabulary suite 39/39. Actual installed Reader navigation/page rendering and uploaded-user-document workflow were not exercised.
- [x] AIEB: 에디터 다중 이미지 Ctrl+V 및 드래그앤드롭 구현. Writer collects multiple clipboard image files and dropped image files; TypeScript check passed.
  - [x] For AI counterpart: Explorer multi-image file paste implemented; focused request-screen integration with two PNG files passed (1/1), plus Windows Debug build. OS clipboard contents and installed-app behavior were not physically exercised.
- [x] AIEB: Night Star 전체화면, 마지막 12자 강조/나머지 페이드, ESC 종료 구현. Component is wired into Writer and implements these behaviors; TypeScript check passed.
  - [x] For AI counterpart: full-screen Night Star implemented with 12-character glow/fade and ESC exit; focused Flutter widget test passed (1/1) in For AI. Source/runtime evidence is local to `For_AI/For_AI_Windows_Edition`.
- [x] AIEB: 손그림 캔버스와 문서 인라인 이미지 삽입 구현. Pointer canvas and inline insertion are wired into Writer; TypeScript check passed.
  - [x] For AI counterpart: sketch canvas saves PNG into the request attachment directory and adds it to the draft; focused request-screen integration passed (1/1). Format check passed and test-file analyze found no issues. Physical app behavior remains unverified.
- [x] AIEB: `[[문서명]]` 양방향 링크 parser/index와 클릭 이동 구현. Rust link/backlink index, rendered link button and Writer document-jump callback are present; TypeScript check passed. Focused Rust test `test_wikilinks_extract_and_backlinks` passed 1/1; Cargo emitted the existing unused-import warning in `transfer_file.rs`.
- [x] AIEB: '서재' 앱 외부 이탈 수정 및 도서·교재·자료 통합 목록. Writer의 ‘서재로 이동’ 버튼은 내부 `/library` 라우트로 이동하며, Writer 내 통합 서재 모달에 삭제되지 않은 Reader 책·자료도 표시하고 선택 시 기존 Reader 경로로 연다. 목록 집중 테스트 2/2, TypeScript, Biome check/lint 통과; 라우트 버튼 assertion도 1회 통과. 설치 앱/실사용 화면은 이번에 확인하지 않음.
- [x] AIEB: Ctrl +/- 전체 UI 및 에디터 폰트 동적 크기 조절. Root UI scale persists 70–200%; Ctrl+/Ctrl− changes app-wide rem-based UI and Ctrl+0 resets it. Writer's existing editor font zoom also responds to these shortcuts. Focused scale/persistence/clamp/reset tests passed 2/2; Biome and TypeScript passed. Installed-app runtime smoke not run.
- [x] AIEB: 미니멀 대화 전용 뷰 및 이전 대화 컨텍스트 기반 심층 질의. AI 튜터의 ‘대화 몰입 보기’는 교사 목록/등록 폼을 숨긴 전체 너비 대화 화면을 제공하고 기본 보기로 복귀한다. 질문 요청에는 이전 user/assistant 발화 최대 12개, 현재 질문, 관련 영상 대본 발췌 및 원문 URL을 포함한다. 집중 테스트 1/1에서 화면 전환과 모의 Router payload를 확인; TypeScript, 테스트 파일 Biome check 및 컴포넌트 Biome lint 통과. 실제 Router 호출/설치 앱 동작은 미검증.

Acceptance record (2026-12-02): AIEB reading timer UI passed a focused test (1/1) and its updated progress/session metrics were asserted; its Rust handler persists to the local growth database. Four other AIEB source implementations passed TypeScript validation. For AI clipboard paste (two PNG attachments) and sketch save/persistence each passed focused widget integration (1/1); Night Star passed its focused widget regression (1/1). For AI format check passed and test-file analyze found no issues. No install or physical app verification. Remaining items stay unchecked.

Additional acceptance record (2026-12-02): Forest village interaction/day-night UI test passed 2/2; Rust quest command persistence was confirmed by source inspection. Component test uses a mocked WebGL renderer, so installed-app rendering/interaction remains unverified.

Local recall checks (2026-12-02): GrowthSkillTreeDrawer excludes old and invalid-date Notion notes (focused UI suite 2/2); Rust `recall_engine` suite passed 6/6, covering quiz cue generation, Korean chat intent, SM-2, answer grading and expiry. Automatic Notion sync, Selah account sync and installed-runtime age-weighted quiz integration remain unverified.

Researcher council UI slice (2026-12-02): negative feedback is passed with its trigger reason to the growth command; selected modality now displays its human-readable label. Focused drawer suite passed 3/3 including reading and stale-note regressions. Actual generated-content routing to images/source links remains incomplete.

Tutor generation slice (2026-12-02): the fabricated response was replaced by a user-triggered request to local AI Router (selected profile model), with recent chat history and up to six query-matching transcript excerpts plus video-source URL. Mocked UI test passed 1/1; TypeScript passed. No live Router request/credits used. Caption acquisition and web fallback remain incomplete.

Tutor-book export slice (2026-12-02): export output now has one chapter per student question with the corresponding teacher answer and preserves the transcript/video source. UI test confirms export IPC result reaches Writer book creation; UI suite passed 2/2, TypeScript and Biome passed. Rust formatter test passed (1/1) in debug profile; no installed/PDF export smoke.

[x] PDF 어휘 학습/복습 (2026-12-02): DocumentLoader로 업로드한 PDF의 텍스트를 추출하고 Word Lens 빈도 등급별 어휘를 Learning 상태로 저장하며, 기한 도래 복습은 영속 SM-2를 사용한다. 실제 단일 페이지 PDF fixture를 PDF.js DocumentLoader로 열어 텍스트 레이어에서 학습 단어 두 곳을 표시하고 원문을 보존하는 통합 경로 `src/__tests__/document/pdf-vocabulary-loader.test.ts` 1/1 통과; importer/review/extraction 5/5, vocabulary suite 39/39, Biome/TypeScript도 통과. PDF text-layer DOM 하이라이트 경로 검증 완료; 설치 앱에서의 시각 렌더 확인은 별도.
