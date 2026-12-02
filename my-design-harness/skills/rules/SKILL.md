---
name: rules
description: P3 방향·규칙을 rules-builder 에이전트에서 실행한다. 대표 화면 2안을 src/preview/ 에 렌더·캡처하고 seed-map.json · design-rules.md(draft) · visual-spec.json · custom-registry.json 을 쓴다. "방향 잡아줘", "디자인 규칙 만들어줘", "SEED 매핑", "2안 비교" 요청이나 구조 승인 뒤에 쓴다.
argument-hint: "[추가 지시 (선택) — 예: B안 선택 · 이유: …]"
context: fork
agent: my-design-harness:rules-builder
---

# /rules · P3 방향·규칙

**요청:** $ARGUMENTS

> 이 스킬은 `rules-builder` 에이전트에서 실행된다 (프론트매터 `agent:`).
> 이 세션에 `my-design-harness:rules-builder` 에이전트 타입이 없으면 일반 에이전트로 대신 돌리지 않는다. 멈추고 사용자에게 `claude --plugin-dir "<플러그인 경로>"` 로 세션을 다시 켜라고 안내한다 (프로젝트 CLAUDE.md 원칙 10).
> 완료 보고 첫 줄에 `실행 방식: 플러그인 에이전트` 를 적는다.
> 절차 · 산출물 형식 · 편집 범위 · 게이트는 에이전트 파일에 있다. 여기 옮겨 적지 않는다.
> `design-rules.md` 는 항상 `status: draft` 로 둔다. 확정은 `/approve G3` 로만 한다.

## 인자

- 없어도 된다. 승인된 구조로 2안과 규칙 초안을 만든다.
- 시안 검수(`preview-review.md`)에 담당 rules-builder 인 미해결 지적이 있으면 그것부터 고치고 다시 캡처한다. 단 시안 수정은 **최대 3라운드** — 회차 3 FAIL(`라운드 초과`) 뒤에는 고치지 않고 멈춰 보고한다. 사용자가 고른 `계속` 이 인자에 있을 때만 한 라운드 더.
- 사용자가 2안 중 하나를 골랐으면 그 선택과 이유를 인자로 넘긴다 → `direction.md` 의 선택 칸을 채운다.
- 진입점 B(시안 먼저)면 Figma 시안 이미지 경로를 넘긴다.

## 사전 조건

- `design/02-structure/screens.json` · `flows.md` · `ux-precheck.md` (미해결 Critical 0)
- `design/approvals.json` 에 G2 기록 (없으면 `/approve G2` 먼저)
- `design/01-research/analysis.md`
- `node_modules/@seed-design/react` · `@seed-design/css` (없으면 `/init` 먼저)

## 다음 단계

완료 보고 끝에 안내한다:
- 2안을 만들거나 고쳤으면 → 시안 검수 **`/audit preview`** → 👤 2안 선택을 **`/rules`** 로 전달
- 선택을 반영했으면 → **`/write-copy`** (ux-writer) → 👤 방향 승인 **`/approve G3`**
