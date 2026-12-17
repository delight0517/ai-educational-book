# AIEB dynamic sky desktop and FF control — 2026-12-11

- Project: `ai-educational-book-unified` (Windows Tauri v2 / Readest app).
- Canonical root: `C:\Users\delig\Desktop\app dev\ai-educational-book`; product source: `apps/ai-educational-book-unified/apps/readest-app`.
- Source revision: branch `main`, HEAD `cf6fdd9f7aefc1ba0826cc4c2f7c3b8aa34042f8`, package `0.2.18`.
- Baseline: 298 pre-existing changed/untracked paths. Preserve all unrelated source and generated data; build only if exact source provenance is safely isolated and release gates pass.
- Objective: create a desktop sky wallpaper feature using local time/season and free weather data, with an explicit location permission/selection flow; expose a narrow local control so FocusFense can turn the sky black while configured apps are active.
- Reservation: `bb-40272fc6-1273-425b-a0e3-c5606504aaee`, current session `01a263dd-4aeb-7583-bbab-ca6d9bf3ed42`.
- Planned paths are limited to this note, the new sky desktop UI/service, its Tauri native adapter and the Tauri command registration. FocusFense source is a separate owner/task and needs its own reservation before edits.
- Acceptance: validate source/configuration; build through the documented webpack + embedded-assets pipeline; install only through `Install-Windows.ps1` after its isolated smoke check is proven safe. No bare Cargo build or direct EXE copy.
- UI gate: before launch/capture, verify a task-owned isolated AI destination and backend. If unavailable, continue source/build preparation and leave physical desktop untouched.
- Last checkpoint: root source is highly dirty and `RECOVERY_STATUS.json` permits a reviewed candidate only; installed release is not verified by the current BBS context. No source files changed yet.



## 구현 및 검증 체크포인트 (2026-12-11)
- 설정의 Sky Desktop 패널 구현: Open-Meteo 도시 검색/선택, 허용 시 위치 사용, 현지 시간대·반구·계절 고려 하늘 PNG 생성 후 Tauri Windows 명령으로 적용.
- Windows 명령은 PNG와 설정을 `%LOCALAPPDATA%/AI Educational Book/SkyDesktop`에 원자적으로 저장하고 `SystemParametersInfoW`로 배경을 적용.
- Windows Rust `cargo check --locked --target x86_64-pc-windows-msvc` 통과(기존 `persist_to` dead-code 경고 1건). TypeScript 검사에서는 이 변경 오류 없음; 기존 `ReadingStatsTracker.tsx` 미사용 상수와 pdfjs 선언 오류가 남음.
- 본 변경 기준 정본은 미검토 dirty path가 많아 공식 빌드/설치 및 UI 시작 검증은 미수행. 설치된 앱에 활성화됐다고 주장하지 말 것.
