---
name: audit
description: UX 검수를 ux-auditor 에이전트(읽기 전용)에게 배정하고, 끝난 뒤 판정 파일이 이번 실행에서 쓰였는지 확인해 보고한다. precheck 는 P2 구조 사전 점검(ux-precheck.md), preview 는 P3 대표 2안 시안 검수(preview-review.md), final 은 P5 캡처 최종 판정(review.json · fix-list.md). "구조 점검해줘", "사전 점검", "시안 검수", "UX 검수", "최종 검수", "리뷰해줘" 요청이나 /structure · /rules · /build 완료 뒤에 쓴다.
argument-hint: "precheck | preview | final"
---

# /audit · UX 검수 (precheck | preview | final)

**모드:** $0
**요청 전체:** $ARGUMENTS

> 이 스킬은 코디네이터(메인 세션)가 돈다. 검수는 `my-design-harness:ux-auditor` 에이전트가 하고, 코디네이터는 배정 · 완료 확인 · 시각 기록만 한다.
> 판정 기준 · 근거 태그 · 심각도 · 산출물 형식 · 게이트는 에이전트 파일에 있다. 여기 옮겨 적지 않는다.
> 코디네이터는 판정 파일 · 산출물(계약 · 코드 · 문구)을 직접 쓰거나 고치지 않는다.

## 인자

| 인자 | 단계 | 판정 파일 (완료 조건) |
|---|---|---|
| `precheck` | P2 — 구조 승인(G2) 전 | `design/02-structure/ux-precheck.md` |
| `preview` | P3 — 시안 캡처 뒤, 2안 선택 전 | `design/05-review/preview-review.md` |
| `final` | P5 — 캡처 뒤 (fix 라운드 재검수 포함) | `design/05-review/review.json` · (FAIL 이면) `fix-list.md` |

- 첫 인자가 모드다. 뒤에 오는 말은 추가 지시로 에이전트에게 그대로 넘긴다.
- 모드가 없거나 세 값이 아니면 에이전트 파일 §0 의 자동 판별 규칙으로 코디네이터가 모드를 고르고, 보고 첫 줄에 적는다. 셋 다 아니면 배정하지 않고 묻는다.

## 사전 조건

- `precheck`: `design/02-structure/screens.json` · `flows.md` (없으면 `/structure` 먼저)
- `preview`: `design/05-review/preview/index.json` 과 시안 캡처 (없으면 `/rules` 먼저 — rules-builder 가 `capture --preview` 로 찍는다) · 시안 해시가 현재 `src/preview/` 해시와 같아야 한다
- `final`: `design/04-build/captures/index.json` 과 캡처 이미지 (없으면 `/build` 먼저) · 캡처 해시가 현재 코드 해시와 같아야 한다

## 순서

1. **배정 시각** — 에이전트를 부르기 직전에 `date -Iseconds` 를 돌려 값을 적어 둔다 (완료 확인 `--since` 와 retro.md 배정 시각에 쓴다).
2. **배정** — Agent 도구로 `my-design-harness:ux-auditor` 를 부른다. 프롬프트: `모드: {모드}` · 추가 지시 · "판정 파일을 쓰는 것으로 끝낸다 (에이전트 파일 §5)".
   - 이 세션에 `my-design-harness:ux-auditor` 에이전트 타입이 없으면 일반 에이전트로 대신 돌리지 않는다. 배정하지 않고 멈추고, 사용자에게 `claude --plugin-dir "<플러그인 경로>"` 로 세션을 다시 켜라고 안내한다 (프로젝트 CLAUDE.md 원칙 10).
3. **끝 시각** — 에이전트가 돌아오면 바로 `date -Iseconds`.
4. **완료 확인** — `${CLAUDE_PLUGIN_ROOT}/scripts/check-audit-output.mjs` 를 프로젝트 루트에서 **파이프 없이** 돌린다:
   `node ${CLAUDE_PLUGIN_ROOT}/scripts/check-audit-output.mjs --mode {모드} --since {배정 시각}`
   판정은 결과 파일 `design/gate-results/check-audit-output-{모드}.json` 의 `verdict` 로 한다.
   - **PASS** (판정 파일이 있고 · 수정 시각 ≥ 배정 시각 · 판정 줄을 읽음) → 완료 보고
   - **FAIL** (파일 없음 · 이번에 갱신 안 됨 · 판정 줄 없음) → **완료로 보고하지 않는다.** `검수 미완료 — {모드} 판정 파일 {경로}: {이유} (FAIL)` 로 알리고, 에이전트가 멈춘 이유(해시 다름 · 입력 없음 등)가 보고에 있으면 함께 옮긴다. 에이전트 보고 속 판정(PASS/FAIL · 지적 수)을 결과로 옮기지 않는다.
   - 스크립트가 없으면 `check-audit-output: 스크립트 없음` 과 함께 판정 파일의 수정 시각을 직접 확인해 적는다 (`ls -l --time-style=full-iso {경로}`). 확인하지 못하면 FAIL 로 알린다.
5. **시각 기록** — `design/05-review/retro.md` 의 `에이전트 실행 기록` 표에 한 줄 더한다 (프로젝트 CLAUDE.md "시범 기간 기록"). 에이전트 보고에 걸린 시간이 있어도 쓰지 않는다.

## 완료 보고

완료 확인이 PASS 일 때만:
```
{모드} 검수 완료 — 판정 파일 {경로} (수정 {시각} · check-audit-output PASS)
- 실행 방식: 플러그인 에이전트
- 검수 판정: {판정 파일의 판정 줄 · verdict 그대로}
{에이전트 완료 보고 (에이전트 파일 §7) 그대로}
- 배정 {시각} → 끝 {시각} ({n}분 · 코디네이터 기록)
```

## 다음 단계

완료 보고 끝에 안내한다 (검수 판정은 판정 파일 기준):
- `precheck` PASS → 👤 구조 승인 **`/approve G2`** · 미해결 Critical 이 있으면 → **`/structure`** 로 수정
- `preview` PASS → 👤 2안 중 선택 — **`/rules A안(또는 B안) · 이유: …`** 로 전달 · FAIL → **`/rules`** 로 시안 수정 · 다시 캡처 → 다시 **`/audit preview`** (최대 3라운드 — P5 와 같은 방식). `preview-review.md` 의 `회차` 가 3 인데 FAIL 이면(`라운드 초과` 줄) **`/rules` 로 넘기지 않고 멈춘다.** 남은 미해결 Critical/Major 와 선택지(계속 — 한 라운드 더 · 기준 조정 · 다른 방향 · P2 되돌림)를 사용자에게 보고하고 고를 때까지 기다린다. "계속" 이면 **`/rules 계속`** 으로 한 라운드만 연다
- `final` PASS → 👤 최종 승인 **`/approve G5`** · FAIL → fix-list → **`/build`** (문구 지적은 **`/write-copy`**) → 다시 **`/audit final`** (최대 3라운드)
- 완료 확인 FAIL → 에이전트가 멈춘 이유를 먼저 푼다 (예: 캡처가 옛것이면 `/build` · `/rules` 로 다시 캡처) → 다시 **`/audit {모드}`**
