# AI Agent Build & Deployment Rules — AI Educational Book (Windows)

All AI agents (Codex, Antigravity, Claude Code, OnlyChat) working in `C:\Users\delig\Desktop\app dev\ai-educational-book` MUST follow these rules without exception:

## 1. Never Deploy Bare `cargo build --release`
- Running bare `cargo build --release` inside `src-tauri` produces an **~49 MB** unbundled binary **without** `tauri/custom-protocol` embedded static assets (`out/`).
- That binary attempts to load `http://localhost:3000` (`devUrl`) while `"windows": []` is configured, causing `AiEducationalBook.exe` to **hang headless with no visible window** and lock subsequent user launches via `tauri-plugin-single-instance`.
- **NEVER** run `Copy-Item` directly into `%LOCALAPPDATA%\AI Educational Book\AiEducationalBook.exe`.

## 2. Canonical Windows Build Pipeline
1. Export static Next.js frontend with webpack and 8 GiB heap (Turbopack hangs on Windows in Next 16.4.2):
   ```powershell
   $env:NODE_OPTIONS = '--max-old-space-size=8192'
   Set-Location 'C:\Users\delig\Desktop\app dev\ai-educational-book\apps\ai-educational-book-unified\apps\readest-app'
   node node_modules/dotenv-cli/cli.js -e .env.tauri -- node node_modules/next/dist/bin/next build --webpack
   ```
2. Compile Tauri Windows release with embedded `out/` assets (`tauri/custom-protocol`):
   ```powershell
   $env:CARGO_TARGET_DIR = 'C:\Users\delig\Desktop\app dev\ai-educational-book\recovery\cargo-target'
   node scripts/tauri.mjs build --no-bundle --config '{"build":{"beforeBuildCommand":""}}'
   ```
   Verify the produced `recovery\cargo-target\release\AiEducationalBook.exe` is **>= 75 MiB** (typically ~88–95 MB).

## 3. Mandatory Promotion via `Install-Windows.ps1`
- Promote **exclusively** via:
  ```powershell
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'C:\Users\delig\Desktop\app dev\ai-educational-book\Install-Windows.ps1'
  ```
- `Install-Windows.ps1` enforces:
  1. **Embedded Asset Gate (>= 75 MiB)** — rejects unbundled `cargo build` binaries.
  2. **Zombie Cleanup & Active-Window Guard** — cleans headless `MainWindowHandle == 0` zombies, refuses silent kill of visible windows without `-CloseRunning`.
  3. **Isolated Pre-Promotion Smoke Launch** — copies candidate to `%TEMP%` with isolated `WEBVIEW2_USER_DATA_FOLDER` and verifies a real visible window (`>= 400x300`) opens within 15s before touching `%LOCALAPPDATA%\AI Educational Book\AiEducationalBook.exe`.
  4. **Atomic Backup & Rollback** — backs up prior live binary to `recovery\install-rollback` and writes `install-receipt.txt`.

## 4. Cleanup & BBS Discipline
- Preserve `%LOCALAPPDATA%\AI Educational Book\UserData` and never stage temporary files with `git add` without committing or resetting (`git reset`).

## Rollback guard (mandatory before BBS release / install / session end)
Run `pwsh scripts/Check-RollbackGuard.ps1 -Fetch`. Non-zero exit = uncommitted, unpushed or diverged work; fix before releasing the BBS reservation. Never build/install a release from a branch that is behind or diverged from origin.

## Atlas BBS 기능 브랜치 예외

- 격리된 기능 브랜치의 푸시와 PR 생성은 로컬 BBS 임대가 응답하지 않아도 진행한다. 기존 브랜치와 파일을 덮어쓰지 않는다.
- main 직접 푸시와 강제 푸시는 금지한다. 동일 기기 워킹트리 덮어쓰기는 임대 확인 및 사용자 승인 없이 수행하지 않는다.
- 로컬 *.patch 파일만 남기고 종료하지 않는다. 기능 브랜치에 커밋·푸시하고 PR을 생성한다. 실제 권한 오류는 기록한다.
- GitHub Actions concurrency는 해당 워크플로 실행만 직렬화한다. 기기 간 파일 잠금을 대체하지 않는다. 배포 워크플로에는 brainwire-main-deploy-lock 그룹과 cancel-in-progress: false를 사용한다.
- CI와 보호 경로 검토를 통과한 일반 PR은 저장소 배포 정책을 따른다. 권한·시크릿·결제·보안·영구 삭제 경로는 별도 검토한다.
