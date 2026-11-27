# Study with Mini

Vue · CSS · Firebase Authentication · Cloud Firestore · Firebase Hosting을 사용한다. 비회원 기록 저장에는 IndexedDB용 idb 패키지를 사용한다.

## 현재 구현 범위

확정한 도서관 시안으로 첫 화면, 목표·시간·보상 입력 팝업, 순간이동과 랜턴 점등, 공부 중 화면 미리보기를 구현했다. 현재 타이머는 입력한 시간을 표시하며 실제 시간 측정이나 기록 저장은 하지 않는다. 캐릭터는 확정한 1종을 사용한다. 첫 접속의 3종 선택 팝업과 선택 기억은 나머지 캐릭터 외형을 정한 뒤 연결한다.

앞줄 가운데 책상을 미리보기 좌석으로 사용한다. 배경과 캐릭터는 `public/assets/library/`에서 관리한다. 내장 이미지 생성 도구로 확정 시안의 배경에서 UI와 캐릭터를 제거하고, 같은 캐릭터의 정면 및 공부하는 뒷모습을 투명 이미지로 분리했다.

## 개발

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Firebase 콘솔에서 프로젝트를 만들고 웹 앱을 등록한 뒤 SDK 설정의 apiKey, authDomain, projectId, appId를 `.env.local`에 입력한다. 설정값은 빌드에 포함되는 공개 클라이언트 설정이며, 관리자 서비스 계정 키를 넣으면 안 된다. 데이터 접근은 Firestore 규칙으로 제한한다.

## Firebase 연결과 배포

1. Firebase Authentication에서 Google 로그인과 지원 이메일을 설정한다.
2. Cloud Firestore 데이터베이스를 생성한다. 한국 이용자가 주 대상이라면 서울 리전을 검토한다. 위치는 생성 전에 확인한다.
3. 아래 명령으로 Firebase CLI에 로그인한다. 배포 대상 프로젝트는 `.firebaserc`에 설정돼 있다.

```sh
npm run firebase:login
npm run deploy
```

배포 결과에 나온 Hosting 주소에서 서비스에 접속한다. Firebase Authentication의 승인된 도메인에 서비스 도메인이 등록되어 있는지 확인한다. 개발 중 Google 로그인을 사용하려면 localhost도 등록한다.

배포 명령은 웹사이트와 Firestore 규칙을 함께 반영한다. 현재 규칙은 로그인한 사용자의 users/{uid} 문서와 그 아래 records만 허용한다. 필드 검증은 기록 기능 구현 시 추가한다.

Firebase Hosting 무료 전송 한도 초과로 서비스가 중단되는 일을 피하려면 운영 시 Blaze 요금제와 예산 알림을 검토한다. 알림은 지출 상한이 아니다.

## 기획서

[프로젝트 개요](docs/planning/overview.md)
