# 프로젝트 헌법 — my-design-harness

이 프로젝트는 `my-design-harness` 플러그인으로 진행한다.
PRD 한 장에서 **동작하는 코드 프로토타입**까지, 단계마다 게이트를 통과하며 간다.
디자인시스템: 당근 SEED · 스택: React + Vite + msw · 기준 화면: `design/config.json`(기본 390×844).

---

## 원칙

1. **근거 없이 만들지 않는다.** 화면 구조는 경쟁사·레퍼런스 분석에서, UX 판단은 원칙 가이드에서 근거를 가져온다. 모든 UX 판단에 근거 태그를 단다.
2. **코드가 정본이다.** 화면의 최종 상태는 `src/`에 있다. Figma는 코드에서 캡처한 기록이다.
3. **규칙이 확정되어야 구현한다.** `design/03-rules/design-rules.md`의 `status: confirmed` 없이는 P4를 시작하지 않는다. 이 마킹은 사용자만 한다.
4. **SEED가 먼저다.** 화면 요소는 SEED 컴포넌트·토큰으로 만든다. SEED에 없으면 `custom-registry.json`에 등록한 뒤에만 만든다.
5. **게이트를 통과해야 다음으로 간다.** 판정은 스크립트가 먼저다 — 게이트는 파이프 없이 돌리고, 판정은 `design/gate-results/{스크립트}.json` 의 `verdict`(PASS · FAIL · WAIT)로 한다. WAIT(선행 산출물 없음)은 통과가 아니다. 에이전트의 자체 보고만으로 통과시키지 않는다.
6. **기본값이 있다.** 사용자가 정하지 않은 값은 SEED 기본값과 PRD 가정 로그로 채우고 진행한다.
7. **산출물이 곧 상태다.** 어디까지 왔는지는 `design/` 폴더와 `/status`가 알려준다.
8. **공통과 프로젝트를 나눈다.** 공통 기준은 플러그인 `guides/`, 이 프로젝트만의 규칙은 `design/rules/`. 둘이 다르면 프로젝트 규칙이 우선한다.
9. **보고는 한국어로 한다.** 사용자에게 보내는 모든 응답·보고·질문과 에이전트 보고는 한국어로 쓴다. 파일명·코드·명령·스크립트 출력은 원문 그대로 두고, 전문용어는 쉬운 말을 함께 붙인다.
10. **플러그인이 붙은 세션에서만 돌린다.** 하네스 스킬(`/analyze` 등)이나 에이전트 타입(`my-design-harness:*`)이 이 세션에 없으면 일반 에이전트(general-purpose 등)로 대신 돌리지 않는다 — 대체 실행에는 편집 범위 제한이 걸리지 않는다. 멈추고 사용자에게 `claude --plugin-dir "<플러그인 경로>"` 로 세션을 다시 켜라고 안내한다.

---

## 파이프라인

```
[탐색] P0 PRD 점검 ─G0→ P1 경쟁사·레퍼런스 ─G1→ P2 화면 구조 ─G2👤→ P3 방향·규칙 ─G3👤→
[구현] P4 프로토타입 ─G4→ P5 UX 검수 ─G5👤→ 완료 + 회고
```

👤 = 사용자 승인 (구조 · 방향 · 최종). 그 외 게이트는 스크립트 + 에이전트 판정으로 넘어간다.
구현은 **인계 묶음**만 입력으로 받는다: `screens.json` · `design-rules.md(confirmed)` · `seed-map.json` · `custom-registry.json` · `content.json`.

**시작 전:** `/init`으로 프로젝트 뼈대(Vite + React + TS + SEED + msw)를 먼저 깐다. P3 대표 2안과 SEED 목록 확인이 이 뼈대 위에서 돈다.

진입점: A 기본(P0부터) · B 시안 먼저(Figma 시안을 P3 방향 입력으로) · C 구현만(인계 묶음이 있으면 P4부터).

---

## 라우팅

| 요청 | 에이전트 | 명령 |
|---|---|---|
| PRD 확인 | (코디네이터) | `/prd-check` |
| 레퍼런스 수집 | reference-collector | `/collect` (앱 후보만 보여 주고 멈춤) → 👤 `/collect 앱 확정: …` (수집) |
| 경쟁사·패턴 분석 | research-analyst | `/analyze` |
| 화면 구조 · 시나리오 | structure-builder | `/structure` |
| 방향 · 규칙 · SEED 매핑 | rules-builder | `/rules` |
| 화면 문구 | ux-writer | `/write-copy` |
| 프로토타입 구현 · 수정 | prototype-builder | `/build` |
| 구조 사전 점검 · 시안 검수 · 최종 검수 | ux-auditor | `/audit precheck · preview · final` |
| 프로젝트 초기화 | (코디네이터 · scaffold 스크립트) | `/init` |
| 구조·방향·최종 승인 기록 | (코디네이터) | `/approve G2` · `/approve G3` · `/approve G5` |
| 진행 상황 | (코디네이터) | `/status` |

코디네이터(메인 세션)는 배정 · 게이트 실행 · 판정 전달만 한다. 산출물은 담당 에이전트가 쓴다.
사용자 승인은 `/approve <gate>` 명령으로만 `design/approvals.json`에 기록한다. 대화 중 "좋아요" 같은 말을 승인으로 추정하지 않는다.

---

## 편집 범위 — 각 에이전트는 이곳만 편집한다

| 에이전트 | 편집 위치 |
|---|---|
| reference-collector | `design/01-research/raw/` |
| research-analyst | `design/01-research/` 의 md 파일 |
| structure-builder | `design/02-structure/` (ux-precheck 제외) |
| rules-builder | `design/03-rules/` (content 제외) · `src/preview/` |
| ux-writer | `design/03-rules/content.json` · `design/rules/ux-writing.project.md` |
| prototype-builder | `src/` (preview 제외) · `design/04-build/` · 루트 설정 파일(package.json · vite/ts 설정 · index.html · public/) |
| ux-auditor | `design/02-structure/ux-precheck.md` · `design/05-review/` |

- 코드 안 문구는 `content.json` 키로만 쓴다. 문구 변경은 ux-writer에게 돌려보낸다. `lint-code-copy` 가 코드 속 한글 · 통화 · 백분율 · 값 없음 표시를 막는다 — 예외는 사용자만 `design/rules/copy-exceptions.md` 에 적는다.
- 검수(ux-auditor)는 **판정 파일을 쓰는 것으로 끝난다.** `/audit` 뒤 `check-audit-output` 이 FAIL 이면 검수 미완료다 — 에이전트 보고 속 판정을 결과로 옮기지 않는다.
- 수치(크기 · 간격 · 색 · 대비)는 `measure` 측정값만 증거로 쓴다 (`design/04-build/evidence/`). 눈으로 본 확인은 참고다.
- `src/preview/`는 대표 2안용 버리는 코드다 (안마다 `index.html` 진입 파일). 실제 화면은 `src/`에 새로 만든다.
- 2안은 ux-auditor 시안 검수(`/audit preview`)를 통과한 뒤 사용자에게 보여 준다.

---

## 산출물 구조

```
PRD.md
design/
├── config.json          기준 화면 크기 · 레퍼런스 출처(referenceSource: uibowl | capture | ["uibowl", "capture"])
├── approvals.json       사용자 승인 기록 (G2·G3·G5, 코디네이터만 씀)
├── gate-results/        게이트 결과 파일 ({스크립트}.json — verdict · log.jsonl — 실행마다 한 줄, 스크립트만 씀)
├── rules/               프로젝트 규칙 (adapter) — ux-writing.project.md 등
├── 00-prd/              prd-check.md
├── 01-research/         inbox/(직접 캡처 넣는 곳) · raw/ · competitors.md · analysis.md
├── 02-structure/        screens.json · flows.md · ux-precheck.md
├── 03-rules/            direction.md · design-rules.md ⭐SSOT · seed-map.json · visual-spec.json · custom-registry.json · content.json
├── 04-build/            build-log.md · routes.json(화면×상태 주소 · 겹침 화면 여는 방법) · captures/index.json(코드 해시 포함) · evidence/(measure 측정 증거)
└── 05-review/           preview/(시안 캡처) · preview-review.md(시안 검수) · review.json · fix-list.md · retro.md · history/(지난 라운드 검수)
src/                     앱 코드 · mocks/(msw) · preview/(대표 2안) · lib/content.ts(content.json 직접 로드)

모든 화면×필수 상태는 `?state=<상태 id>` 주소로 열린다 (msw 시나리오가 데이터 공급).
겹침 화면(시트 · 다이얼로그 · 토스트 · 팝오버)은 screens.json 의 `overlays` 에 적은 `data-testid` 조작으로 연다.
```

---

## 근거 태그

`pyramid-N` · `usability:항목명` · `law:법칙명` · `writing:원칙N` · `ui-detail:룰ID` · `ref:앱명` · `prd` · `llm-inferred`
`law:` 뒤 이름은 플러그인 `guides/ux-laws.md` 의 태그(예: `law:힉스` · `law:피크엔드`)만 쓴다.
`llm-inferred` 단독 지적은 Critical/Major가 될 수 없다.

---

## 실패했을 때

- 스크립트 FAIL → 담당 에이전트가 고치고 다시 돌린다
- 스크립트 WAIT → 고칠 것이 아니다. 대기 항목이 가리키는 선행 산출물 · 사용자 승인을 먼저 만든다 (FAIL 횟수에 넣지 않는다)
- 같은 게이트 3회 FAIL → 멈추고 사용자에게 원인과 선택지를 보고한다
- P3 시안 검수 FAIL → `/rules` 수정 → 다시 캡처 → `/audit preview` (최대 3라운드 — 회차 3 FAIL 이면 멈추고 사용자에게 선택지 보고)
- P5 FAIL → fix-list → P4 수정 → 새 캡처로 재검수 (최대 3라운드)
- 승인 뒤 설계 파일 변경 FAIL → 판정의 `바뀐 파일:` 줄(변경 종류: content.json 은 `키 추가만` / `기존 값 변경`)을 사용자에게 보여 준다. 수정 라운드의 설계 수정은 모아서 라운드마다 재승인 한 번 (플러그인 RUNBOOK "수정 라운드의 재승인")

## 시범 기간 기록

단계마다 걸린 시간 · 재작업 횟수 · 게이트 첫 통과 여부를 `design/05-review/retro.md`에 남긴다. 하네스를 고칠 근거다.

**걸린 시간은 코디네이터가 잰다.** 에이전트는 시간을 적지 않고, 에이전트 보고 · build-log 에 시간이 있어도 옮기지 않는다.
- 에이전트를 배정하기 직전(Agent · 스킬 호출 직전)과 결과가 돌아온 직후에 `date -Iseconds` 를 돌려 그 값을 적는다. 어림하거나 기억으로 적지 않는다.
- 사용자가 에이전트 명령(`/build` 등)을 직접 쳐서 배정 직전 시각을 재지 못했으면 배정 칸을 `직접 호출 — 세션 기록으로 채움` 으로 두고 끝 시각만 잰다.
- `retro.md` 의 `에이전트 실행 기록` 표에 배정 한 번에 한 줄씩 더한다 (없으면 표를 만든다):

```markdown
## 에이전트 실행 기록
| 에이전트 | 명령 · 모드 | 배정 | 끝 | 걸린 시간(분) | 결과 |
|---|---|---|---|---|---|
| ux-auditor | /audit preview | 2026-09-28T14:05:12+09:00 | 2026-09-28T14:21:40+09:00 | 16 | 판정 파일 갱신 · 검수 FAIL |
```
- 걸린 시간 = 끝 − 배정 (분, 반올림). 결과에는 게이트 · 완료 확인 결과 줄을 옮긴다 (에이전트 자체 보고가 아니라).

---

상세 설계: 플러그인의 `PIPELINE.md` · `ROLES.md` · `GATES.md` · `DECISIONS.md` · 변경 내역: `CHANGELOG.md`
