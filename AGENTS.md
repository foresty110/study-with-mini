# Study with Mini 작업 지침

이 파일은 저장소 전체에 적용된다. 사용자의 현재 요청과 실제 코드를 우선하고, 기획 문서는 확정 여부를 확인한 뒤 적용한다. 작업과 관련된 파일만 읽고 필요한 범위만 수정한다.

## 프로젝트와 주요 위치

- Vue 3, Vite, JavaScript, CSS로 만든 공부 타이머다. Firebase Authentication의 Google 로그인, Cloud Firestore의 공부 기록·사용자 현황, Firebase Analytics, Firebase Hosting을 사용한다.
- `src/App.vue`: 입장·공부·완료 상태, 타이머, 탭 이탈, UI를 관리한다. `src/components/StudySetupDialog.vue`: 목표·시간·보상 입력을 담당한다. `src/style.css`: 화면 스타일이다.
- `src/lib/`: Firebase 초기화와 이벤트(`firebase.js`), 인증(`auth.js`), 기록 조회·저장(`records.js`), 사용자 공부 현황(`studyProfile.js`), 한국 날짜·16시간 제한(`studyDay.js`), BGM(`bgm.js`)을 분리해 둔다.
- `public/assets/library/`: 배경 이미지와 캐릭터·문·책 스프라이트가 있다. `firestore.rules`: 데이터 접근 규칙이다. `firebase.json`: Hosting과 Firestore 배포 설정이다.
- `docs/planning/features/`: 기존 기능 기획이다. `docs/planning/proposed/`: 새 작업실·로켓 화면을 위한 **논의 초안**이다. 초안의 미결정 사항이나 이미지 속 예시 숫자를 확정 요구사항으로 취급하지 않는다.
- 루트 `README.md`의 과거 구현 범위 설명은 일부 현재 코드보다 오래되었다. 실제 동작을 판단할 때 관련 코드를 확인한다.

## 구현할 때 지킬 흐름

- 타이머는 `phase`, `paused`, `remainingMs`, `deadline`, `sessionUsedMs`와 화면 가시성 처리에 걸쳐 있다. 시작·일시정지·재개·탭 이탈·종료 흐름을 함께 확인한다. 탭을 벗어나면 시간이 멈추고 복귀 시 포함/제외를 사용자가 고른다.
- 일일 공부 시간은 한국시간 날짜별로 합산하며 상한은 16시간이다. 기록을 삭제해도 사용한 공부 시간은 되돌리지 않는다. 날짜 경계를 다룰 때 `src/lib/studyDay.js`의 함수를 사용한다.
- 비회원 공부 기록은 저장하지 않는다. 로그인 사용자 기록은 `users/{uid}/records/{recordId}`에 저장한다. 사용자의 날짜별 공부 시간과 디데이는 `users/{uid}` 문서에 있다.
- 공부 기록 목록은 공부 화면 첫 진입 시 조회하고 저장 성공 후 갱신한다. 계정 변경 중 이전 요청의 응답이 새 계정 화면을 덮지 않도록 현재 요청·사용자 확인을 유지한다. Firestore 조회나 실시간 구독을 추가할 때는 호출 시점과 예상 읽기 수를 검토한다.
- Firestore 스키마나 접근 방식이 바뀌면 `firestore.rules`와 기존 데이터 호환성을 함께 확인한다. 관리자 인증 정보나 서비스 계정 키를 클라이언트 코드·`VITE_` 환경변수에 넣지 않는다.
- 기존 픽셀 아트 분위기와 레이어 순서, 공부방·도서관의 아침/밤 장면, 스프라이트 애니메이션을 고려한다. 화면 변경 시 좁은 화면과 타이머·대화상자 가림 여부도 확인한다.

## 요구사항과 문서

- 기능 요구사항을 함께 구체화할 때는 `.agents/skills/requirements-analysis/SKILL.md`를 사용한다. 확정 사실, 제안, 미결정 사항을 구분하고 검증 가능한 완료 조건을 적는다.
- 화면별 와이어프레임과 UI 동작을 정리할 때는 `.agents/skills/frontend-requirements/SKILL.md`를 사용한다. 화면 목적, 배치, 상태별 차이, 리소스, 상호작용, 반응형·접근성, 완료 조건을 기록한다.
- 화면 디자인, 레이아웃, 재사용 UI, 이미지·애니메이션을 바꾸거나 문서화할 때는 `.agents/skills/ui-design/SKILL.md`를 사용한다.
- 기능별 요구사항 문서는 맨 앞에 목차를 두고 주제별 소제목으로 나눈다. 긴 문단은 짧은 문단·목록으로, 비교할 수치는 표로 정리하며 목차 링크가 실제 소제목을 가리키는지 확인한다.
- 현재 구현을 바꾸는 작업이면 관련 기획 문서의 설명도 필요에 따라 갱신한다. 문서 작성 요청만 받은 경우에는 기능 구현으로 범위를 넓히지 않는다.

## 실행과 확인

- Node 버전은 `.nvmrc`(24)를 따른다. 의존성 설치는 `npm ci`, 로컬 실행은 `npm run dev`, 빌드는 `npm run build`다.
- 저장소에 별도 자동 테스트 스크립트는 없다. 변경한 흐름을 직접 확인하고, 배포 전에는 빌드와 관련 화면·로그인·Firestore 동작을 점검한다.
- `npm run deploy`는 Hosting과 Firestore 규칙을 함께 배포한다. 배포 대상은 `.firebaserc`의 `study-with-mini` 프로젝트다. 배포와 규칙 변경은 요청 범위를 확인하고 실행한다.
- `.env.local`은 개인 설정이며 Git에 포함하지 않는다. `.env.example`에는 변수 이름만 유지한다.
