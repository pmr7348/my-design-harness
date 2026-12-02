---
name: prd-check
description: P0 PRD 점검. check-prd 스크립트로 PRD.md 의 필수 섹션(목표 · 대상 사용자 · 핵심 과업 · 범위 · 제외 항목 · 성공 기준)을 확인하고, design/00-prd/prd-check.md 를 항상 만든다 (빠진 항목이 있으면 가정 로그 · 없으면 "빈 항목 없음"). "PRD 확인해줘", "PRD 점검" 요청이나 /init 뒤 첫 단계로 쓴다.
argument-hint: "[PRD 경로 (선택, 기본 PRD.md)]"
---

# /prd-check · P0 PRD 점검 (G0)

코디네이터(메인 세션)가 직접 실행한다. P0 은 에이전트 없이 스킬 + 스크립트로 끝낸다.

**PRD 경로:** $ARGUMENTS (비어 있으면 `PRD.md`)

## 1. 사전 확인

- PRD 파일이 없으면 멈추고 "PRD.md 가 없습니다. `/init` 으로 틀을 받거나 PRD 를 두고 다시 실행해주세요" 라고 알린다.

## 2. `check-prd` 스크립트

`${CLAUDE_PLUGIN_ROOT}/scripts/` 에서 이름이 `check-prd` 로 시작하는 파일을 찾는다.
- 있으면 프로젝트 루트에서 **파이프 없이** 실행한다 (`.mjs`/`.js` → `node` · `.sh` → `bash` · `.py` → `python`). 판정은 결과 파일 `design/gate-results/check-prd.json` 의 `verdict`(PASS · FAIL · WAIT)로 한다.
- 없으면 실행하지 않고 `check-prd: 스크립트 없음 — G0 판정하지 않았습니다` 라고 알리고 끝낸다. 스크립트 대신 눈으로 판정하지 않는다.

## 3. 결과에 따라

| 결과 | 안내 |
|---|---|
| PASS | "G0 통과" · 다음 단계 안내 |
| WAIT — PRD.md 없음 | "PRD.md 가 없습니다. `/init` 으로 틀을 받거나 PRD 를 두고 다시 실행해주세요" 라고 알리고 멈춘다 |
| FAIL — `prd-check.md` 없음 (빈 항목 없음) | 필수 섹션이 모두 채워졌어도 `design/00-prd/prd-check.md` 는 **항상** 만든다. 아래 형식에서 빠진 항목 표에 `| 없음 | 빈 항목 없음 |` 한 행 · 가정 로그는 머리만 두고 스크립트를 다시 돌린다 (P1 reference-collector 가 이 파일로 P0 완료를 확인한다) |
| FAIL — 섹션이 비었거나 없음 | 스크립트가 짚은 항목을 나열하고, 항목마다 **기본 가정**을 제안한다. 사용자 확인 뒤 `design/00-prd/prd-check.md` 의 가정 로그에 남기고 스크립트를 다시 돌린다 |
| FAIL — 그 밖 | 스크립트 출력을 그대로 보여 주고 멈춘다 |

가정 로그 형식 (`design/00-prd/prd-check.md` — 빈 항목이 없어도 만든다):

```markdown
# PRD 점검
## 빠진 항목
| 항목 | 상태 |
|---|---|
| {항목 | 없음} | {섹션 없음 | 비어 있음 | 빈 항목 없음} |
## 가정 로그
| 항목 | 가정 | 근거 | 날짜 |
|---|---|---|---|
```

- 가정은 PRD 의 다른 섹션 · SEED 기본값에서 끌어온다. 근거가 없으면 근거 칸에 `llm-inferred` 라고 적는다.
- `PRD.md` 자체는 고치지 않는다. 채우는 건 사용자 몫이다.
- 같은 FAIL 3회면 멈추고 원인과 선택지를 보고한다.

## 4. 다음 단계

G0 통과 → **`/collect`** (reference-collector) — 앱 목록 확인 뒤 레퍼런스 수집. `design/config.json` 의 `referenceSource` 에 `capture` 가 있으면 먼저 `design/01-research/inbox/` 에 캡처를 넣으라고 알린다.
- 기준 화면이 데스크톱이면(config `viewports` 에 너비 1024 이상 화면이 있고 PRD 사용 환경이 데스크톱 과업) 그리고 `referenceSource` 가 `uibowl` 만이면: "uibowl 은 모바일 화면 위주라 데스크톱 레퍼런스가 모자랄 수 있습니다 — `referenceSource: ["uibowl", "capture"]` 병행을 권합니다" 라고 함께 알린다.
