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

## For AI 기록 흐름
1. 앱의 "📌 선택 → For AI TODO"가 For AI 토큰(`FOR_AI_BLUECLOUD_TOKEN` 또는 For AI 앱 설정)을 찾으면 직접 기록하고, **성공했을 때만** `✅TODO` 표시.
2. 토큰이 없으면 `outbox/`에 pending으로 저장(표시 없음). AI 세션이 `aieb_list_outbox` → `for_ai_notes_upsert`("AIEB" 노트의 `section` 추가) → `aieb_confirm_delivery` 순서로 전달하면 앱이 표시를 적용한다.

테스트: `node --test test/plugin.test.mjs`


## 추천 책장
AI는 사용자가 추천 저장을 요청하면 `aieb_save_book_recommendation`에
title, author, reason, url(HTTPS), exercise, tags를 전달합니다.
같은 제목과 저자는 기존 추천을 갱신합니다. 책 본문과 개인 원고는 저장하지 않습니다.
`aieb_list_book_recommendations`는 query와 limit으로 검색합니다.

기록은 `ai_export/creator-recommendations/`에 저장됩니다.
AIEB 데스크톱 작성기의 ‘플러그인 추천 책장’에서 새로고침하고
원하는 추천만 원고에 넣을 수 있습니다. 웹 브라우저만으로는 로컬 플러그인 파일에 접근할 수 없습니다.
플러그인과 앱은 같은 사용자 데이터 폴더를 사용해야 합니다.
기본 경로가 다르면 플러그인의 `AIEB_EXPORT_DIR`를 앱의 `ai_export`로 지정하세요.

윤서 PD의 만화 5권은 `aieb_add_creator_reading_list`로 한 번에 저장할 수 있습니다.
반복 실행하면 같은 책의 추천 메모를 갱신합니다.

MCP 없이 목록만 저장하려면 플러그인 폴더에서
`node seed-reading-list.mjs --dry-run`으로 확인하고
`node seed-reading-list.mjs --save`를 실행하세요.
필요하면 AIEB_EXPORT_DIR를 AIEB 앱의 ai_export 경로로 지정하세요.

## 개인 독서 후기와 추천
\`aieb_save_reading_feedback\`은 후기, 작품명 목록, 명시된 선호 가중치를
로컬 \`reader-profile.json\`에 저장합니다. 작품 여러 개에 대한 종합 후기는
각 작품에 별점을 매긴 것으로 해석하지 않습니다. 같은 id를 전달하면 수정합니다.
\`aieb_read_reader_profile\`로 확인하고 \`aieb_recommend_manga\`로 재추천하세요.
이미 후기를 남긴 제목은 추천에서 제외됩니다.

가중치 항목은 goal(목표), conflict(갈등), antagonist(적대 인물),
mystery(수수께끼), stakes(결과의 중요성), learning(배울 점)이며 -2~2입니다.
후기에서 명확한 기준만 반영하고 모호하면 중립으로 두세요.
후기 원문은 개인 데이터입니다. 공개 저장소에 올리지 마세요.

추천 도서는 기본적으로 \`want\`(읽고 싶은 책)로 저장됩니다.
\`aieb_update_book_reading\`에 추천 id, status(want/reading/read), 선택적 review를
전달하면 읽기 상태와 개인 독후감을 기록합니다. 추천을 갱신해도 읽기 기록은 유지됩니다.
데스크톱 책장에서 읽은 책의 독후감을 저장한 뒤 ‘독후감으로 복습 퀴즈’를 누르면
독후감 원고를 열고 기존 Recall 복습 화면으로 이동합니다.
