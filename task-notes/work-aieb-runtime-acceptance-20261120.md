# BBS Task Note: aieb-runtime-acceptance-20261120

- **Task ID**: `aieb-runtime-acceptance-20261120`
- **Canonical Source**: `C:\Users\delig\Desktop\app dev\ai-educational-book`
- **Installed Path**: `C:\Users\delig\AppData\Local\AI Educational Book\AiEducationalBook.exe`
- This legacy reservation was superseded by the user-authorized active AIEB backlog task `aieb-user-windows-backlog-20261202`; its reservation is paused/released to avoid overlapping root leases.

## Headless export/import route — source and candidate verified

- Added `--headless-roundtrip` to `App.xaml.cs` with explicit `--headless-source`, `--headless-output`, and `--headless-report` arguments.
- Added `HeadlessDocumentRoundTrip.cs`: imports DOCX, RTF, or TXT, saves a new RTF without a modal dialog, reopens it, and compares the document text. It refuses same-path input/output and refuses to overwrite an existing output.
- Candidate build passed: `dotnet build AiEducationalBook.csproj --configuration Release --no-restore --output task-artifacts/aieb-headless-roundtrip-build -p:IntermediateOutputPath=task-artifacts/aieb-headless-roundtrip-obj/Release/net8.0-windows/` — 0 warnings, 0 errors.
- Hidden-window candidate execution with synthetic Korean text, braces, a backslash, tab and newline exited 0. Its JSON report recorded `Passed=true`, `ExportedTextMatchesImportedText=true`, and 68 text characters.
- A second hidden-window run on a synthetic DOCX with Korean text and braces also exited 0; report recorded `Passed=true`, text match, and 40 text characters.
- Evidence: `task-artifacts/aieb-headless-roundtrip-retry-report.json`, `task-artifacts/aieb-headless-roundtrip-retry-output.rtf`, and `task-artifacts/aieb-headless-docx-report.json`.
- The installed executable was not changed or tested; the current installed process (PID 18072) was left untouched.

## Remaining runtime acceptance

- This source-level headless route is complete and checked in the canonical TODO.
- Installed-app visible launch/interaction is still unverified; keep that separate TODO gate open.
