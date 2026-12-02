---
name: analyze
description: P1 경쟁사·레퍼런스 분석을 research-analyst 에이전트에서 실행한다. raw/ 이미지를 한 장씩 직접 보고 competitors.md · analysis.md 를 쓴다. "경쟁사 분석해줘", "레퍼런스 분석", "패턴 뽑아줘" 요청이나 수집이 끝난 뒤에 쓴다.
argument-hint: "[추가 지시 (선택) — 예: 결제 흐름 위주로]"
context: fork
agent: my-design-harness:research-analyst
---

# /analyze · P1 경쟁사·레퍼런스 분석

**요청:** $ARGUMENTS

> 이 스킬은 `research-analyst` 에이전트에서 실행된다 (프론트매터 `agent:`).
> 이 세션에 `my-design-harness:research-analyst` 에이전트 타입이 없으면 일반 에이전트로 대신 돌리지 않는다. 멈추고 사용자에게 `claude --plugin-dir "<플러그인 경로>"` 로 세션을 다시 켜라고 안내한다 (프로젝트 CLAUDE.md 원칙 10).
> 완료 보고 첫 줄에 `실행 방식: 플러그인 에이전트` 를 적는다.
> 절차 · 산출물 형식 · 편집 범위 · 게이트는 에이전트 파일에 있다. 여기 옮겨 적지 않는다.

## 인자

- 없어도 된다. `design/01-research/raw/` 를 모두 분석한다.
- 있으면 분석 초점에 대한 추가 지시로 읽는다.

## 사전 조건

- `design/01-research/raw/` 에 `{번호}-{앱}-{화면}` 이미지 3장 이상 + `raw/README.md` (없으면 `/collect` 먼저)
- `PRD.md`

## 다음 단계

완료 보고 끝에 안내한다: G1(`check-research`) 결과 → **`/structure`** (structure-builder) — 화면 구조
