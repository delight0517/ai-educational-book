# Atlas BBS 협업 규칙

- 격리된 기능 브랜치의 푸시와 PR 생성은 로컬 BBS 임대가 응답하지 않아도 진행한다. 기존 브랜치와 파일을 덮어쓰지 않는다.
- main 직접 푸시와 강제 푸시는 금지한다. 동일 기기 워킹트리 덮어쓰기는 임대 확인 및 사용자 승인 없이 수행하지 않는다.
- 로컬 *.patch 파일만 남기고 종료하지 않는다. 기능 브랜치에 커밋·푸시하고 PR을 생성한다. 실제 권한 오류는 기록한다.
- GitHub Actions concurrency는 해당 워크플로 실행만 직렬화한다. 기기 간 파일 잠금을 대체하지 않는다. 배포 워크플로에는 brainwire-main-deploy-lock 그룹과 cancel-in-progress: false를 사용한다.
- CI와 보호 경로 검토를 통과한 일반 PR은 저장소 배포 정책을 따른다. 권한·시크릿·결제·보안·영구 삭제 경로는 별도 검토한다.

실계정 검사에 필요한 비밀 이름은 AIEB_READONLY_URL, AIEB_READONLY_TOKEN, SECOM_READONLY_URL, SECOM_READONLY_TOKEN, BLUECLOUD_USERNAME, BLUECLOUD_PIN이다. AIEB probe는 기본적으로 127.0.0.1:8791에서 실행한다. GitHub 호스티드 러너에는 접근 가능한 인증 HTTPS 프록시가 필요하다. 세콤 URL은 /v1/readonly-smoke로 끝나야 한다. BlueCloud 기존 API는 GET 쿼리에 인증값을 사용하므로 제공자 접근 로그 정책을 확인한다. 비밀을 Git에 저장하지 않는다.
