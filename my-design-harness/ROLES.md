# 에이전트 설계 — Step 3 (status: confirmed)

> 단계마다 누가 일하고, 누가 어느 폴더만 편집하는지 정한다. 게이트 판정 세부는 Step 4.
> 원칙: **만드는 에이전트와 검수하는 에이전트를 나눈다** · **각자 자기 폴더만 편집한다** · **검수자는 읽기 전용**(판정 파일만 쓴다).

---

## 코디네이터 (메인 세션)

- 프로젝트 `CLAUDE.md`(헌법)를 읽고 요청을 에이전트에 배정한다
- 게이트 스크립트를 파이프 없이 돌리고, 결과 파일(`design/gate-results/{스크립트}.json`)의 `verdict`(PASS · FAIL · WAIT)로 판정을 전달한다. 사람 승인이 필요한 곳에서 멈춘다
- 에이전트 배정 직전 · 끝난 직후 `date -Iseconds` 로 시각을 재서 `retro.md` `에이전트 실행 기록` 에 적는다 (에이전트는 시간을 적지 않는다)
- `/audit` 뒤에는 `check-audit-output` 으로 판정 파일이 이번 실행에서 쓰였는지 확인한다 — FAIL 이면 에이전트 보고 속 판정을 옮기지 않고 "검수 미완료" 로 알린다
- 직접 산출물을 쓰지 않는다 — 배정과 판정 전달만 한다. 예외는 `design/approvals.json`(사용자 승인 기록)과 아래 "md 쓰기 우회 저장" 뿐
- 하네스 스킬 · 에이전트 타입이 세션에 없으면 일반 에이전트로 대신 돌리지 않는다 — 멈추고 `claude --plugin-dir` 로 다시 켜라고 안내한다 (프로젝트 CLAUDE.md 원칙 10)

### md 쓰기 우회 저장 — 서브에이전트가 md 파일을 쓰지 못할 때

에이전트가 자기 편집 위치의 md 파일을 쓰지 못하고(쓰기 거부 · 권한 오류) 원문을 보고로 돌려준 경우에만 쓴다.

1. **원문 그대로 저장** — 코디네이터가 에이전트가 돌려준 원문을 그 에이전트의 편집 위치 안, 원래 쓰려던 경로에 저장한다. 요약 · 다듬기 · 보태기 · 빼기 하지 않는다. 원문이 없거나 잘려 있으면 저장하지 않고 에이전트를 다시 배정한다.
2. **맨 위에 우회 표시 한 줄** — `<!-- 우회 저장: {에이전트} 쓰기 실패 → 코디네이터가 원문 그대로 저장 · {date -Iseconds 값} -->`. 파일이 머리(frontmatter, `---` 로 시작)를 가지면 머리 바로 아래 첫 줄에 둔다 (머리가 맨 위에 있어야 스크립트가 읽는다).
3. **저장 뒤 원문과 대조** — 원문을 스크래치 파일로 따로 두고, 저장한 파일에서 표시 줄만 뺀 내용과 `diff` 로 비교한다. 다르면 다시 저장하고, 같아질 때까지 완료로 보지 않는다.
4. **보고에 우회 사실 표기** — 보고와 retro.md `에이전트 실행 기록` 결과 칸에 `우회 저장: {경로} ({에이전트} 쓰기 실패 · 원문 대조 일치)` 를 적는다.

---

## 에이전트 7개

| 에이전트 | 단계 | 하는 일 (이것만 한다) | 편집 가능 위치 |
|---|---|---|---|
| **reference-collector** | P1 | 앱 후보를 먼저 보여 주고 멈춤 → `앱 확정:` 목록을 받으면 그 앱만 uibowl 수집 또는 직접 캡처 이미지를 규칙 파일명으로 정리 | `design/01-research/raw/` |
| **research-analyst** | P1 | 경쟁사 기능·흐름 비교 + 화면 패턴 추출 (이미지를 직접 보고, 근거 앱 명시) | `design/01-research/*.md` |
| **structure-builder** | P2 | 화면 계약·시나리오 작성 | `design/02-structure/` (ux-precheck 제외) |
| **rules-builder** | P3 | 대표 2안 렌더·캡처 · SEED 매핑 · 규칙 SSOT · 시각 디테일(visual-spec) · Custom 등록부 | `design/03-rules/` (content 제외) · `src/preview/` |
| **ux-writer** | P3 | 화면·상태별 문구 작성 (core 라이팅 가이드 + 프로젝트 규칙) | `design/03-rules/content.json` · `ux-writing.project.md` |
| **prototype-builder** | P4 | 앱 코드 · msw 시나리오 · 상태별 · 겹침 화면 캡처 실행 · fix 라운드마다 `measure` 수정 전·후 증거 | `src/` (preview 제외) · `design/04-build/` · 루트 설정 파일(package.json · vite/ts 설정 · index.html · public/) |
| **ux-auditor** 🔒 | P2 · P3 · P5 | P2: 구조 사전 점검 / P3: 대표 2안 시안 검수(ui-detail) / P5: 시각·사용성·라이팅 최종 판정. 지적마다 근거 태그 · 수치는 `measure` 측정값만 · **판정 파일을 쓰는 것으로 끝낸다** | `design/02-structure/ux-precheck.md` · `design/05-review/` |

P0 PRD 점검은 에이전트 없이 스킬 + 스크립트로 코디네이터가 처리한다 (판단보다 확인이라서).

---

## 스킬 (진입점)

| 종류 | 스킬 | 연결 |
|---|---|---|
| 단계 명령 | `/prd-check` · `/collect` · `/analyze` · `/structure` · `/rules` · `/write-copy` · `/build` · `/audit` | 각 단계 에이전트 |
| 상태 확인 | `/status` | 게이트 스크립트 전체 실행 → 어디까지 왔는지 |
| 사용자만 | `/init` · `/approve G2 · G3 · G5` | 코디네이터가 직접 실행 (모델 자동 호출 차단 — AI 가 스스로 승인하는 경로가 없다) |
| (지식 스킬 없음) | — | v0는 에이전트가 플러그인 `guides/`를 직접 읽는다. 필요해지면 v1에서 스킬로 감싼다 |

자연어로도 같은 에이전트가 불린다 (예: "경쟁사 분석해줘" = `/analyze`).
플러그인 에이전트 타입(`my-design-harness:*`)이 세션에 없으면 어느 스킬도 일반 에이전트로 대신 돌리지 않고 멈춘다. 에이전트는 완료 보고 첫 줄에 `실행 방식: 플러그인 에이전트` 를 적는다.

---

## 역할 경계에서 주의할 곳

- **대표 2안 코드:** rules-builder는 `src/preview/`에서만 렌더한다. 선택안이 확정되면 실제 화면은 prototype-builder가 `src/`에 새로 만든다 (시안 코드를 그대로 옮기지 않는다 — 시안은 버리는 코드).
- **문구:** 코드 안에 문구를 쓰지 않는다. prototype-builder는 `content.json`의 키만 참조한다. 문구가 바뀌어야 하면 ux-writer에게 돌려보낸다. `lint-code-copy` 가 코드 속 한글 · 통화 · 백분율 · 값 없음 표시를 막는다 — 예외(`design/rules/copy-exceptions.md`)는 사용자만 등록한다.
- **Custom 컴포넌트:** 등록은 rules-builder, 구현은 prototype-builder. 등록부에 없는 부품을 prototype-builder가 만들면 lint가 막는다.
- **ux-auditor는 자기 작업을 검수하지 않는다:** 만드는 역할이 하나도 없다.
- **캡처:** 스크린샷은 스크립트로 찍는다 (P3 시안은 rules-builder가 `capture --preview`, P4 화면은 prototype-builder가 `capture` — 겹침 화면은 routes.json 의 여는 방법대로 조작해 찍는다). ux-auditor는 캡처하지 않고, 캡처가 최신 코드(시안) 기준인지 해시로 확인하고 판정한다. 수치를 재는 `measure`(증거 파일 `design/04-build/evidence/`)는 ux-auditor 도 돌린다.
- **시안 검수:** 2안은 ux-auditor 시안 검수를 통과한 뒤 사람에게 간다. 방향(어느 안이 나은가)은 사용자가 고르고, ux-auditor는 두 안 각각의 디테일 결함만 본다. 시안 수정은 최대 3라운드 — 회차 3 FAIL 이면 rules-builder 는 고치지 않고 멈춘다 (사용자가 `계속` 을 고르면 한 라운드만 더).

---

## 확정 결정

- v0는 ux-auditor 하나로 간다. 시범 중 판정이 뭉개지거나 맥락이 과해지면 사용성/라이팅으로 나눈다
- 모델: 기본 sonnet · research-analyst와 ux-auditor만 상위 모델
