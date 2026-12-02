# 게이트 판정 설계 — Step 4 (status: confirmed)

> 게이트마다 **스크립트가 가르는 것 / 에이전트가 판단하는 것 / 사람에게 넘기는 것**을 나눈다.
> 원칙: 스크립트로 가를 수 있는 건 스크립트로 가른다 (AI의 "다 했어요"를 믿지 않는다) · 판정은 결과 파일(아래 "판정과 결과 파일") · 에이전트는 완료 보고 전에 자기 게이트 스크립트를 직접 돌린다.

## 판정과 결과 파일

| 판정 | exit | 뜻 | 표시 |
|---|---|---|---|
| PASS | 0 | 판정 항목이 모두 통과 | ✓ |
| FAIL | 1 | 산출물이 **있는데 내용이 틀림** (형식 오류 · 규칙 위반 · 승인 뒤 산출물 변경 · 스크립트 오류). 대기가 섞여 있어도 FAIL | ✗ |
| WAIT | 2 | 실패는 없고, **선행 산출물이 아직 없음** = 만들 차례가 아님. 앞 단계 · 다른 역할이 만들 파일, 또는 사람 승인(승인 기록 · `status: confirmed`)이 아직 없다. **통과가 아니다** — 다음 단계로 가지 않는다. "첫 통과" 집계에서 FAIL 로 세지 않는다 | ⏳ |

- 대기(⏳)는 판정 항목 수(N/M 의 M)에 들어간다. 따로 **보류**(⏸ — 이 모드에서 판정하지 않는 항목, 예: `check-rules --draft` 의 사용자 선택 · 시안 검수)와 **확인 불가**(? — 대조할 정보가 없음)는 M 에 넣지 않는다.
- 파일이 있는데 읽을 수 없으면(JSON 깨짐 등) WAIT 가 아니라 FAIL 이다. 도구 · 설치 문제(SEED 패키지 · ESLint · tsc · 템플릿 규칙 파일 없음)도 FAIL 이다.
- **결과 파일:** 게이트 스크립트는 실행할 때마다 프로젝트의 `design/gate-results/` 에 남긴다.
  - `{스크립트}.json` — 마지막 실행 결과 (덮어씀). `check-rules --draft` 는 `check-rules--draft.json`. `check-phase` 도 `check-phase.json` 을 남긴다
  - `log.jsonl` — 실행마다 한 줄씩 쌓임 (회고의 "첫 통과" 집계용)
  - 필드: `script` · `gate` · `verdict` · `exitCode` · `passed`/`total`(통과 수/전체) · `failed`(항목 · 이유) · `waiting`(항목 · 대기 이유) · `held`(보류) · `unverified`(확인 불가 수) · `at`(시각)
- **게이트는 파이프 없이 돌린다** (`| tail` · `| head` 금지 — exit code 가 파이프 끝 명령의 것이 된다). 판정은 결과 파일의 `verdict` 로 한다.
- WAIT 로 보는 경우 (선행 산출물 없음):

| 스크립트 | 조건 |
|---|---|
| check-prd | `PRD.md` 없음 |
| check-research | `raw/` 없음 · `competitors.md` 없음 · `analysis.md` 없음 |
| check-contract | `screens.json` 없음 · `flows.md` 없음 · `analysis.md` 없음 · `ux-precheck.md` 없음 |
| lint-copy | G2 승인 기록 없음 · `content.json` 없음 · `screens.json` 없음 |
| check-rules | G2 승인 기록 없음 · `direction.md` · `custom-registry.json` · `seed-map.json` · `visual-spec.json` · `screens.json` 없음 · (`--draft` 아닐 때) `preview-review.md` 없음 |
| check-coverage | G3 승인 기록 없음 · `design-rules.md` 없음 또는 `status: confirmed` 전 · `routes.json` 없음 · `screens.json` 없음 · `src/mocks/scenarios.ts` 없음 |
| lint-tokens · lint-code-copy | `src/` 없음 |
| check-review | G3 승인 기록 없음 · `captures/index.json` 없음 · `review.json` 없음 · `screens.json` 없음 |
| check-phase | 👤 승인 기록 없음 · G3 `status: confirmed` 전 · 캡처 목록 없음 · 게이트 스크립트가 WAIT |

- `check-audit-output`(검수 완료 확인)은 WAIT 가 없다 — 에이전트가 방금 끝났으니 판정 파일이 없으면 FAIL 이다. `measure` 는 판정 게이트가 아니라서 결과 파일을 남기지 않는다.

---

## G0 · PRD 점검 → P1

| 판정자 | 검사 |
|---|---|
| 스크립트 `check-prd` | 필수 섹션 존재: 목표 · 대상 사용자 · 핵심 과업 · 범위 · 제외 항목 · 성공 기준 |
| 스크립트 | `prd-check.md` 는 항상 있어야 함 (빈 항목이 없으면 "빈 항목 없음") · 비어 있던 항목이 있으면 그 파일에 가정 로그가 있어야 통과 |

## G1 · 경쟁사·레퍼런스 → P2

| 판정자 | 검사 |
|---|---|
| 👤 사용자 (수집 전) | `/collect` 가 보여 준 앱 후보를 `/collect 앱 확정: …` 으로 확정 — 확정 목록 밖 앱은 수집하지 않는다 |
| 스크립트 `check-research` | raw 이미지 최소 3장 · 파일명 규칙(`번호-앱-화면`) |
| 스크립트 | `raw/README.md` 표 ↔ 실제 파일: 이미지마다 한 행 · 행의 파일이 실제로 있음 · 앱 · 화면 칸 = 파일명 토큰 |
| 스크립트 | `competitors.md` 비교표에 경쟁 앱 3개 이상 |
| 스크립트 | `analysis.md` 패턴마다 근거 앱 칸이 채워져 있고, **그 앱이 raw 파일명에 실제로 있음** (없는 앱을 근거로 대는 것 차단) |
| 에이전트 | 이미지마다 관찰 기록이 있는지 (보지 않고 쓴 분석 차단) |

## G2 · 화면 구조 → P3 · 👤 구조 승인

| 판정자 | 검사 |
|---|---|
| 스크립트 `check-contract` | `screens.json` 형식 · 화면 수가 PRD 범위와 일치 |
| 스크립트 | 화면마다 목적 · 기본 상태 존재. **상태마다** 주 행동 정책(single/collection/none) — single은 행동 id 정확히 하나 · none은 사유 필수 · 제외한 상태는 사유 필수 |
| 스크립트 | 레퍼런스 매칭이 `analysis.md`의 실제 패턴을 가리킴 · 피라미드 목표 3단계 이상 |
| 스크립트 | `flows.md`가 존재하는 화면 id만 참조 |
| 스크립트 | (선택) 필수 상태의 겹침 화면 `overlays` — id · kind(sheet/dialog/toast/popover) · 여는 방법(누를·입력할 요소 → 기다릴 요소, data-testid) 형식 |
| ux-auditor | `ux-precheck.md` — 사용성 원칙 사전 점검, 지적마다 근거 태그 |
| 스크립트 | precheck 지적에 태그 누락 0 · 미해결 Critical 0 |
| 👤 사용자 | 화면 목록 · 상태 범위 · 시나리오 승인 → 코디네이터가 `design/approvals.json`에 G2 기록 |

## G3 · 방향·규칙 → P4 · 👤 방향 승인

| 판정자 | 검사 |
|---|---|
| 스크립트 `check-rules` | `direction.md`에 2안 · 선택 이유 · 각 안의 코드 경로 |
| 스크립트 | `seed-map.json`: 모든 화면 요소가 **실제 SEED 컴포넌트** 또는 **등록된 Custom**으로 매핑 · 참조 토큰이 SEED 토큰 목록에 존재 |
| 스크립트 | `seed-map.json` props 대조: SEED 요소의 props 를 설치된 `@seed-design/react` 타입 정의(Props · recipe variant 값)와 대조 — 없는 prop · 허용 값 밖의 값 · 받지 않는 SEED 스타일 prop 은 FAIL. 대조할 정보가 없는 것(Custom · 타입에 없는 비-SEED prop · 값 목록 없는 prop)은 **확인 불가**(FAIL 아님). **메모용 키**(`note` · `notes` · `memo` · `comment` · `comments` · `todo` · `_` 로 시작하는 키)는 설명용이라 대조하지 않는다 (타입에 같은 이름의 prop 이 있으면 대조) |
| 스크립트 | `custom-registry.json`: 항목마다 SEED로 대체 불가한 이유 · 명세 · 사용 토큰(SEED만) |
| 스크립트 | `visual-spec.json`: 계약의 모든 화면 · 결정마다 출처(`prd` · `ds-spec` · `custom-spec` · `ui-detail:룰ID` · `llm-inferred`) · SEED 부품 내부(hierarchy · spacing) 덮어쓰기 없음 |
| 스크립트 | `preview-review.md`(ux-auditor 시안 검수): 검수한 시안 해시 = 현재 `src/preview/` 해시 · 미해결 Critical/Major 0 — 선택 전(`--draft`)에는 보류(⏸) · 선택 뒤 파일이 아직 없으면 대기(⏳) |
| 스크립트 `lint-copy` | `content.json`: 계약의 모든 화면×상태에 문구 존재 · 자동 판별 가능한 라이팅 규칙(맞춤법 표 · 크롬 문구 마침표 · 프로젝트 사전의 금지 표기) 위반 0 |
| 👤 사용자 | 대표 2안 중 선택 · 규칙 승인 → **사용자만** `status: confirmed` 마킹 · 코디네이터가 `approvals.json`에 G3 기록 |

## G4 · 프로토타입 → P5

| 판정자 | 검사 |
|---|---|
| 프로젝트 명령 | 타입 검사 · 빌드 성공 (prototype-builder 가 `tsc` · `npm run build` · `/status` 는 `tsc -b` 만) |
| 스크립트 `lint-tokens` (ESLint + 토큰 검사 · 저장 시 훅은 없다) | 토큰 밖 색·크기 직접값 0 · 미등록 컴포넌트 0 · JSX 안 문구 직접 입력 0 (content 키만) |
| 스크립트 `lint-code-copy` | 코드(src/, preview · mocks 제외)의 JSX 텍스트 · 문자열에 직접 쓴 화면 문구(한글 · 통화 · 백분율 · 값 없음 표시) 0 — 예외는 `design/rules/copy-exceptions.md` |
| 스크립트 `check-coverage` | 계약의 모든 화면×상태에 경로 + msw 시나리오 존재 · 계약의 모든 겹침 화면이 routes.json 에 같은 여는 방법으로 (캡처 지시) |
| 스크립트 `capture` | Playwright로 모든 화면×상태 + 겹침 화면(여는 방법대로 조작) 캡처 · 캡처 목록에 **코드 해시** 기록 |
| 증거 `measure` (판정 게이트 아님) | fix 라운드의 "고쳤다" 증거 — 행마다 `--phase before` · `--phase after` 측정 파일(`design/04-build/evidence/`)과 `compare` 의 바뀐 값. 겹침 화면 안 요소는 `--route {screen}.{state}.{overlay}`. 눈으로 본 확인은 증거가 아니다 |

## G5 · UX 검수 → 완료 · 👤 최종 승인

| 판정자 | 검사 |
|---|---|
| 스크립트 `check-review` | 캡처 해시 = 현재 코드 해시 (옛 캡처로 한 검수 차단) · 모든 화면×필수 상태 · 겹침 화면이 캡처되고 검수됨 |
| ux-auditor | 차원별 1~5점 + 화면 위치·관찰 근거: 위계 · 가독성 · 밀도 · 일관성 · 사용성(피라미드 3단계 충족) · 라이팅. 수치(크기 · 간격 · 색 · 대비)는 `measure` 측정값만 — 잴 수 없으면 상대 표현 |
| 스크립트 `check-audit-output` (`/audit` 완료 확인 · precheck · preview 도) | 그 모드의 판정 파일이 있고 · 수정 시각 ≥ 배정 시각 · 판정 줄을 읽을 수 있음. FAIL 이면 검수 미완료 — 에이전트 보고 속 판정을 결과로 쓰지 않는다 |
| 스크립트 | 모든 차원 4점 이상 · 지적마다 근거 태그 · `llm-inferred` 단독 지적은 Critical/Major 불가 · 미해결 Critical/Major 0 |
| 👤 사용자 | 실제 화면을 보고 최종 승인 → 코디네이터가 `approvals.json`에 G5 기록 |

---

## 사람 승인 기록

- 사용자가 `/approve <G2|G3|G5>`를 실행하면 코디네이터가 `design/approvals.json`에 `{ gate, approvedAt, note, artifactsHash, files, contentKeys? }`를 더한다 (`scripts/lib/approvals.mjs record`). `artifactsHash`는 그 단계 산출물의 해시다. `files`(파일별 해시) · `contentKeys`(G3 content.json 키별 값 해시)는 판정용이 아니라, 승인 뒤 변경 FAIL 때 바뀐 파일 · 변경 종류를 보여 주는 데 쓴다. 사용자의 명시적 승인 발화가 있을 때만 쓴다.
- 다음 단계 에이전트와 게이트 스크립트는 이 파일로 앞 승인 여부를 확인한다 (대화 기억에 의존하지 않는다).
- 승인 뒤 그 단계 산출물이 바뀌면 해당 기록은 무효 — 게이트 스크립트가 `artifactsHash`와 현재 해시를 대조해 막는다. 다시 승인받는다.

## 실패했을 때

| 상황 | 처리 |
|---|---|
| 스크립트 FAIL | 그 단계 담당 에이전트가 고치고 다시 돌린다 |
| 스크립트 WAIT | 고칠 것이 아니다 — 대기 항목이 가리키는 선행 산출물(담당 역할 · 사람 승인)을 먼저 만든다. FAIL 횟수에 넣지 않는다 |
| 같은 게이트 3회 FAIL | 멈추고 사용자에게 원인과 선택지 보고 |
| P3 시안 검수 FAIL | `/rules` 시안 수정 → 다시 캡처 → `/audit preview`. 최대 3라운드 — 회차 3 FAIL 이면 멈추고 사용자에게 보고 (P5 와 같은 방식) |
| P5 FAIL | fix-list(영향 큰 결함 우선) → P4 수정 → 새 캡처로 재검수. 최대 3라운드 |
| 승인 뒤 산출물 변경 (FAIL) | 판정에 바뀐 파일 · 변경 종류(content.json 은 키 추가만 / 기존 값 변경)가 함께 나온다. P4 · P5 수정 라운드의 설계 파일 수정은 모아서 재승인 한 번 (RUNBOOK) |
| 방향 자체가 틀림 (P5 진단) | P3로 되돌림 — 사용자 확인 후 |
| 하네스 스킬 · 에이전트 타입이 세션에 없음 | 일반 에이전트로 대신 돌리지 않는다. 멈추고 `claude --plugin-dir` 로 다시 켜라고 안내 (프로젝트 CLAUDE.md 원칙 10) |
| 서브에이전트가 md 파일을 쓰지 못함 | 아래 "md 쓰기 우회 저장" |

### md 쓰기 우회 저장

에이전트가 md 산출물을 쓰지 못하고 원문을 보고로 돌려준 경우에만, 코디네이터가 저장한다 (ROLES.md 코디네이터 절 참고).

1. **원문 그대로 저장** — 원래 경로에, 요약 · 수정 없이. 원문이 없거나 잘려 있으면 저장하지 않고 다시 배정한다.
2. **맨 위에 우회 표시 한 줄** — `<!-- 우회 저장: {에이전트} 쓰기 실패 → 코디네이터가 원문 그대로 저장 · {date -Iseconds 값} -->`. 머리(frontmatter)가 있는 파일은 머리 바로 아래 첫 줄.
3. **저장 뒤 원문과 대조** — 표시 줄을 뺀 저장본과 원문을 `diff` 로 비교해 같아야 한다. 다르면 완료로 보지 않는다.
4. **보고에 우회 사실 표기** — `우회 저장: {경로} ({에이전트} 쓰기 실패 · 원문 대조 일치)` 를 보고와 retro.md 실행 기록 결과 칸에 적는다.

우회 저장한 파일도 게이트는 같다 — 그 단계 스크립트를 돌려 결과 파일의 `verdict` 로 판정한다. 우회 저장은 통과 근거가 아니다.

## 스크립트 목록 (v1)

- 게이트: `check-prd`(G0) · `check-research`(G1) · `check-contract`(G2) · `check-rules`(G3 · `--draft`) · `lint-copy`(G3) · `lint-tokens` · `lint-code-copy` · `check-coverage` · `capture`(G4 · `--preview` 는 P3 시안) · `check-review`(G5) · 전체를 묶는 `check-phase`(= `/status`)
- 확인 · 도구: `check-audit-output`(`/audit` 완료 확인) · `measure`(수치 증거 · 결과 파일 없음) · `code-hash`(capture와 같은 방식으로 현재 코드 해시 계산) · `scaffold`(초기화 · `--migrate-port`)

---

## 확정 결정

- 통과 점수: 차원별 4점 이상
- 캡처 기준 화면: 기본 390×844, 프로젝트 설정으로 변경 가능
- 코드 lint: ESLint 기존 규칙 + 토큰 검사만 자체 스크립트
