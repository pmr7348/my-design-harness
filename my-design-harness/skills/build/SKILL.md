---
name: build
description: P4 프로토타입 구현을 prototype-builder 에이전트에서 실행한다. 승인된 인계 묶음으로 src/ 에 React + SEED + msw 앱을 만들고 모든 화면×상태를 ?state= 로 열리게 한 뒤 캡처한다. "프로토타입 만들어줘", "구현해줘", "캡처 다시 떠줘" 요청이나 G3 승인 뒤 · fix-list 가 돌아왔을 때 쓴다.
argument-hint: "[추가 지시 (선택) — 예: fix-list 반영 · 캡처만 다시]"
context: fork
agent: my-design-harness:prototype-builder
---

# /build · P4 프로토타입 구현

**요청:** $ARGUMENTS

> 이 스킬은 `prototype-builder` 에이전트에서 실행된다 (프론트매터 `agent:`).
> 이 세션에 `my-design-harness:prototype-builder` 에이전트 타입이 없으면 일반 에이전트로 대신 돌리지 않는다. 멈추고 사용자에게 `claude --plugin-dir "<플러그인 경로>"` 로 세션을 다시 켜라고 안내한다 (프로젝트 CLAUDE.md 원칙 10).
> 완료 보고 첫 줄에 `실행 방식: 플러그인 에이전트` 를 적는다.
> 절차 · 코드 규칙 · 편집 범위 · 게이트(G4)는 에이전트 파일에 있다. 여기 옮겨 적지 않는다.

## 인자

- 없어도 된다. 인계 묶음 전체로 구현한다.
- 있으면 수정 범위로 읽는다. `design/05-review/fix-list.md` 가 있으면 그 라운드의 수정으로 본다.

## 사전 조건 (진입점 C 도 같다)

- `design/approvals.json` 에 G3 기록 (없으면 `/approve G3` 먼저)
- `design/03-rules/design-rules.md` 머리 `status: confirmed`
- 인계 묶음: `design/02-structure/screens.json` · `design/03-rules/seed-map.json` · `custom-registry.json` · `content.json`
- 뼈대: 루트 `package.json` · `node_modules/@seed-design/react` · `@seed-design/css` · `msw` (없으면 `/init` 먼저)

## 다음 단계

완료 보고 끝에 안내한다: G4 결과 → **`/audit final`** (ux-auditor) — 최종 검수
