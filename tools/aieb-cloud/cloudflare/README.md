# Cloudflare AIEB 카드 연결

Workers 한 개, D1 데이터베이스 한 개, KV 네임스페이스 한 개를 사용합니다.
서버를 상시 실행하지 않습니다. D1은 공유 본문과 카드 제안을 저장하고 KV는
OAuth 상태와 토큰에 사용합니다. 복습 기록은 AIEB에 로컬로 남습니다.
기존 Supabase 경로와 독립적입니다. Cloudflare 경로에는 Supabase가 필요 없습니다.

## 최초 설정

Cloudflare 계정과 Google Cloud OAuth 웹 애플리케이션 자격 증명이 필요합니다.
이 저장소에는 실제 계정 ID, 비밀 키 또는 배포 주소가 들어 있지 않습니다.

1. 이 폴더에서 Node.js 24와 `npm ci`를 사용합니다.
2. `npx wrangler login`으로 본인 Cloudflare 계정에 로그인합니다.
3. `npx wrangler d1 create aieb-study-cards`와
   `npx wrangler kv namespace create aieb-oauth`를 실행합니다.
   출력된 ID를 `wrangler.jsonc`에 입력합니다. 기존 자원이 있으면 새로 만들지
   말고 해당 ID를 사용합니다.
4. `PUBLIC_ORIGIN`을 실제 Worker HTTPS 주소로 설정합니다. 끝에 슬래시를
   붙이지 않습니다. `APP_ORIGINS`에는 AIEB 웹과 앱의 정확한 Origin만 쉼표로
   구분해 넣습니다. 예를 들어 `https://your-app.example,tauri://localhost,http://tauri.localhost,https://tauri.localhost`입니다.
   실제 앱의 Origin을 확인하고 사용하지 않는 값은 제외하세요.
5. Google Cloud Console에서 웹 애플리케이션 OAuth 클라이언트를 만들고
   승인된 리디렉션 URI에 `PUBLIC_ORIGIN/google/callback`의 실제 주소를 등록합니다.
   Google 동의 화면이 테스트 상태라면 허용한 테스트 사용자만 로그인할 수 있습니다.
6. 다음 명령으로 비밀 값을 대화형으로 입력합니다. 키를 Git에 넣지 마세요.

```sh
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put SESSION_SECRET
npx wrangler d1 migrations apply aieb-study-cards --remote
npm run check
npm run deploy
```

SESSION_SECRET에는 암호학적으로 안전한 임의 문자열 32자 이상을 사용합니다.
예를 들어 로컬에서 `openssl rand -base64 48`로 생성합니다.
실제 비밀 값은 터미널 기록이나 저장소에 남기지 마세요.

## AIEB와 ChatGPT 연결

1. AIEB 웹/앱 빌드에 `NEXT_PUBLIC_AIEB_CLOUDFLARE_URL`을 Worker의 HTTPS
   Origin으로 설정합니다. 빌드 시 반영됩니다.
2. AIEB 플래시카드에서 Google 로그인 및 연결 키 만들기를 누릅니다.
   발급 키를 앱에 붙여넣습니다. 키는 현재 앱 세션에만 저장되므로
   재시작 후 다시 연결할 수 있습니다. 새 키를 발급하면 이전 키가 무효화됩니다.
3. ChatGPT에서 사용자 지정 MCP 연결을 지원하는 계정이라면
   `https://WORKER/mcp`를 추가하고 같은 Google 계정으로 승인합니다.
   ChatGPT 측의 기능 제공 여부는 계정 설정에 따라 달라집니다.
4. 글에서 원하는 부분을 선택해 AI 카드 공유를 누르고 확인합니다.
   ChatGPT에 공유 본문 조회와 카드 제안을 요청합니다.
   AIEB에서 제안을 불러와 확인 후 승인합니다.

OAuth는 Cloudflare의 공식 OAuth provider를 사용합니다. 앱 키는 해시만
D1에 저장합니다. 본문은 사용자가 공유를 확인한 경우에만 업로드합니다.
OAuth 접근은 공유 본문 조회와 카드 제안에 한정됩니다. 앱 연결 해제는
현재 세션 키를 지웁니다. 서버에서도 키를 폐기하려면 계정 화면에서 새 키를
발급해 이전 키를 무효화하세요.

## 비용과 운영

Workers, D1, KV의 무료 한도 안에서는 유료 서버가 필요하지 않습니다.
각 서비스의 요청, 행 읽기·쓰기, 저장 용량과 KV 쓰기 한도를 확인하세요.
무료 한도를 넘으면 요청이 실패할 수 있으며 유료 플랜에서는 추가 비용이
발생할 수 있습니다. 대량 사용자나 자동 호출에는 사용량 알림과 속도 제한을
추가하세요. 이 구현은 OpenAI API를 직접 호출하지 않습니다. ChatGPT에서
카드를 제안하는 방식이며 ChatGPT 이용 한도는 해당 계정 정책을 따릅니다.

배포 후 `/.well-known/oauth-protected-resource/mcp` 메타데이터와
인증 없는 `/mcp`의 401 응답을 확인하세요. 두 Google 계정으로 본문 격리,
제안 승인, 앱 키 교체 및 OAuth 연결을 실제 환경에서 검증해야 합니다.
