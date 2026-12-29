# aieb-plugin

AI가 AIEB 작성기 문서를 **읽고**, For AI TODO를 **승인 흐름으로** 쓰게 하는 MCP stdio 서버 (의존성 없음).

## 등록 (Claude Code)
```
claude mcp add aieb -- node "C:\Users\delig\Desktop\app dev\ai-educational-book\tools\aieb-plugin\server.mjs"
```

## 플래시 카드와 Codex 연결

같은 OS 사용자로 AIEB와 MCP 클라이언트를 실행합니다. 작성기를 열어 문서 내보내기가
갱신된 뒤 Codex에서 다음과 같이 로컬 서버를 등록합니다. 경로는 실제 설치 위치로 바꿉니다.

```powershell
codex mcp add aieb -- node "C:\path\to\ai-educational-book\tools\aieb-plugin\server.mjs"
```

기본 폴더가 앱의 데이터 폴더와 다르면 MCP 서버의 `AIEB_EXPORT_DIR`을 앱의
`ai_export` 절대 경로로 설정합니다. 다른 OS 사용자의 폴더를 공유하지 마세요.
서버는 해당 폴더를 읽을 수 있는 로컬 프로세스로 실행됩니다.

문서를 읽은 뒤 원하는 구절을 지정해 카드 생성을 요청하면
`aieb_propose_cards`가 원문과 카드 제안을 저장합니다. AIEB의
플래시 카드 → GPT 카드 제안에서 새로고침하고 내용을 확인해 승인하세요.
승인 전에는 기존 카드가 변경되지 않습니다. 카드 목록에서는 여러 항목을 선택해 삭제할 수 있습니다.

이 방식은 로컬 stdio MCP용입니다. ChatGPT 웹의 원격 커넥터에는 바로 등록할 수
없습니다. 원격 연결에는 별도 HTTPS MCP 서버, 계정 인증과 동의, 사용자별 저장소 및
배포가 필요합니다. 로컬 파일 경로와 토큰을 공개 서버에 노출하지 마세요.

## 데이터 위치
앱이 작성기를 열어 두는 동안 2.5초 디바운스로 `%APPDATA%\com.delight0517.ai-educational-book\ai_export\documents.json`을
원자적으로 갱신한다(IndexedDB를 직접 읽지 않으므로 앱 실행 중에도 잠금 없음). `AIEB_EXPORT_DIR`로 위치 변경 가능.

## 도구
| 도구 | 종류 | 설명 |
|---|---|---|
| `aieb_propose_cards` | 쓰기(앱 승인 필요) — 본문 구절에서 카드 제안 |
| `aieb_list_documents` | 읽기 | date/since/until/query 필터 |
| `aieb_read_document` | 읽기 | 본문 읽기 |
| `aieb_list_outbox` | 읽기 | For AI에 아직 못 간(pending) 요청 + 넣을 `section` |
| `aieb_confirm_delivery` | 쓰기 | `for_ai_notes_upsert`로 실제 기록한 뒤 호출 → 앱이 줄을 `✅TODO`로 표시 |
| `aieb_propose_todo` | 쓰기(승인 필요) | 제안 파일만 생성. 앱에서 사용자가 승인해야 For AI에 기록 |

## For AI 기록 흐름
1. 앱의 "📌 선택 → For AI TODO"가 For AI 토큰(`FOR_AI_BLUECLOUD_TOKEN` 또는 For AI 앱 설정)을 찾으면 직접 기록하고, **성공했을 때만** `✅TODO` 표시.
2. 토큰이 없으면 `outbox/`에 pending으로 저장(표시 없음). AI 세션이 `aieb_list_outbox` → `for_ai_notes_upsert`("AIEB" 노트의 `section` 추가) → `aieb_confirm_delivery` 순서로 전달하면 앱이 표시를 적용한다.

테스트: `node --test test/plugin.test.mjs`
