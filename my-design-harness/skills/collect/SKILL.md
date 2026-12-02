---
name: collect
description: P1 레퍼런스 수집을 reference-collector 에이전트에서 실행한다. 먼저 앱 목록을 사용자에게 확인받고(앱 확정), design/config.json 의 referenceSource(uibowl | capture | 병행)에 따라 경쟁 앱 화면을 받거나 직접 캡처를 정리해 design/01-research/raw/ 에 둔다. "레퍼런스 모아줘", "경쟁 앱 화면 가져와", "캡처 정리해줘" 요청에 쓴다.
argument-hint: "[추가 지시 (선택) — 예: 토스·카카오페이 위주로]"
context: fork
agent: my-design-harness:reference-collector
---

# /collect · P1 레퍼런스 수집

**요청:** $ARGUMENTS

> 이 스킬은 `reference-collector` 에이전트에서 실행된다 (프론트매터 `agent:`).
> 이 세션에 `my-design-harness:reference-collector` 에이전트 타입이 없으면 일반 에이전트로 대신 돌리지 않는다. 멈추고 사용자에게 `claude --plugin-dir "<플러그인 경로>"` 로 세션을 다시 켜라고 안내한다 (프로젝트 CLAUDE.md 원칙 10).
> 완료 보고 첫 줄에 `실행 방식: 플러그인 에이전트` 를 적는다.
> 절차 · 파일명 규칙 · 편집 범위 · 게이트는 에이전트 파일에 있다. 여기 옮겨 적지 않는다.

## 인자

- 없으면 **앱 목록 확인 요청만** 하고 멈춘다 (수집하지 않는다). PRD 와 `design/config.json` 으로 후보를 정해 보여 준다.
- `앱 확정: {표기1}, {표기2}, …` 가 있으면 그 앱만 수집한다. 👤 사용자가 후보를 보고 고친 목록을 이렇게 넘긴다.
- 그 밖의 말은 수집 범위에 대한 추가 지시로 읽는다 (특정 앱 · 화면 유형 등).

## 사전 조건

- `PRD.md`
- `design/00-prd/prd-check.md` (P0 완료 — 없으면 `/prd-check` 먼저)
- `design/config.json` 의 `referenceSource` 가 `uibowl` · `capture` · 병행 `["uibowl", "capture"]`
- `capture` 가 들어 있으면 `design/01-research/inbox/` 에 캡처 이미지

## 다음 단계

완료 보고 끝에 안내한다:
- 앱 목록 확인 요청으로 멈췄으면 → 👤 **`/collect 앱 확정: …`** (기준 화면이 데스크톱이면 capture 병행 안내를 함께 보여 준다)
- 수집을 끝냈으면 → **`/analyze`** (research-analyst) — 수집물 분석
