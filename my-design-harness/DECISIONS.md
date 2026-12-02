# my-design-harness — 결정 기록

> 하네스 설계 중 확정된 결정만 적는다. 대화가 끊겨도 이 파일에서 이어간다.

## 기반

- 허들링 클럽 design-flow-harness(강의 2026-09-18)를 개조해 어떤 UI/UX 프로젝트에든 쓰는 개인 하네스
- 첫 버전 디자인시스템: 당근 SEED

## 구조 결정

- 코드가 정본, Figma는 코드에서 캡처한 기록용 (Figma 시안을 먼저 받는 경우도 지원)
- 디자인 탐색용 하네스와 구현용 하네스를 분리
- SEED에 없는 부품은 Custom 컴포넌트 신설 허용 — 등록 절차 필수
- 프로토타입 깊이: 화면 이동 + 상태 전환 + API 모킹(msw)
- 공통 원칙(core)은 플러그인에, 프로젝트별 규칙(adapter)은 프로젝트에 둔다. 둘이 다르면 adapter 우선

## 운영 결정

- 기술 스택: SEED React + Vite + msw
- 산출물 형식: 규칙은 md, 화면·상태·문구는 JSON (Claude Code판으로 변형)
- 사람 승인 지점: 방향 · 구조 · 최종 세 곳
- 레퍼런스 출처: uibowl(유료) · 직접 캡처 둘 다 지원 — 분석 단계는 출처와 무관하게 동작
- 보관 방식: Claude Code 플러그인(엔진) + 프로젝트 템플릿(CLAUDE.md · PRD · design/)
- 시범 프로젝트: 화면 3~5개 규모의 신규 PRD (주제 미정)

## Step 1 — 요구사항

1. 자동화 대상: PRD → 경쟁사·레퍼런스 분석 → 화면 구조 → 규칙(SEED 매핑) → 코드 프로토타입 → UX 검수(원칙·라이팅)
2. 사용자: 나 (1인 디자이너 겸 프론트 빌더)
3. 성공 기준: 시범 PRD 화면이 모든 게이트 통과 + 걸린 시간·재작업 횟수 기록
4. v0 범위(이것만 한다): PRD부터 동작하는 프로토타입(화면 이동 · 상태 전환 · msw)까지. 경쟁사 분석은 기본판(경쟁 앱 3~5개 기능·흐름 비교, 화면 패턴, 차별 포인트)
5. v1로 미룸: Figma 캡처 기록, 경쟁사 분석 심화(가격 · 리뷰 · 비즈니스 모델 · 포지셔닝), 실제 백엔드 연결 — **v1.0.0 에서도 하지 않았다.** v1.0.0 은 Yielda 시범 회고로 드러난 게이트 · 검수 결함 수정이다 (CHANGELOG.md)

## Step 2 — 파이프라인 (상세: PIPELINE.md)

- 탐색(P0 PRD 점검 → P1 경쟁사·레퍼런스 → P2 구조 → P3 방향·규칙) / 구현(P4 프로토타입 → P5 UX 검수) — 인계 묶음으로 분리
- 사람 승인: G2 구조 · G3 방향 · G5 최종
- 대표 2안은 코드로 렌더 · 문구는 content.json 분리 · 폴더 design/00~05
- 모든 UX 판단에 근거 태그 필수, llm-inferred 단독은 Critical/Major 불가

## Step 3 — 에이전트 (상세: ROLES.md)

- 7개: reference-collector · research-analyst · structure-builder · rules-builder · ux-writer · prototype-builder · ux-auditor(읽기 전용, P2·P5)
- P0는 에이전트 없이 스킬+스크립트 · 코디네이터는 배정과 판정 전달만
- 대표 2안은 src/preview/의 버리는 코드 · 코드 안 문구는 content.json 키만
- 모델: 기본 sonnet, research-analyst · ux-auditor만 상위 모델

## Step 4 — 게이트 (상세: GATES.md)

- 스크립트가 가를 수 있는 건 스크립트로 · 근거 앱↔raw 파일, 부품↔SEED 목록 대조로 지어낸 근거 차단
- 캡처에 코드 해시 기록 → 옛 캡처로 한 검수 차단
- 통과 점수 4/5 · 캡처 390×844 기본 · ESLint + 토큰 검사 스크립트
- 같은 게이트 3회 실패 시 사용자 보고 · P5 수정 최대 3라운드

## 완료한 작업

- UX 라이팅 · UX 원칙 가이드를 core(`guides/`)와 adapter 틀(`template/design/rules/`)로 분리. PlayLink 전용 규칙은 `examples/playlink/`에 원문 보관

- S5-02 탐색 에이전트 5개 작성 · validate 통과. 검토 판정:
  - 주 행동 정책은 **상태 단위** (빈 화면·오류는 행동이 다르다) — 화면 단위안 반려
  - 사람 승인은 `design/approvals.json`에 코디네이터가 기록, 다음 단계는 이 파일로 확인
  - 직접 캡처는 `design/01-research/inbox/`에 넣고 collector가 raw/로 **복사**한다 (inbox는 원본으로 남김 — collector 편집 범위는 raw/뿐)
  - config 키 `referenceSource` · screens.json `prdScope`/`prdRef` · analyst opus · direction.md 선택 이유는 사용자 선택 후 기입 — 채택
  - v0는 지식 스킬 없이 guides 직접 읽기

- S5-02b 반영 완료 · validate 통과. 남은 판정:
  - 승인 뒤 산출물 변경 감지: approvals 기록에 그 단계 산출물 해시를 함께 남기고, 게이트 스크립트가 현재 해시와 대조한다 (스크립트 단계에서 구현)
  - flows.md 상태 칸은 그 화면의 필수 상태 id만 허용 — check-contract가 검사, structure-builder 문구는 스크립트 단계에서 함께 보강

- S5-03 구현 에이전트 2개 작성 · 7개 목록 확인. 검토 판정:
  - **뼈대는 P4가 아니라 프로젝트 시작 시 `/init`(scaffold 스크립트)으로 깐다** — P3 대표 2안·SEED 목록이 설치된 앱을 필요로 하므로
  - prototype-builder 편집 범위에 루트 설정 파일 포함 (의존성 추가 등)
  - `code-hash` 스크립트 추가 · 캡처 스크립트 없으면 P4 멈춤 (채택)
  - 새 형식 채택: `04-build/routes.json` · `04-build/captures/index.json` · `05-review/history/review-r{n}.json` · `src/lib/content.ts`가 content.json 직접 로드

- S5-03b 반영 완료 · 뼈대는 `/init`만 만든다. prototype-builder 산출물 목록의 뼈대 언급도 함께 정리(채택)
- 사람 승인은 `/approve <gate>` 명령으로만 기록한다 (자연어 추정 대신 명시적 명령 — 승인 누락·오기록 방지)

- S5-04 스킬 11개 작성 · validate 통과 · 에이전트 연결(context: fork + agent: 플러그인:이름) 동작 확인. 검토 판정:
  - init · approve는 사용자만 실행 (모델 자동 호출 차단) — 채택. AI가 스스로 승인하는 경로가 없다
  - approve가 G3 확정 표시까지 한다 — 채택. 순서: 게이트 PASS → confirmed → 해시
  - **해시 계산은 스킬 문서가 아니라 스크립트 공통 모듈 한 곳에만 둔다** (approve와 게이트 스크립트가 같은 코드를 부른다 — 두 곳에 쓰면 갈라져 승인이 이유 없이 무효가 된다)
  - **check-rules는 confirmed 표시를 요구하지 않는다** (approve가 check-rules PASS 뒤에 confirmed를 쓰므로, 요구하면 교착). confirmed + G3 기록 확인은 P4 입구에서
  - 스크립트는 Node(.mjs)로 통일, 외부 의존성 없이 (capture만 프로젝트에 설치된 Playwright 사용)

- S5-05a 탐색 게이트 스크립트(G0~G3) + 공통 모듈 · 테스트 62/62. 판정: 앱 표기는 `-` 없는 한 토큰 · SEED 목록은 node_modules 직접 · check-rules `--draft`(선택 전 대기 표시)
- S5-05b 구현 게이트(G4·G5) · scaffold · lint-tokens · capture · check-phase · 테스트 138/138 · 빈 폴더 /init → build 성공 · 실제 SEED로 캡처 해시 일치 확인
  - 판정: 화면 파일 안 SEED 조립 컴포넌트는 정적 검사로 못 가름 → ux-auditor 일관성 점검 몫 · check-phase가 진입점 B/C를 P0 멈춤으로 표시 → v1 개선(시범은 진입점 A)
  - prototype-builder의 lint 탐색을 `lint-tokens`로 좁힘 (접두어 탐색이 lint-copy를 먼저 집어 lint-tokens가 안 돌 위험)
- **v0 조립 완료 → 시범 테스트 단계 (RUNBOOK.md)**

- S6-01 화면별 화면 크기(mobile 390×844 · desktop 1440×900) · 테스트 151/151. 판정 모두 채택:
  - capture는 routes.json의 viewport를 읽는다 (screens.json은 코드 해시 대상이 아니라서, 거기서 읽으면 크기를 바꿔도 옛 캡처가 통과) · check-coverage가 routes↔screens viewport 일치 검사
  - PRD 틀 §2에 "사용 환경" 줄 추가 (화면 크기 근거)
- Yielda 시범 PRD 배치 완료: `하네스구축 실험\yielda\PRD.md` · 차트는 Custom SVG 컴포넌트로 (하네스 변경 없음)

- Yielda 시범 P3에서 시안 품질 낮음 발견 → 원인: UX 3층 중 시각 층(ux-ui-detail-applier)이 이식되지 않았고 P3 시안에 시각 검수가 없었음
  - `guides/ui-detail.md` 신설(core): 원 스킬의 A~E 룰을 DS 중립으로 옮기고, 시범 발견 결함을 F~M 룰(⚠️)로 추가. 원본은 examples/playlink/ 보관
  - P3 산출물에 visual-spec.json 추가 · ux-auditor에 preview(시안 검수) 모드 추가 → 시안은 검수 통과 후 사람에게

- S6-02 시안 검수 루프 연결 · 테스트 180/180 · Yielda 복사본에서 실제 vite+Playwright 시안 캡처 4/4 확인. 판정:
  - 시안 캡처는 `capture --preview` (별도 스크립트 아님 — `capture` 접두어 탐색 충돌 방지). rules-builder 가 돌리고, ux-auditor 는 캡처하지 않는다
  - 시안 진입: 안마다 `src/preview/{x}/index.html` + `?screen={id}` · 대표 화면은 여럿 가능(direction.md 제목에 `·` 로 나열) · 화면마다 그 viewport 로 캡처 — Yielda 가 이미 쓰던 방식을 규약으로
  - **시안 해시**(src/preview/ + config.json)를 preview-review.md 에 적고 check-rules 가 현재 해시와 대조 → 검수 뒤 시안을 고치면 재검수 강제 (P5 코드 해시와 같은 원칙). 선택 반영 때 rules-builder 는 src/preview 를 고치지 않는다
  - G3 승인 해시에 visual-spec.json 포함 · prototype-builder 가 visual-spec 을 P4 입력으로 읽음 · check-review 가 `ui-detail:룰ID` 태그 허용 (guides §6 과 어긋나 있던 것)
  - 순서: `/rules` → `/audit preview` (FAIL 이면 `/rules` 반복) → 👤 2안 선택 → `/rules` → `/write-copy` → `/approve G3`
  - 남은 위험: capture 는 baseUrl 에 이미 떠 있는 서버를 그대로 쓴다 — 다른 프로젝트 서버가 5173 을 쓰고 있으면 엉뚱한 화면을 찍는다 → **실제로 발생해 S6-03 에서 막음**

- S6-03 프로젝트별 고정 포트 + 캡처 전 프로젝트 확인 · 테스트 194/194. 발생: PlayLink(vite 기본 5173, 포트 설정 없음) 서버가 떠 있어 yielda 주소에 PlayLink 화면이 떴다. 판정:
  - **포트 번호**: 프로젝트 표시(projectId)의 해시로 5200–5899 안에서 시작점을 정하고, /init 때 이미 쓰이는 포트는 건너뛴다. 5173(vite 기본)은 쓰지 않는다. 정한 값은 `design/config.json` 의 `devPort` 에 고정 — 다시 계산하지 않는다
  - **겹치면 옮기지 않는다**: vite.config 에 `server: { port: devPort, strictPort: true }`. 조용히 다른 포트로 뜨면 캡처 주소와 어긋난다
  - **프로젝트 표시**: `projectId` = 폴더 이름 + 절대 경로 해시 6자 (같은 이름의 다른 폴더도 구분) → config 와 루트 `index.html` 의 `<meta name="harness-project">` 에 같은 값. 시안(`src/preview/*/index.html`)이 아니라 루트 `/` 로 확인한다
  - **capture (P4 · preview 둘 다)**: config · index.html 표시가 없으면 FAIL(→ --migrate-port) · baseUrl 포트 ≠ devPort 면 FAIL · 떠 있는 서버의 / 표시가 다르거나 없으면 FAIL("다른 프로젝트 서버가 이 포트를 쓰고 있음") · 없으면 직접 띄우고(같은 확인) 끝나면 끈다
  - **이전 명령 `scaffold --migrate-port`**: /init 과 같은 코드(lib/dev-port.mjs)로 config.json · index.html · vite.config.* 세 파일만 고친다. 두 번 돌려도 같은 결과 · 이미 있는 devPort/projectId 는 유지
  - 서버 확인은 fetch 대신 node:http(agent: false) — fetch 의 keep-alive 소켓이 남은 채 process.exit 하면 Windows 에서 Node 가 죽었다(UV_HANDLE_CLOSING · 실제 확인 중 발견)
  - 실제 확인: yielda 복사본 A 와 다른 표시의 복사본 B 를 같은 포트로 두고 B 의 vite 를 띄움 → A 의 `capture --preview` · `capture` 둘 다 FAIL(exit 1). B 를 끄자 A 가 직접 vite 를 띄워 4/4 PASS · 끝난 뒤 포트 닫힘
  - 남은 일(범위 밖): `agents/prototype-builder.md` 의 routes.json 예시 baseUrl 이 아직 `http://localhost:5173` — `http://localhost:{devPort}` 로 바꿔야 한다. 그대로 두면 캡처가 포트 불일치 FAIL 로 알려 준다

- S6-03 검토: 통과 (194/194 · 실제 충돌 FAIL 확인). prototype-builder routes.json 예시의 5173 고정값은 코디네이터가 `{devPort}`로 교체 — 두면 P4에서 포트 불일치 FAIL 재작업이 나므로

- V1-08 겹침 화면(시트 · 다이얼로그 · 토스트 · 팝오버) 캡처·검수 — Yielda 시범에서 버튼을 눌러야 뜨는 화면이 한 번도 검수되지 않음
  - 계약: 필수 상태의 선택 항목 `overlays: [{ id, kind, open: { steps: [{ click } | { fill, value }], waitFor } }]` · 조작 대상은 계약이 정하는 `data-testid` 값 → P2 에서 코드 없이도 적을 수 있고 P4 가 그대로 단다. 키 `screen.state.overlay` · 파일 `{screen}--{state}--{overlay}.png`
  - capture 는 S6-01 과 같은 이유로 routes.json 의 overlays 를 읽는다 (screens.json 은 코드 해시 대상 아님) · check-coverage 가 routes↔screens overlays 일치(캡처 지시)를 본다. 실제로 찍혔는지는 capture(한 장이라도 실패하면 index.json 안 씀) · check-review(캡처 · reviewed 대조)가 본다 — check-coverage 는 capture 전에 도는 게이트라서
  - overlays 가 없는 옛 계약 · routes.json 은 출력 · 항목 수까지 전과 같다

- V1-09 실제 브라우저 연기 시험 — scaffold 로 깐 빈 프로젝트(화면 1 · 상태 2 · 시트 1)에서 G4(lint-tokens · lint-code-copy · check-coverage · capture) 모두 PASS · 캡처 3장(시트가 실제로 뜬 겹침 1장 포함) · gate-results 5개 확인
  - 결함: measure 가 화면×상태 주소만 열어 **겹침 화면 안 요소는 잴 수 없었다** (선택자 0개 FAIL) → ux-auditor · prototype-builder 가 시트 안 수치를 증거로 남길 길이 없음
  - 수정: `--route {screen}.{state}.{overlay}` — routes.json 그 줄의 overlays 여는 방법으로 연 뒤 잰다. 여는 함수 openOverlay 는 lib/browser.mjs 한 곳 (capture 와 갈라지면 찍힌 것과 잰 것이 달라진다). 결과 파일 `{tag--}{screen}--{state}--{overlay}{--phase}` · 기록에 `overlay`. 세 번째 조각이 없으면 전과 같다

- V1-04 `measure` — fix-list 행마다 수정 전·후 측정 파일을 "고쳤다"의 증거로 (retro 1번). 실제 측정은 yielda 복사본에서 확인
- **V1-10 v1 문서 정리 · 버전 1.0.0** — PIPELINE · ROLES · GATES · RUNBOOK · template/CLAUDE.md 를 v1 실제 동작에 맞춤 · 변경 내역은 `CHANGELOG.md` 에 한 곳으로 모음
  - 판정: 저장 시 lint 훅은 없다 (`hooks/` 가 비어 있다) — 문서의 "훅" 표현을 지우고 G4 는 prototype-builder 가 돌리는 스크립트로 적음
  - 판정: `/status` 는 진입점 B · C 에서도 P0 멈춤으로 보인다 (S5-05b 에서 v1 개선으로 미룬 것 — v1.0.0 에서도 그대로) → PIPELINE 진입점 절에 알려진 한계로 적음

## 다음

- 시범 테스트: RUNBOOK.md 순서대로 실행 → 기록표 작성 → 이 채팅방에서 회고·하네스 수정 (Yielda 시범 1회 완료 → v1.0.0 반영)
- 다음 시범에서 v1 변경(겹침 화면 · measure 증거 · 검수 완료 확인 · 재승인 변경 종류)이 실제로 재작업을 줄이는지 retro 로 확인
