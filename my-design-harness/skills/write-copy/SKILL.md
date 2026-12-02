---
name: write-copy
description: P3 화면 문구를 ux-writer 에이전트에서 실행한다. 화면 계약의 모든 화면×상태 문구를 core 라이팅 가이드와 프로젝트 규칙으로 content.json 에 쓴다. "문구 써줘", "카피 작성", "UX 라이팅", "에러 메시지 다듬어줘" 요청이나 문구 수정이 돌아왔을 때 쓴다.
argument-hint: "[추가 지시 (선택) — 예: home.empty 문구만 다시]"
context: fork
agent: my-design-harness:ux-writer
---

# /write-copy · P3 화면 문구

**요청:** $ARGUMENTS

> 이 스킬은 `ux-writer` 에이전트에서 실행된다 (프론트매터 `agent:`).
> 이 세션에 `my-design-harness:ux-writer` 에이전트 타입이 없으면 일반 에이전트로 대신 돌리지 않는다. 멈추고 사용자에게 `claude --plugin-dir "<플러그인 경로>"` 로 세션을 다시 켜라고 안내한다 (프로젝트 CLAUDE.md 원칙 10).
> 완료 보고 첫 줄에 `실행 방식: 플러그인 에이전트` 를 적는다.
> 절차 · 말투 배정 · 산출물 형식 · 편집 범위 · 게이트는 에이전트 파일에 있다. 여기 옮겨 적지 않는다.

## 인자

- 없어도 된다. 모든 화면×필수 상태 문구를 쓴다.
- 있으면 수정 범위(화면·상태·키) 또는 fix-list 의 라이팅 지적으로 읽는다.

## 사전 조건

- `design/02-structure/screens.json` · `flows.md`
- `design/approvals.json` 에 G2 기록 (없으면 `/approve G2` 먼저)
- `design/rules/ux-writing.project.md` (없으면 `/init` 으로 틀을 복사)
- `PRD.md`
- (있으면) `design/03-rules/seed-map.json`

## 다음 단계

완료 보고 끝에 안내한다: `lint-copy` 결과 → 👤 2안 선택 · 방향 승인 **`/approve G3`** (fix 라운드였다면 **`/build`** 로 반영)
