# AIEB in-app updater validation — 2026-12-06

- Task: `bb-2d175f44-785c-4f63-928f-42ff632cd8cf`
- Canonical source: `C:\Users\delig\Desktop\app dev\ai-educational-book`
- Objective: Update from inside AIEB using a verified single-file installer, retain user data, and safely maintain exact registered duplicate installs.

## Change and verification

- Updated `apps/ai-educational-book-unified/apps/readest-app/src/__tests__/components/update/UpdateFloatingBadge.test.tsx` to model the Windows Tauri platform and current behavior: a valid update includes `AI-Educational-Book-Setup.exe` and `SHA256SUMS.txt`; ZIP-only releases are not offered to the native updater; web builds show refresh behavior.
- Initial focused run exposed 4 stale expectations (old release-page action, ZIP-only native update, and missing Windows platform setup). After correcting the cases, focused Vitest passed: **8/8**.
- Existing source implementation remains in the reserved updater paths: official release URL/tag match, SHA-256 manifest validation, temporary staging, canonical install-path check, helper-driven install, restart, and verified rollback. Installer source also scopes duplicate cleanup to exact current-user AIEB uninstall registrations whose installed app identity and receipt can be verified; UserData, recovery, unknown files, other users, HKLM and other devices are excluded.
- This is source/test evidence only. No setup build, app install/update, file deletion, UI click, or release publication was done.

## Current live state

- Read-only GitHub latest release: `unified-0.2.7`, assets include `AI-Educational-Book-Setup.exe` and `SHA256SUMS.txt`.
- Canonical installed executable: `%LOCALAPPDATA%\AI Educational Book\AiEducationalBook.exe`, product version **0.2.7**, SHA-256 `8F0DECADFAE172BBAF6EDA08413BF381B2382DA8BF1D096B669177E7CD80C34D`.
- `UserData` exists at the canonical install. One current-user uninstall registration was found at the canonical install, but its DisplayVersion is stale (**0.2.5**). The new updater maintenance code repairs that registry version only after a qualifying successful update.
- There is no newer release than the installed version, so the application cannot currently exercise its self-update path. The source changes are not in the installed binary. Duplicate cleanup was not run; the single recorded registration provides no duplicate to remove.

## Latest request — internal update and safe old-copy cleanup

- Re-read the source path. Windows Tauri shows **“앱 내부에서 업데이트”** and calls the native updater; it does not open a release page or send users to download a ZIP.
- Native updater accepts only the exact official release setup EXE URL, downloads the SHA256 manifest, verifies the installer bytes, stages the installer, then starts its helper without a visible installer window.
- Helper waits for the canonical AIEB process, runs the install script, restarts the canonical app, and restores a verified rollback if the new app does not open. Current-user duplicate cleanup only considers registered AIEB copies with a matching receipt and binary hash; it removes only verified program files and registry rows, preserving UserData, recovery, and unknown files. Other devices cannot be cleaned from this PC; they must run their own verified update.
- Existing focused test evidence remains **8/8 PASS** (from the previous checkpoint). No additional source edits were necessary for this request after source inspection.
- Runtime limitation: the installed app and latest public release are both **0.2.7**. A newer release is required to exercise the internal updater on this PC. Source changes are not installed. No build/install/delete/publish occurred in this continuation.

## Candidate feasibility audit — 2026-12-06

- The public `unified-0.2.7` tag is a clean candidate base. No v0.2.8 Setup.exe exists in the inspected candidate folders; the installed EXE and existing Setup.exe are both v0.2.7.
- Current canonical checkout has 283 dirty paths; the `lib.rs` diff contains unrelated AIEB modules. A package version bump is also required, while `package.json`, installer inputs, and a dedicated output directory are outside the live BBS reservation.
- Existing Setup.exe only passed embedded-package validation; its SBOM is empty/placeholder and its own audit says not to publish. Therefore no candidate build, install, cleanup, or publication was performed. The candidate must be built from the 0.2.7 tag with only updater-specific changes transplanted, a real SBOM/provenance, and a version above 0.2.7.
- The requested “Update” acceptance check for the next installed candidate is: click inside AIEB; no browser or ZIP opens; verified setup stages silently; canonical app restarts at the new version; UserData hash/content remains; rollback is available if launch fails. Mark each step independently PASS/FAIL.

## Status

- Source route and focused tests: **PASS**.
- Live updater activation on this PC: **OPEN** — requires a new, clean, provenance-verified release above 0.2.7, then install and runtime/data-preservation/rollback verification.
- Public release: **OPEN / NOT PERFORMED** — the checkout has extensive unrelated dirty and generated paths plus an incomplete SBOM recorded in the existing release audit. Do not publish this checkout as-is.
- Duplicate cleanup on this PC: **NOT NEEDED** — only the canonical registration was found. Cleanup was not executed.
- Duplicate cleanup across other devices: **OPEN** — each device must run a qualifying update locally; remote devices are not accessible from this PC.


## Candidate build continuation — 2026-12-06

- Recovered the exact 15 writer-page dependencies identified by no-emit TypeScript checks into the isolated v0.2.8 candidate using audited BBS writes; each copied file matched the canonical SHA-256. This includes 13 missing imports plus transitive `AiRouterModal.tsx` and `writerImageTokens.ts`. The clean candidate's `tsc --noEmit --incremental false` now passes.
- The tag omitted generated SimpleCC WASM output and its OpenCC dictionaries. Restored OpenCC source only under the reserved candidate path; local Cargo compilation then proved the generated dictionaries are still absent. Obtained the matching `simplecc-wasm@1.1.0` package (candidate package.json version is 1.1.0); its SHA-512 matched the npm registry integrity `0nmH9WrzxpI8GOZkltH0NKAlcPe42rXek01noMSdelCmj8RYSL06SDDG/YWhvVTbMcuN1fq5imOeXpUJmhbcPQ==`. Copied only its web WASM output to reserved candidate `pkg/web` and `dist/web`; all four files matched the verified package bytes. Direct WASM smoke check passed for s2t and s2tw.
- Next dependency upgraded in the candidate from 16.4.2 to 16.4.6, the latest 16.4 patch observed from npm, and candidate lockfile refreshed with the repository-pinned pnpm 11.1.1. Build compiled and type-checked successfully with Next 16.4.6, but page-data collection still fails on route `/s` with `InvalidCharacterError` during Supabase-related module evaluation. Two attempts with the existing public build values did not resolve it. No credential values were recorded here.
- During a dotenv-wrapped build attempt, pnpm noticed the changed lockfile and automatically relinked candidate dependencies (output reported 96 added / 88 removed, including Next 16.4.6). This affected only the isolated candidate, not the canonical app. The candidate `node_modules` paths were not in the explicit reservation; do not run further package-manager install operations unless the write route is safely scoped. This is recorded as a write-boundary miss.
- Native updater focused test evidence from the prior checkpoint remains 8/8 PASS. No new Setup.exe was built, installed, tested through the live app, or published; no app registrations or user data were changed or deleted. Installed app/public release remain 0.2.7.


## Continuation check — 2026-12-06 06:02 UTC

- The prior handoff summary reports that the missing optional PostHog configuration was made non-fatal and the Next 16.4.6 typecheck/static export completed. This continuation did not rerun that build, so this is carried-forward evidence rather than a fresh verification.
- Direct candidate inventory at 06:02 UTC found no Windows Setup.exe/MSI/ZIP output under the v0.2.8 candidate and no active node/cargo/rustc build process. The Tauri Windows bundle and installer therefore remain unbuilt/unverified here.
- The earlier package-manager relink wrote candidate node_modules outside its explicit reservation. I did not run another install or build that could modify that path. No installed app, registration, user data, duplicate installation, or public release was changed.
- Acceptance remains: source updater logic/test PASS (8/8, carried forward); Windows installer creation OPEN; installed app self-update, rollback, and preserved UserData runtime verification OPEN; current-user duplicate cleanup NOT NEEDED based on the last observed single registration; other-device cleanup requires that device's own update.

## Windows candidate build — 2026-12-06 06:39 UTC

- The first scoped Tauri compile failed at MSVC link because its candidate target path was 265 characters. Repointed Cargo output to the already reserved tooling/cargo-target; no repository dependency install was rerun.
- The next compile identified three modules already declared by candidate lib.rs but absent from the clean candidate tree. Reserved those three exact files and copied them from canonical source through audited BBS writes; source/candidate SHA-256 matched for each.
- PASS — Tauri Windows build: the existing Tauri CLI with the reserved empty-beforeBuild config completed, generating app executable 0.2.8 (95,357,952 bytes, SHA-256 DADD8223BDA4B8194C9E2AA3CB2A425AD97DF1880A92482DB1228E9B50864885), NSIS setup (60,516,233 bytes, SHA-256 565A98028C49F15F207D31D005D707A7A66711F3B38CB9109F1476B8509E0FC5) and MSI (65,499,136 bytes). They are unsigned candidate outputs under the reserved tooling/cargo-target tree.
- OPEN — app-internal updater installer: the generated Tauri NSIS executable is not the custom helper package the app expects. It is smaller than the Rust updater's 80 MiB minimum and does not embed the required authenticated payload, lifecycle script, rollback/duplicate-cleanup helper, versioned SBOM, licenses, and provenance. No AI-Educational-Book-Setup.exe or matching checksum was created. The available SPDX document is named for 0.2.7 and is stale for the 0.2.8 candidate, so it was not reused.
- No candidate install/launch, update-button operation, data deletion, registry change, user-data change, or publication occurred. Existing source updater test result remains 8/8 PASS from the prior checkpoint; not rerun in this build continuation. Runtime update/data-preservation/rollback acceptance remains OPEN until a provenance-complete 0.2.8 custom Setup is built and made available to the installed 0.2.7 app.


## Verified 0.2.8 setup candidate — 2026-12-06 07:10 UTC

- PASS — release folder contains exactly `AI-Educational-Book-Setup.exe` and `SHA256SUMS.txt`; ZIP is not present.
- PASS — Setup.exe size 226,602,587 bytes; SHA-256 `CD2F9E302CF668B3E326D8B312C304B83693CB13480DAD47D4A8CF068487B277`, exactly matches the manifest; embedded package verification (`--verify-package`) exit code 0.
- PASS — candidate SBOM exists (SPDX 2.3, 6,165 packages); candidate packaging keeps intermediate files in its staging folder.
- FAIL / release gate — Authenticode status is NotSigned. Candidate is not trusted for public release or installation until a trusted signing path and provenance review are complete.
- OPEN — installed app remains 0.2.7; no public 0.2.8 release was made. In-app update click, restart, rollback, and UserData preservation therefore remain unverified. No install, registry change, data deletion, or duplicate cleanup occurred.
- Next: resolve signing/provenance, publish only after source/release gates pass, then test the actual in-app update and data preservation on the canonical installation. Keep Windows completion false until that runtime acceptance succeeds.

## Signing path audit — 2026-12-06

- Windows certificate stores contain two Code Signing certificates, both self-signed; the AIEB local certificate is absent from CurrentUser Root and LocalMachine Root. No trusted publisher certificate is available in the inspected stores.
- Repository release workflows build the Windows package and upload it, but no Authenticode signing step/configuration was found. The installer build script reports Authenticode status but does not sign.
- Decision: do not sign with the local self-signed certificate and do not publish/install this candidate as a trusted update. This would not solve the Windows trust prompt or establish publisher identity.
- Required next action: provision an authorized trusted signing route (e.g. organization-owned certificate/managed signing service) and explicitly wire it into the release workflow with protected secret handling; then rebuild, sign, verify chain/timestamp, and re-check package hash/manifest/SBOM before considering publication.

## Candidate source provenance audit — 2026-12-06

- Inspected the build source tree at `task-artifacts/aieb-inapp-update-v028/source`: HEAD is commit `931766ff7c8767944c0ce866fb56fba649b25eb3` (`unified-0.2.7`), with **203 changed paths** (183 tracked modifications and 20 untracked files).
- The tracked diff summary includes updater/install/version changes plus Tauri-generated permission/schema changes and a 672-line pnpm lockfile change. The changed paths have not yet been individually mapped to the AIEB updater acceptance scope or pinned as explicit release exclusions.
- Consequently, the Setup.exe package/hash verification proves artifact integrity only; it does not prove that all included source changes are authorized and necessary for this release. Candidate provenance review is still OPEN.
- Do not publish or install this candidate. Next work must classify the 203 paths against the exact updater scope, rebuild from an audited source set (or document reviewed required generated outputs and exclusions), then repeat SBOM, payload, checksum, and signature checks.

## Path-level candidate classification — 2026-12-06

- Reclassified the 203 changed paths: 163 Tauri-generated permissions/schemas/references; 4 generated build/dependency outputs; 20 tracked source/config files; 25 new source/input paths. The new source/input paths include the updater UI/test and installer implementation, but also unrelated AIEB features (OnlyChat/router, Notion/editor, Google Drive, steno, window/share/library code) and SimpleCC sources/WASM assets. These came from the broader dirty AIEB working source needed by the candidate build and are not all part of this updater request.
- The tracked changes also include unrelated feature work in `src-tauri/src/lib.rs`, app routes/context/services, and a large lockfile update. Therefore this candidate is not a clean updater-only release even though its installer package and SBOM verify.
- Next work: produce an isolated minimal candidate applying only the update UI/bridge/installer/data-safety changes and the exact build dependencies they require; do not copy unrelated app features into the release. Keep source provenance review and trusted signing as separate release gates.
- Count clarification: standard Git porcelain reports 203 top-level entries (183 tracked + 20 untracked entries, with untracked directories collapsed). Expanding untracked directories with `--untracked-files=all` yields 212 file-level entries (163 tracked generated Tauri files, 20 other tracked changes, 4 generated/dependency files, 25 new files). This explains the differing counts above; both views contain the same dirty candidate tree.

## Fresh focused updater check — 2026-12-06

- PASS — reran candidate updater UI suite from the isolated 0.2.8 source: **1 test file, 8/8 tests passed**.
- The test command used installed pnpm **11.25.0** (the release workflow pins 11.1.1). This was a test-only run; candidate Git porcelain remained at 203 entries and the Setup hash stayed `CD2F9E302CF668B3E326D8B312C304B83693CB13480DAD47D4A8CF068487B277` with status NotSigned. No artifact or app was installed.
- Baseline dependency evidence: the `unified-0.2.7` tag's committed Writer page imports and renders `UpdateFloatingBadge`, but that component file is absent from the tag. Thus a truly minimal 0.2.7-based updater build must first restore the exact missing baseline dependencies (the prior audit identified 15), not merely discard them as unrelated. The candidate passes the focused update tests but still needs this dependency set reviewed and the release gates addressed.

## Release signature policy correction — 2026-12-06

- Read-only public-release comparison: latest release remains `unified-0.2.7`; the installed executable remains 0.2.7 and its SHA-256 exactly matches the official release manifest. The installed executable's Authenticode status is `NotSigned`.
- The Windows app evolution SOP says prefer signed packages and label unsigned candidates clearly; it does not make signing an absolute blocker. The earlier note's wording that NotSigned alone prohibits installation/publication was too strict. Treat the 0.2.8 candidate as unsigned and require accurate labeling; do not install or publish yet because provenance review and lifecycle acceptance remain incomplete.
- Current evidence: updater UI focused suite 8/8 PASS; candidate embedded package check PASS; official 0.2.7 is still installed and no newer release is available. No user installation, data, registry, or release was changed.

## Live update availability and duplicate cleanup review — 2026-12-06

- PASS — public latest-release API currently reports `unified-0.2.7` with Setup.exe and SHA256SUMS only. Installed AIEB is 0.2.7, and its executable hash exactly matches the official release manifest (`8F0DECAD...`); the installed app has no newer public update to fetch.
- Static source review — duplicate cleanup runs only after the new app opens. It inspects current-user uninstall entries named exactly `AI Educational Book`; retains the canonical registration; skips network, out-of-profile, missing, linked/reparse, or running duplicate paths; and requires a matching install receipt, executable size/hash, and in-folder uninstaller before touching program files. It moves only the known executable, thumbnail DLL, receipt, and uninstaller. UserData, recovery, and unknown files are left in place. Failures are written to the canonical maintenance log. This is source review, not a runtime cleanup test.
- Previous PC inventory found only one canonical registration, so no duplicate cleanup was necessary or run. This PC cannot clean other devices.
- Remaining acceptance: publish a qualifying newer release only after candidate source scope/provenance review, then exercise the installed app's button, silent staging, restart and UserData preservation. Current installed runtime remains 0.2.7.

## Candidate provenance manifest — 2026-12-06

- Created `task-artifacts/aieb-inapp-update-v028/tooling/candidate-provenance.json` through audited BBS apply and verified it parses as JSON.
- Manifest SHA-256: `36401AB0ED5292F9F358C9774F03F370A48A486C2C489DCDC43E643E6A15BD23`. It records the 0.2.7 base commit/tag, all 203 standard Git status entries, tree hashes/counts/bytes for 15 collapsed untracked directories, hashes for 9 updater/build-critical source files, Setup/checksum/SBOM hashes, the 8/8 focused test result, and the not-published/not-installed state.
- This strengthens artifact traceability, but it does not make all source changes reviewed or the installer runtime-tested. Source scope and lifecycle acceptance remain OPEN.

## Live rollback and data-preservation evidence — 2026-12-06

- Read-only check of the canonical installation: installed app is 0.2.7 and `UserData` exists.
- Found two rollback executables, both product version 0.2.7. Their 96,362,496-byte and 96,410,624-byte files each match their SHA-256 sidecars and pass `Test-AiebRollbackBackup` with the 75 MiB minimum. Two verified rollback copies are present; neither was changed.
- A synthetic lifecycle test was attempted in the reserved candidate tooling folder, but the command was rejected by the automatic execution policy. It did not start; verified QA target does not exist. No test or application files were created.
- These checks verify the existing rollback artifacts, not an actual 0.2.8 update or data-preservation/rollback event. Those runtime checks remain OPEN.


## Newly observed local installation — 2026-12-06 07:19 UTC

- The canonical executable changed after the earlier 07:10 candidate check. Current live file and install receipt agree: version 0.2.7, 96,494,080 bytes, SHA-256 `0D0D40B55DB774A7AD26C9800F54809C48118500801A9A0532094510FC89F457`. Receipt source: `C:\Users\delig\Documents\Codex\_cache\cargo-target\release\AiEducationalBook.exe`; its smoke test says PASSED (visible window >=400x300). The installed app process (PID 63904) is running from the canonical path and started 16:19:41 KST, seconds after the receipt's install time.
- This is a same-version local install, not proof of an in-app update from a newer public release. Public latest remains `unified-0.2.7`; BBS reports `recordedInstallation=null` and `installedReleaseVerified=false`. The binary's build provenance has not been connected to the current 0.2.8 candidate or an authorized release, so do not overwrite, clean up, or register it as verified until attribution is established.
- The two rollback files remain sidecar/hash-verified (D6FB… and 8F0D…); UserData still exists. No file, app, or registration was changed during this inspection.


### Installed binary updater-code inspection — 2026-12-06 08:08 UTC

- PASS — A bounded read-only scan of the canonical installed EXE found the native updater command name `aieb_install_release_update`, the exact Setup asset name `AI-Educational-Book-Setup.exe`, and `SHA256SUMS.txt` embedded in the 0.2.7 binary. This proves updater code is compiled into the current executable, not that the button was pressed or the live update completed. The running process uses the canonical path.
- OPEN — Product version remains 0.2.7 and public latest is 0.2.7. The in-app button, actual download/install, restart, rollback and data-preservation path have not been exercised. Marker presence is not end-to-end proof. Build provenance remains unverified and BBS has no verified installation binding.

### Continuation — 2026-12-06 08:15 UTC

- Current reservation rechecked: task `bb-2d175f44-785c-4f63-928f-42ff632cd8cf` is active, owned by Codex session `01a24463-32aa-7640-be93-92c298ccc651`; this update record is within its reserved paths.
- Request interpretation: clicking AIEB's Update should use an in-app verified setup flow and safely remove only provable duplicate program copies, while preserving user data.
- Source/test status: updater UI and helper-driven install route are implemented in the reserved source and focused UI coverage passed 8/8 (latest rerun is the 2026-12-06 entry above). The installed 0.2.7 binary contains the updater command and expected asset markers.
- Duplicate cleanup/data scope: static review limits cleanup to verified current-user AIEB installations and known program files; it preserves UserData and unknown files. The latest available installation inventory showed one canonical registration, so there is no proven duplicate to remove; nothing was deleted.
- OPEN — live self-update is not yet demonstrated: latest public and installed versions both read 0.2.7; candidate 0.2.8 is unsigned and its 212 file-level source changes have not all been attributed to the updater. No install, cleanup, or release was triggered.
- Candidate freshness discrepancy confirmed by SHA-256: canonical `NotionTopRibbon.tsx` is `2A43DE65ED0837F709EFBE5EC14E6708BBA11D04DCE076C1D04F75FABB4B2B6B`; candidate copy is `85C47ECED2659D418FA1FAFCA25C5D0A69946D4475267B5C62ED812FDD69C05C`. Canonical `writerHeaderStabilizer.ts` exists at `C1D5A2325F9BF46A8F3E4B5795AB18769D2221B2FA7B220C905A5E188CFE6C48`, while candidate is missing it. This is another reason not to install/publish candidate; refresh requires resolving ownership/scope of the relevant candidate paths and updating its provenance.
- Next acceptance checks: (1) reconcile candidate to the exact intended source set and re-hash provenance; (2) produce an updater-only, versioned Setup and matching manifest; (3) verify available release is newer than installed; (4) exercise in-app click → no browser/ZIP → verified silent stage → restart at new version; (5) compare UserData before/after and test rollback in an isolated or safely reversible lifecycle; (6) rescan registrations and report PASS/FAIL/OPEN per step. Keep Windows completion false until these are evidenced.


## AIEB update entry-point continuation — 2026-12-06

- Project: AI Educational Book unified Windows Tauri app; canonical root `C:\Users\delig\Desktop\app dev\ai-educational-book`; public/installed baseline 0.2.7.
- Objective: make the About/update entry invoke the verified in-app updater, remove ZIP from Windows update/sharing assets, expose update checks on all native pages, and preserve UserData/rollback behavior.
- Existing state: updater badge already routes Windows Tauri updates through `aieb_install_release_update`, requires the official Setup.exe plus SHA256SUMS, and rejects ZIP-only releases. AboutWindow still names `AI-Educational-Book-Windows-x64.zip` and tells users to download/run it, creating the wrong update path.
- Allowed files: updater task source/test files and this task note under BBS task `bb-213802b0-33d6-4f01-ae44-2edbf6b2ba5b`. One writer: Codex. No live app install, process/UI interaction, release publication, data/registry cleanup, or signing in this slice.
- Acceptance: AboutWindow no longer offers a ZIP as an update; its Windows update action triggers the shared internal updater; updater control is reachable in library/reader/writer; focused UI tests pass; user data remains untouched. Runtime release update still requires a newer trusted signed release.


## About/update entry point — 2026-12-06 10:20 UTC

- PASS — AboutWindow now has a Windows-native **“앱 내부에서 업데이트 확인 및 설치”** action. It dispatches to the shared updater controller and starts the verified in-app installer flow when a newer eligible release is found; it reports current, installing, and error states.
- PASS — the updater controller is mounted through AboutWindow on Library/Reader routes; Writer retains its existing updater mount. Manual checks serialize to one in-flight operation.
- PASS — both AboutWindow’s manual sharing control and the native updater select only `AI-Educational-Book-Setup.exe`; the native updater still requires `SHA256SUMS.txt`, validates the official URL/hash/payload in Rust, stages the installer, and invokes the existing helper. ZIP-only releases are not offered.
- PASS — focused UI checks: 18/18 across AboutWindow and UpdateFloatingBadge; full TypeScript `--noEmit --incremental false`; targeted Biome check; `git diff --check`.
- Live evidence (read-only): public latest is still `unified-0.2.7` with Setup.exe and SHA256SUMS; installed EXE product version is 0.2.7. One current-user uninstall registration exists and still reports stale DisplayVersion 0.2.5. No proven duplicate exists. UserData/recovery were not changed.
- OPEN — this source change is not in the installed binary. The app and public release are the same version, so actual button → staged update → restart → UserData preservation → rollback cannot yet be exercised. The 0.2.8 candidate is unsigned and includes unreviewed unrelated source paths; do not install or publish it. A trusted signing path and clean updater-only candidate/provenance review remain release gates.
- No install, release publication, live update, registry repair, duplicate cleanup, or user-data mutation was performed.



## User request continuation — 2026-12-06

- Request: make the AIEB Update action install internally, safely replace the old app, preserve user data, and clean provable duplicate installs.
- Source status: **PASS** in the reserved source slice. The native Windows About action dispatches to the shared updater. It only accepts the official versioned Setup.exe plus SHA256SUMS, checks the release URL/version and installer hash, stages it outside the app folder, and invokes the packaged update helper. The helper waits for the canonical app to exit, runs the install script, reopens the canonical app, and only then performs registered-install maintenance. The source UI suite and static checks are carried forward from the 10:20 UTC checkpoint (18/18 UI tests, TypeScript, targeted Biome, diff check); they were not rerun in this continuation.
- Data and duplicate scope: **PASS by source review / OPEN at runtime**. Install/rollback files are managed separately from UserData. Cleanup is limited to the current Windows user’s uninstall registrations for AIEB whose location, receipt, executable hash, in-folder uninstaller, and non-running state all verify; unknown files and UserData/recovery are preserved. Unregistered folders are not guessed at or removed. Each other PC/device must run its own update; this PC cannot clean remote devices.
- Live availability: **OPEN**. Installed AIEB and public latest release are both 0.2.7, so there is no newer release for the installed Update button to apply. The newer 0.2.8 candidate remains unsuitable for installation/publication until its source provenance is reconciled; no installed-app update or data comparison is claimed.
- Per-step status: update button source route **PASS**; no ZIP path in Windows Update source **PASS**; verified staging/helper route **PASS by source inspection**; successful live install/restart **OPEN**; UserData preservation during live update **OPEN**; rollback during injected update failure **OPEN**; local duplicate removal **NOT NEEDED** (one registration observed; no cleanup run); other devices **OPEN — require local update on each device**.
- No build, install, launch, registry edit, file cleanup, publication, or user-data mutation was performed in this continuation.


## Fresh updater verification — 2026-12-06 13:12 UTC

- PASS — live GitHub Releases API currently lists `unified-0.2.7` as latest stable, with only `AI-Educational-Book-Setup.exe` and `SHA256SUMS.txt`; it lists no newer release. `unified-0.2.6` has only the legacy ZIP.
- PASS — local canonical app folder contains one executable at `%LOCALAPPDATA%\\AI Educational Book\\AiEducationalBook.exe`, ProductVersion 0.2.7, SHA-256 `35343E20FF66F7C62E0B8FF8278AF8907D6B5029DABBED0ABD08D39AA63AC3B8`. No other AIEB folder was found in the standard per-user/Program Files install locations; one current-user uninstall entry exists. The app process is not running.
- FAIL — that uninstall entry still reports DisplayVersion 0.2.5 while pointing to the 0.2.7 canonical folder. It is stale metadata, not evidence of a second install. No registry or file cleanup was performed.
- PASS by source inspection — Windows Tauri UpdateFloatingBadge accepts only a newer release containing the Setup.exe and SHA256SUMS assets, routes the button to `aieb_install_release_update`, and does not offer a ZIP. The native command requires the canonical install path, stages the installer outside the app folder, checks its official release URL and SHA-256, then invokes the update helper.
- OPEN — the user's observed ZIP download was not reproduced from the current source path. Installed and latest versions are both 0.2.7, so this exact installed app has no newer update to apply now. The source UI changes are not proven loaded in the installed process; no live click/update/restart/data-compare was performed.
- RELEASE GATE — the available 0.2.8 candidate remains unsigned with 212 unrelated/unattributed changed source paths, so it cannot safely be promoted as an update. Next: reconcile source ownership/provenance, produce a narrowly reviewed version newer than 0.2.7 and its Setup + checksum manifest, then run an isolated update/rollback/data-preservation lifecycle before promotion. Keep the installed user data untouched until those gates pass.
