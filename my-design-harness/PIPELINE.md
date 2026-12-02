# 파이프라인 설계 — Step 2 (status: confirmed)

> 단계 · 입력/출력 · 게이트 위치를 정한다. 에이전트 배정은 Step 3, 게이트 세부 판정은 Step 4에서 정한다.
> 사람 승인은 **구조 · 방향 · 최종** 세 곳뿐이다. 나머지 게이트는 스크립트 + 에이전트 판정으로 자동 통과한다.
> 게이트 판정은 **PASS · FAIL · WAIT** 세 가지이고, 스크립트가 `design/gate-results/{스크립트}.json` 에 남긴 `verdict` 로 한다. WAIT(선행 산출물 · 사람 승인이 아직 없음)는 통과가 아니다 (상세: GATES.md "판정과 결과 파일").

---

## 전체 흐름

```
[탐색 하네스]
P0 PRD 점검 ─G0─▶ P1 경쟁사·레퍼런스 분석 ─G1─▶ P2 화면 구조 ─G2👤─▶ P3 방향·규칙 ─G3👤─▶
                                                                              │
                                              (인계 묶음: screens · rules · content · registry)
                                                                              ▼
[구현 하네스]
P4 프로토타입 구현 ─G4─▶ P5 UX 검수 ─G5👤─▶ 완료 + 회고
        ▲                      │
        └──── fix-list (최대 3라운드) ◀┘
```

👤 = 사람 승인 게이트

---

## 탐색 하네스

### 초기화 · `/init`
- 스크립트 `scaffold`가 Vite + React + TS + SEED + msw 뼈대와 `design/` 틀을 깐다 (에이전트 아님 · 매번 같은 결과)
- 이유: P3 대표 2안 렌더와 SEED 목록 확인에 설치된 앱이 필요하다

### P0 · PRD 점검
- **입력:** `PRD.md`
- **출력:** `design/00-prd/prd-check.md` (빠진 항목 · 가정 로그)
- **하는 일:** 목표 · 대상 사용자 · 핵심 과업 · 범위 · 제외 항목이 있는지 확인. 빠진 건 기본 가정으로 채우고 로그에 남긴다
- **G0:** 스크립트 — 필수 항목 존재

### P1 · 경쟁사·레퍼런스 분석 (기본판)
- **입력:** PRD, 레퍼런스 이미지 (uibowl 수집 또는 직접 캡처 → `design/01-research/raw/`)
- **수집은 두 번에 나눈다:** `/collect` 는 앱 후보만 보여 주고 멈춘다 → 👤 `/collect 앱 확정: …` 으로 고친 목록을 넘기면 그 앱만 수집한다
- **출력:**
  - `competitors.md` — 경쟁 앱 기능·흐름 비교표, 차별 포인트
  - `analysis.md` — UX · 시각 · 컴포넌트 패턴 (패턴마다 근거 앱 + 우리 적용법)
- **G1:** 스크립트(이미지 존재 · 패턴마다 근거 앱 칸 채움) + 에이전트 자체 판정

### P2 · 화면 구조
- **입력:** PRD, `competitors.md`, `analysis.md`, `guides/ux-principles.md` · `guides/ux-laws.md`
- **출력:**
  - `screens.json` — 화면 · 목적 · 필수 상태 · 주 행동(single/collection/none) · 레퍼런스 매칭 · 피라미드 목표 단계 · (선택) 상태별 겹침 화면 `overlays`(버튼을 눌러야 뜨는 시트 · 다이얼로그 · 토스트 · 팝오버와 여는 방법)
  - `flows.md` — 핵심 시나리오
  - `ux-precheck.md` — 사용성 원칙 사전 점검 (근거 태그 필수)
- **G2 👤 구조 승인:** 스크립트(화면 계약 형식 · 모든 화면이 패턴과 매칭) + UX 원칙 사전 점검 + **사용자 승인**

### P3 · 방향·규칙
- **입력:** P2 산출물, SEED 토큰·컴포넌트 목록, 시각 디테일 가이드(`guides/ui-detail.md`), (선택) Figma 시안
- **출력:**
  - `direction.md` — 대표 화면 2안 비교(코드로 렌더) · 선택 이유
  - `05-review/preview/` · `preview-review.md` — 2안 캡처(`capture --preview`)와 ux-auditor 시안 검수. **시안은 검수를 통과한 뒤 사람에게 간다**
  - `design-rules.md` — 규칙 SSOT (`status: confirmed` 필수)
  - `seed-map.json` — 화면 요소 → SEED 컴포넌트·토큰 매핑
  - `visual-spec.json` — 화면별 시각 디테일 결정(위계·간격·정렬, 결정마다 출처)
  - `custom-registry.json` — SEED에 없는 부품 등록부
  - `content.json` — 화면·상태별 문구 (UX 라이팅 가이드 + 프로젝트 규칙 적용)
- **순서:** `/rules`(2안 렌더·캡처) → `/audit preview`(시안 검수 — 미해결 Critical/Major 가 있으면 `/rules` 로 고치고 다시 · **최대 3라운드**, 회차 3 FAIL 이면 멈추고 사용자에게 보고) → 👤 2안 선택 → `/rules`(선택 반영) → `/write-copy` → `/approve G3`
- **G3 👤 방향 승인:** 스크립트(모든 요소가 SEED 또는 등록된 Custom · SEED props 가 설치된 타입 정의에 있음 · visual-spec 출처 · 시안 검수 통과 · 문구 lint) + **사용자 승인 → confirmed 마킹**

---

## 인계 계약 (탐색 → 구현)

구현 하네스는 아래 묶음만 입력으로 받는다. 이 묶음만 있으면 탐색을 거치지 않고도 구현을 시작할 수 있다.

`screens.json` · `design-rules.md(confirmed)` · `seed-map.json` · `custom-registry.json` · `content.json`

---

## 구현 하네스

### P4 · 프로토타입 구현
- **입력:** 인계 묶음
- **출력:** 앱 코드 (`src/`), msw 시나리오, `design/04-build/build-log.md` · `routes.json`, 화면×상태 + 겹침 화면 스크린샷(`captures/`), fix 라운드의 수정 전·후 측정 증거(`evidence/` — `measure` 스크립트가 씀)
- **순서:** 뼈대(`/init` 이 이미 깔았다) → 화면 기본 상태 → 필수 상태(msw 시나리오로 빈 화면·오류·로딩) → 겹침 화면(계약의 `data-testid` 로 여는 방법) → 화면 이동
- **검사 시점:** 저장 시 훅은 없다. prototype-builder 가 완료 전에 G4 스크립트를 차례로 돌린다 (토큰 직접값 · 미등록 컴포넌트 · 코드 안 직접 문구 금지)
- **G4:** 스크립트 — 타입 검사 · 빌드 성공 · `lint-tokens` 0 · `lint-code-copy`(코드 직접 문구) 0 · 계약의 모든 화면×상태 · 겹침 화면에 경로/시나리오/여는 방법 존재 · 캡처 존재(코드 해시)
- **"고쳤다"의 증거:** fix 라운드에서 행마다 `measure --phase before/after` 측정 파일. 눈으로 본 확인은 참고일 뿐이다

### P5 · UX 검수 (읽기 전용)
- **입력:** 스크린샷, 앱 실행, 인계 묶음, core 가이드 2개 + 프로젝트 규칙
- **출력:** `design/05-review/review.json` (시각 · 사용성 · 라이팅 판정, 지적마다 근거 태그 · 수치는 `measure` 측정값만), `fix-list.md` (실패 시)
- **검수는 판정 파일로 끝난다:** 에이전트가 판정을 보고만 하고 파일을 쓰지 않으면 미완료다. `/audit` 가 끝난 뒤 `check-audit-output` 으로 판정 파일이 이번 실행에서 갱신됐는지 확인한다 (precheck · preview 도 같다)
- **실패 시:** fix-list → P4 수정 → 새 캡처로 재검수 (최대 3라운드, 넘으면 사용자에게 보고). 수정 중 승인된 설계 파일을 고쳐야 하면 라운드마다 모아서 재승인 한 번 (RUNBOOK "수정 라운드의 재승인")
- **G5 👤 최종 승인:** 스크립트(검수 증거가 최신 캡처 기준인지) + 기준 점수 충족 · 미해결 Critical/Major 없음 + **사용자 승인**

### 완료 · 회고 (시범 기간)
- `design/05-review/retro.md` — 단계별 걸린 시간 · 재작업 횟수 · 게이트 첫 통과 여부 · 하네스에서 고칠 점
- 걸린 시간은 코디네이터가 배정 직전 · 끝난 직후 `date -Iseconds` 로 잰 값만 쓴다 (에이전트 보고 속 시간은 쓰지 않는다). 게이트 첫 통과는 `design/gate-results/log.jsonl` 로 센다

---

## 진입점

| 진입 | 시작 단계 | 쓰는 경우 |
|---|---|---|
| A · 기본 | P0 | PRD부터 새로 시작 |
| B · 시안 먼저 | P3 (Figma 시안을 방향 입력으로) | 시안이 이미 있을 때 |
| C · 구현만 | P4 | 인계 묶음이 이미 있을 때 |

- 알려진 한계: `/status`(check-phase)는 G0 부터 차례로 돌리므로 B · C 로 시작해도 P0 에서 멈춘 것으로 보인다. 그 단계 스킬의 사전 조건으로 진행한다

---

## 근거 태그 (UX 판단 공통)

모든 UX 지적·결정에 출처를 단다: `pyramid-N` · `usability:항목명` · `law:법칙명` · `writing:원칙N` · `ui-detail:룰ID` · `ref:앱명` · `prd` · `llm-inferred`
`law:` 뒤 이름은 `guides/ux-laws.md` §2 의 태그만 쓴다 (예: `law:힉스` · `law:피크엔드`) — 목록에 없는 이름은 `check-review` 가 FAIL.
`llm-inferred`만 달린 지적은 Critical/Major가 될 수 없다.

---

## 확정 결정

- P0 PRD 점검을 별도 단계로 둔다
- 대표 2안 비교는 코드로 렌더한다 (HTML 프리뷰를 따로 만들지 않는다)
- 문구는 `content.json`으로 분리한다
- 폴더 번호 체계는 `design/00~05`
