# AIEB iOS

AI Educational Book의 iPhone·iPad 앱입니다. 데스크톱 앱(Readest 기반)과 따로, SwiftUI로 새로 만듭니다.
Readest 코드는 가져오지 않고, 이 저장소의 `aieb_*` Rust 엔진에 있는 학습 로직만 Swift로 옮깁니다.

## 단계

| 단계 | 내용 | 상태 |
| --- | --- | --- |
| 1 | 뼈대: 하단 탭 5개, 오늘 탭, 서재(EPUB·PDF 가져오기, 읽기, 이어 읽기), 폰 안 저장, 읽은 시간과 나무 단계 | 코드 작성, Mac에서 빌드 전 |
| 2 | 복습 카드와 빈칸 퀴즈 (recall_engine.rs의 SM-2), 연속 기록, 매일 알림 | 코드 작성, 시뮬레이터에서 확인 |
| 3 | 글쓰기: 나의 글 목록, 편집기, [[링크]] | 예정 |
| 4 | AI 튜터: 책 근거 답변, 확인 퀴즈, 복습 카드로 저장 | 예정 |
| 5 | 성장: 스킬 트리, 숲 마을, 위젯, 데스크톱 동기화 | 예정 |

## 열기

- Xcode 16 이상, iOS 17 이상.
- `apps/aieb-ios/AIEB.xcodeproj`를 엽니다. 폴더가 Xcode와 자동으로 맞춰지는 프로젝트라서, `AIEB/`와 `AIEBTests/`에 파일을 넣으면 바로 빌드에 들어갑니다.
- 처음 열면 AIEB 타깃의 Signing & Capabilities에서 Team을 고르세요. 번들 ID는 `com.delight0517.ai-educational-book.ios`입니다.
- 테스트: `xcodebuild test -project AIEB.xcodeproj -scheme AIEB -destination 'platform=iOS Simulator,name=iPhone 16'`

## 구조

- `App/`: 앱 시작, 하단 탭, 화면 이동(AppRouter)
- `Models/`: SwiftData 모델. `GrowthSkill`은 데스크톱 `SkillNode`와 같은 필드라서 나중에 동기화할 수 있습니다.
- `Engine/GrowthEngine.swift`: `compute_tree_stage`, `detect_matching_skill` 이식, 연속 기록 계산
- `Engine/ZipArchive.swift`, `Engine/EPUBPackage.swift`: 외부 라이브러리 없이 EPUB을 풀고 읽는 순서를 찾습니다. 책 폴더 밖으로 나가는 경로는 막습니다.
- `Library/`, `Reader/`: 서재, 가져오기, EPUB(WKWebView)·PDF(PDFKit) 읽기
- `Today/`, `Growth/`: 오늘 탭, 성장 탭(1단계용 간단한 화면)

## 알려진 한계 (1단계)

- 아직 Mac에서 빌드하거나 실행해 보지 않았습니다.
- 큰 EPUB은 가져오는 동안 화면이 잠깐 멈출 수 있습니다.
- ZIP64 EPUB과 암호화(DRM) EPUB은 열 수 없습니다.
- 글자 크기 조절, 하이라이트, 목차 화면은 아직 없습니다.
