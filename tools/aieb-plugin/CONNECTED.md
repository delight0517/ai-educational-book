# AIEB · 세콤 · 블루클라우드 연결

기존 AIEB MCP 문서 도구와 함께 세콤 일정·지원 기록, AIEB BlueCloud 노트를 조회합니다. 계정과 토큰은 서로 분리됩니다. 두 서비스 사이에 데이터를 자동 복사하거나 수정하지 않습니다.

## 설정

1. 세콤 Cloud를 실행하거나 HTTPS로 배포합니다. 세콤에서 사용자별 `mcp` 범위 토큰을 발급합니다. Cloud 설명은 세콤 저장소의 cloud/README.md를 참고하세요.
2. MCP 실행 환경에 `AIEB_SECOM_MCP_URL`을 설정합니다. 예시는 `http://127.0.0.1:8787/mcp`입니다. 외부 주소는 HTTPS를 사용합니다.
3. `AIEB_SECOM_MCP_TOKEN`은 OS 비밀 저장소 또는 MCP 실행 환경의 비밀 설정에 넣으세요. 채팅·Git·주소에 넣지 마세요.
4. AIEB 데스크톱에서 블루클라우드에 로그인합니다. `AIEB_BLUECLOUD_SESSION_FILE`을 AIEB 앱 데이터 폴더의 `bluecloud_session.json` 절대 경로로 설정합니다. 기존 AIEB가 저장한 세션 파일에는 PIN이 포함되므로 파일 접근을 제한하세요. 해당 파일은 복사해 공유하지 마세요.
5. 노트 본문을 AI에 제공하려면 `AIEB_ALLOW_BLUECLOUD_NOTES=1`을 명시적으로 설정합니다. 이 설정 없이 상태 확인만 가능합니다. 상태 확인도 블루클라우드에 인증 요청을 보냅니다.
6. 기존 AIEB MCP 실행 파일을 `node tools/aieb-plugin/connected-server.mjs`로 지정합니다. 연결 후 “연결 상태 확인”, “이번 주 세콤 일정”, “블루클라우드 노트 읽기”를 요청합니다.

## 도구

- aieb_connections_status: 실제 인증 요청 결과를 확인합니다.
- aieb_secom_schedule: 세콤 클라우드의 마감과 일정을 읽습니다.
- aieb_secom_applications: 지원 기록 요약을 읽습니다.
- aieb_bluecloud_notes: 명시적으로 허용한 AIEB 노트를 읽습니다.

## 범위와 주의

세콤 클라우드에는 동기화된 자료만 보입니다. PC 앱의 미동기화 자료는 보이지 않습니다. 블루클라우드 조회는 기존 AIEB의 /api/get 계약을 사용하며 PIN이 HTTPS 요청의 쿼리에 포함됩니다. 서버·프록시의 URL 로그에 PIN이 남을 수 있어 운영 전 로그 마스킹과 인증 방식 개선이 필요합니다. 세션 파일이 없거나 인증이 실패하면 연결 실패로 표시합니다.

이 서버는 로컬 stdio용입니다. ChatGPT 웹에 직접 등록되는 공개 HTTPS 서버는 아닙니다. 원격 연결에는 별도 HTTPS 배포와 사용자별 OAuth·권한 검증이 필요합니다. 토큰을 URL에 넣지 마세요.

## 검사

`node --test tools/aieb-plugin/connected-core.test.mjs`

모의 응답으로 계약을 검사합니다. 실제 계정 연결과 기기 테스트는 별도로 확인하세요.
