# aieb-plugin

AI가 AIEB 작성기 문서를 **읽고**, For AI TODO를 **승인 흐름으로** 쓰게 하는 MCP stdio 서버 (의존성 없음).

## 등록 (Claude Code)
```
claude mcp add aieb -- node "C:\Users\delig\Desktop\app dev\ai-educational-book\tools\aieb-plugin\server.mjs"
```

## 데이터 위치
앱이 작성기를 열어 두는 동안 2.5초 디바운스로 `%APPDATA%\com.delight0517.ai-educational-book\ai_export\documents.json`을
원자적으로 갱신한다(IndexedDB를 직접 읽지 않으므로 앱 실행 중에도 잠금 없음). `AIEB_EXPORT_DIR`로 위치 변경 가능.

## 도구
| 도구 | 종류 | 설명 |
|---|---|---|
| `aieb_list_documents` | 읽기 | date/since/until/query 필터 |
| `aieb_read_document` | 읽기 | 본문 읽기 |
| `aieb_list_outbox` | 읽기 | For AI에 아직 못 간(pending) 요청 + 넣을 `section` |
| `aieb_confirm_delivery` | 쓰기 | `for_ai_notes_upsert`로 실제 기록한 뒤 호출 → 앱이 줄을 `✅TODO`로 표시 |
| `aieb_propose_todo` | 쓰기(승인 필요) | 제안 파일만 생성. 앱에서 사용자가 승인해야 For AI에 기록 |
| `aieb_save_discussion` | 쓰기 | 토론 요약을 책 이름·범위와 함께 `ai_export/discussions/`에 Markdown으로 저장 |
| `aieb_list_discussions` | 읽기 | 저장한 토론 노트 목록 |

## For AI 기록 흐름
1. 앱의 "📌 선택 → For AI TODO"가 For AI 토큰(`FOR_AI_BLUECLOUD_TOKEN` 또는 For AI 앱 설정)을 찾으면 직접 기록하고, **성공했을 때만** `✅TODO` 표시.
2. 토큰이 없으면 `outbox/`에 pending으로 저장(표시 없음). AI 세션이 `aieb_list_outbox` → `for_ai_notes_upsert`("AIEB" 노트의 `section` 추가) → `aieb_confirm_delivery` 순서로 전달하면 앱이 표시를 적용한다.

테스트: `node --test test/plugin.test.mjs`
