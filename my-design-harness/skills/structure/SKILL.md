---
name: structure
description: P2 화면 구조를 structure-builder 에이전트에서 실행한다. PRD 와 분석을 바탕으로 화면 계약(screens.json)과 시나리오(flows.md)를 쓴다. "화면 구조 짜줘", "화면 목록 정리", "플로우 만들어줘" 요청이나 analysis.md 완성 뒤에 쓴다.
argument-hint: "[추가 지시 (선택) — 예: 예약 화면을 둘로 나눠줘]"
context: fork
agent: my-design-harness:structure-builder
---

# /structure · P2 화면 구조

**요청:** $ARGUMENTS

> 이 스킬은 `structure-builder` 에이전트에서 실행된다 (프론트매터 `agent:`).
> 이 세션에 `my-design-harness:structure-builder` 에이전트 타입이 없으면 일반 에이전트로 대신 돌리지 않는다. 멈추고 사용자에게 `claude --plugin-dir "<플러그인 경로>"` 로 세션을 다시 켜라고 안내한다 (프로젝트 CLAUDE.md 원칙 10).
> 완료 보고 첫 줄에 `실행 방식: 플러그인 에이전트` 를 적는다.
> 절차 · 계약 형식 · 편집 범위 · 게이트는 에이전트 파일에 있다. 여기 옮겨 적지 않는다.

## 인자

- 없어도 된다. PRD · competitors.md · analysis.md 로 정한다.
- 있으면 구조에 대한 추가 지시 또는 precheck 지적 반영 요청으로 읽는다.

## 사전 조건

- `PRD.md`
- `design/01-research/competitors.md` · `analysis.md` (패턴 id 포함 — 없으면 `/analyze` 먼저)

## 다음 단계

완료 보고 끝에 안내한다: **`/audit precheck`** (ux-auditor) → 👤 구조 승인 **`/approve G2`**
