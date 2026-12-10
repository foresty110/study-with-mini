---
name: ui-design
description: Study with Mini의 화면 디자인과 재사용 UI를 설계, 구현, 검토할 때 사용한다. 시각 방향, 레이아웃, 리소스, 반응형, 접근성의 일관성을 다룬다. 화면별 기능·상태 전환 명세는 frontend-requirements 스킬을 사용한다.
---

# Study with Mini UI 디자인

화면 전체의 시각 언어를 유지하면서 각 화면의 목적에 맞게 배치한다. 공통 컴포넌트뿐 아니라 장면 이미지, 캐릭터, 화면 간 시각적 연결도 다룬다. 기능 요구사항과 화면별 상태 전환은 `requirements-analysis`, `frontend-requirements` 스킬과 해당 문서를 따른다.

## 작업 전 확인

- 대상 화면의 실제 구현, 관련 와이어프레임과 확정된 기획, 제공된 시안을 확인한다. 시안의 예시 문구·수치·기능을 확정 요구사항으로 간주하지 않는다.
- 시안에서는 영역 비율, 정보의 우선순위, 색과 질감, 픽셀 밀도, 투시각, 광원, 레이어 순서를 함께 읽는다. 눈에 띄는 한 요소만 복제해 전체 화면과 어긋나지 않게 한다.
- 바꾸는 요소가 여러 화면에서 반복되는지 확인한다. 반복된다면 기존 컴포넌트·토큰·리소스를 우선 재사용하고, 화면 고유의 표현은 해당 화면에 둔다.

## 프로젝트의 시각 기준

- 차분한 공부 공간을 픽셀 아트로 표현한다. 방·캐릭터·아이콘의 투시각, 픽셀 크기, 명암과 조명이 한 화면에서 어울리게 한다. 현재 승인된 시안과 리소스가 우선한다.
- 본문·입력·타이머 숫자는 `--font-body`(SUIT), 짧은 제목·버튼·로고는 `--font-display`(Galmuri11)를 기준으로 한다. 글꼴 선언은 `src/fonts.css`, 파일과 라이선스는 `public/assets/fonts/`에 있다. 작은 글씨의 가독성을 확인한다.
- 반복되는 색·간격·타이포그래피·테두리·그림자는 기존 `src/style.css`, `src/growth-theme.css`의 변수와 규칙을 확인한다. 토큰을 새로 만들 때는 실제 재사용과 변경 필요성이 있는 값만 묶는다.
- 화면의 UI 타입에 아래 지정 리소스를 사용한다. 화면별 지정 리소스가 공통 리소스보다 우선한다. 배경·캐릭터·장면은 `public/assets/library/`의 리소스를 확인한다.

## UI 타입별 리소스

경로의 기준은 `public/assets/ui/`이다. 크기가 다른 버튼은 같은 타입의 `small`·`medium`·`large` 중 화면 크기에 맞는 파일을 사용한다.

| UI 타입 | 지정 리소스 |
| --- | --- |
| 일반 카드·패널·대화상자 테두리 | `components/panel-timer.png` |
| 첫 화면 소개 패널·서비스 로고 | `components/panel-timer.png`, `components/logo-home.png` |
| 첫 화면 시작·로그인 버튼 | `components/button-primary-large.png`, `components/button-secondary-large.png` |
| 홈 프로필 바깥 패널 | `components/panel-profile.png` |
| 홈 날짜·시각 패널 | `components/panel-profile-date.png` |
| 오늘의 계획 아이콘 | `components/icon-daily-plan.png` |
| 홈 타이머·오늘의 계획 패널 | `components/panel-home-feature.png` |
| 홈 패널 제목 아래 구분선 | 로켓 프로젝트 제목과 같은 1px `#d5a8aa` 실선, 아래 여백 6px |
| 홈 오른쪽 패널 제목 | 아이콘 30px, 아이콘·제목 간격 8px, 가운데 세로 정렬, 공통 제목 글꼴 |
| 홈 오른쪽 패널 상세 팝업 버튼 | `components/button-detail-open.png`, 정사각형 버튼으로 표시하며 패널 제목 오른쪽 위에 정렬 |
| 중앙 공부 공간 패널 | `room-growth-panel.png` |
| 주요 행동 버튼 | `components/button-primary-{small|medium|large}.png` |
| 보조 버튼 | `components/button-secondary-{small|medium|large}.png` |
| 홈 타이머 시간 선택 버튼 | `components/button-time-preset.png` (원본 `components/button-time-preset-original.png`의 투명 여백을 정리한 표시용 리소스) |
| 종료·삭제 등 주의가 필요한 버튼 | `components/button-rose-{small|medium|large}.png` |
| 홈 타이머 시계·조작 버튼 | `components/icon-stopwatch.png`, `components/timer-controls-five.png` (재생·일시정지·종료·감소·증가) |
| 프로필 핀·날짜 아이콘 | 각각 `components/icon-pin.png`, `components/icon-calendar.png` |
| 홈 방명록 책 아이콘 | `components/icon-guestbook.png` |
| 홈 로고 | `components/logo-home.png` |
| 홈 상단 배경 | `home-header-skyline.png` |
| 상단 배너 BGM 조작부의 패널 | `components/panel-header-bgm.png` |
| 상단 배너 BGM 조작 아이콘 스프라이트 | `components/icon-bgm-controls.png` |
| 비회원 프로필 캐릭터 | `components/profile-default.png` |

지정된 아이콘이 있는 자리에는 이모지를 임의로 대체하지 않는다. `study-ui-atlas.png`는 여러 UI 그림이 함께 들어 있는 이미지이며, 표에 없는 UI 타입의 대체재로 임의 사용하지 않는다.

## 이미지 리소스의 크기 조절

- 패널과 버튼의 텍스트·상태·조작은 HTML 요소로 유지하고, 이미지 리소스는 외형에 적용한다. 기능 전체를 한 장의 이미지로 만들지 않는다.
- 크기가 변하는 픽셀 테두리는 `border-image`의 9분할로 적용한다. 원본의 투명 여백과 장식이 시작되는 지점을 확인해 분할값을 정하고, 모서리가 늘어나거나 잘리지 않는지 실제 화면에서 확인한다. 비율이 다른 패널에 기존 분할값을 그대로 복사하지 않는다.
- 스프라이트를 CSS 배경으로 사용할 때는 원본 전체 크기와 **각 그림의 불투명 픽셀 경계**를 먼저 확인한다. 프레임이 같은 간격으로 놓였다고 가정하거나 눈대중의 `background-position`만 복사하지 않는다. 버튼에 보여줄 원본의 잘라내기 범위가 그림 경계보다 사방으로 조금 넓어야 외곽선과 그림자가 온전히 보인다.
- `background-size`로 정해지는 원본 잘라내기 폭·높이와 `background-position`을 함께 계산한다. 위치의 백분율은 원본 전체 폭에 직접 곱해지는 값이 아니라 **배경 크기와 버튼 크기의 차이**에 적용된다. 예를 들어 목표 그림의 시작 좌표가 `x`, 원본 폭이 `W`, 잘라내기 폭이 `w`이면 가로 위치는 `x / (W - w) × 100%`다. 세로도 같은 방식으로 계산한다. 프레임마다 크기나 간격이 다르면 각 버튼에 별도 크기·위치를 적용하거나 표시용 파일을 분리한다.
- 버튼의 표시 비율은 잘라내기 범위의 비율과 맞춘다. 잘라내기 범위 안에서 그림이 잘리면 배경 위치·크기를 고치고, 버튼 경계 밖에서 잘리면 부모의 `overflow`, flex 축소, 최소 높이와 패딩을 확인한다. 상위 스타일이 `background` 단축 속성이나 `min-height`를 다시 지정하는지도 최종 계산 스타일에서 확인한다.
- 스프라이트를 바꾼 뒤에는 대기·진행·일시정지·비활성 상태에서 모든 버튼의 외곽선과 그림자가 보이는지 확인한다. 버튼이 모인 패널은 좁은 데스크톱 폭과 넓은 폭에서 각각 확인한다.
- 상단 BGM 패널은 `panel-header-bgm.png`를 사용한다. 현재 `src/style.css`와 `src/growth-theme.css`의 `border-image` 분할값은 위·아래 `235`, 좌·우 `230`이며, 반응형 테두리 두께는 `--bgm-frame`이다. 이 원본에는 투명 여백이 있으므로 리소스나 크기를 바꿀 때 분할값도 다시 확인한다.
- 상단 배경 `home-header-skyline.png`는 패널 테두리와 별개다. 원본과 배너의 가로세로 비율이 달라 한 장을 배너 전체에 맞춰 늘리거나 위·아래만 잘라 쓰면 달·행성 같은 주요 그림이 사라진다. `src/growth-theme.css`처럼 배경 분위기와 주요 그림을 별도 레이어로 배치하고, 각 레이어의 비율과 위치가 화면 폭에 따라 바뀌게 한다. 새 배너 이미지를 받으면 이 배치도 함께 확인·조정한다.

## 화면과 컴포넌트 설계

- 주요 행동과 현재 상태가 먼저 보이도록 크기·위치·대비를 정한다. 같은 기능은 화면 사이에서 비슷한 모양과 위치를 유지하되, 화면별 요구사항과 사용자가 확정한 시안을 우선한다.
- 버튼·입력·패널에는 해당 기능에 필요한 기본, 호버, 초점, 눌림, 선택, 비활성, 로딩, 오류, 완료 상태를 정의한다. 색만으로 상태를 구분하지 않는다.
- 배경 장면, 장식, 캐릭터, 인터랙션 UI의 레이어를 구분한다. 장식이 버튼·텍스트·대화상자를 가리지 않게 한다.
- 웹 화면 폭과 확대 비율이 달라져도 텍스트 줄바꿈, 이미지 비율, 버튼 크기, 가로 넘침, 스크롤과 대화상자 가림을 확인한다. 특히 상단 배너는 대표적인 데스크톱 폭 두 가지 이상에서 배경 그림, 로고, 설명, BGM 패널의 위치와 높이를 확인한다. 고정 크기 이미지의 무리한 확대를 피하고, 프레임 모서리와 중심부가 각기 적절하게 늘어나도록 한다.
- 움직임은 내용 이해나 피드백에 필요한 만큼 사용한다. `prefers-reduced-motion` 환경에서 핵심 정보를 잃지 않게 한다.

## 마무리 확인

- 의미 있는 HTML 구조, 접근 가능한 버튼 이름, 보이는 키보드 초점, 읽기 쉬운 대비와 이미지 대체 설명을 적용한다. 장식 이미지는 중복 설명을 만들지 않는다.
- 이미지와 폰트의 사용 권한·용량을 확인하고, 필요한 해상도만 제공한다. 수정한 화면의 실제 크기와 주요 상태를 확인한 뒤 관련 화면 문서와 리소스 경로를 갱신한다.
- 문서만 요청받은 작업은 문서 범위에서 마친다. 화면 구현을 요청받으면 해당 화면과 영향받는 공통 요소를 함께 확인한다.

## 참고 기준

- [GOV.UK Design System: Styles, Components, Patterns](https://design-system.service.gov.uk/get-started/): 시각 규칙, 재사용 요소, 사용 흐름의 구분.
- [USWDS Design Tokens](https://designsystem.digital.gov/design-tokens/): 반복되는 디자인 결정의 토큰화.
- [W3C WAI Forms](https://www.w3.org/WAI/tutorials/forms/) 및 [Layout](https://www.w3.org/WAI/perspective-videos/layout/): 입력과 반응형 레이아웃의 접근성.
- [MDN: Reduced motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Media_queries/Using_for_accessibility): 움직임 축소 설정 대응.
