---
name: approve
description: "사용자 승인 기록. 인자 G2(구조) · G3(방향) · G5(최종). 해당 게이트 스크립트 PASS 를 확인한 뒤 design/approvals.json 에 gate · approvedAt · note · artifactsHash · 파일별 해시를 더한다. G3 는 design-rules.md 를 confirmed 로 함께 표시한다. 사용자가 직접 /approve 를 실행했을 때만 쓴다."
argument-hint: "G2 | G3 | G5 [메모]"
disable-model-invocation: true
---

# /approve · 사용자 승인 기록

**게이트:** $0
**메모:** $ARGUMENTS 에서 첫 인자를 뺀 나머지 (없으면 빈 문자열)

코디네이터(메인 세션)가 직접 실행한다. `design/approvals.json` 은 코디네이터만 쓰고, 이 명령으로만 쓴다.
사용자가 이 명령을 직접 실행한 것이 승인 발화다. 대화 중 "좋아요" 같은 말로 이 스킬을 대신 부르지 않는다.

## 0. 인자 확인 — 없으면 멈춘다

- 게이트가 비었거나 `G2` · `G3` · `G5` 가 아니면(대소문자 무시, `g3` → `G3`) **아무것도 쓰지 않고 멈춘다.**
  > 승인할 게이트를 적어주세요: `/approve G2` (구조) · `/approve G3` (방향) · `/approve G5` (최종)

## 1. 게이트 스크립트 PASS 확인

| 게이트 | 돌릴 스크립트 (모두 PASS 여야 함) | 해시 대상 산출물 (참고 — 정본은 `scripts/lib/approvals.mjs` 의 `GATE_ARTIFACTS`) |
|---|---|---|
| G2 | `check-contract` | `02-structure/` screens.json · flows.md · ux-precheck.md |
| G3 | `check-rules` · `lint-copy` | `03-rules/` direction.md · design-rules.md · seed-map.json · custom-registry.json · visual-spec.json · content.json |
| G5 | `check-review` | `05-review/review.json` · `04-build/captures/index.json` |

- `${CLAUDE_PLUGIN_ROOT}/scripts/` 에서 이름이 해당 스크립트 이름으로 시작하는 파일을 찾아 프로젝트 루트에서 **파이프 없이** 실행한다 (`.mjs`/`.js` → `node` · `.sh` → `bash` · `.py` → `python`). 판정은 결과 파일 `design/gate-results/{스크립트}.json` 의 `verdict` 로 한다 — PASS 만 기록한다.
- 스크립트가 **없으면** 실행하지 않고 `{스크립트}: 스크립트 없음 — PASS 를 확인할 수 없어 기록하지 않았습니다` 라고 알리고 멈춘다.
- **FAIL** · **WAIT**(선행 산출물 없음) 이면 출력을 보여 주고 기록하지 않고 멈춘다. 고칠 담당(G2 → `/structure` · G3 → `/rules` · `/write-copy` · G5 → `/build`)을 알린다.
- 해시 대상 파일이 하나라도 없으면 기록하지 않고 멈춘다 (3단계 해시 명령이 빠진 파일을 알리고 exit 1 로 끝난다).

## 2. (G3 만) 규칙 확정 표시

`design/03-rules/design-rules.md` 머리(frontmatter)의 `status: draft` 를 `status: confirmed` 로 바꾼다. 이 줄 말고는 고치지 않는다.
- 이미 `confirmed` 면 그대로 둔다.
- frontmatter 에 `status:` 줄이 없으면 멈추고 알린다 (rules-builder 가 `/rules` 로 다시 써야 한다).
- `direction.md` 의 `선택` 이 `미정` 이면 멈추고 "2안 중 선택을 먼저 `/rules` 로 전달해주세요" 라고 알린다.

이 표시는 해시 계산 **전에** 한다 (확정된 상태가 승인 대상이다).

## 3. 해시 계산 · 기록 (한 명령)

해시는 직접 계산하지 않고, 기록도 손으로 쓰지 않는다. 공통 모듈이 해시를 내고 `design/approvals.json` 끝에 더한다. 게이트 스크립트가 **같은 코드**로 대조하므로, 다른 방식으로 내면 승인이 이유 없이 무효가 된다.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/lib/approvals.mjs" record {게이트} {메모}
```

- 프로젝트 루트에서 실행한다. 표준 출력의 `sha256:…` 한 줄이 `artifactsHash` 다.
- exit code 가 0 이 아니면(산출물 없음 · approvals.json 을 읽을 수 없음) 출력을 보여 주고 멈춘다. 이때는 기록되지 않았다.
- 더해지는 항목 (기존 항목은 고치거나 지우지 않는다 — 다시 승인하면 새 항목이 쌓인다 · 파일이 없으면 새로 만든다):

```json
{ "gate": "G3", "approvedAt": "2026-09-27T14:05:00+09:00", "note": "B안 · 카드형 목록", "artifactsHash": "sha256:…",
  "files": { "design/03-rules/direction.md": "sha256:…", "…": "…" }, "contentKeys": { "screens/gym-list/default/title": "…" } }
```

- `files`(파일별 해시) · `contentKeys`(G3 의 content.json 키별 값 해시)는 판정용이 아니다. 승인 뒤 산출물이 바뀌어 FAIL 일 때 **바뀐 파일과 변경 종류**(content.json 은 키 추가만 / 기존 값 변경)를 판정에 함께 보여 주는 데 쓴다.
- 쓴 뒤 JSON 이 올바른지 다시 읽어 확인한다.

## 4. 재승인일 때 — 무엇이 바뀌었는지 먼저 보여 준다

그 게이트의 앞 승인 기록이 있으면(재승인), 기록하기 전에 그 단계를 막던 게이트 스크립트 출력의 `바뀐 파일:` 줄을 사용자에게 보여 준다. P4 · P5 수정 라운드라면 설계 파일 수정이 이번 라운드에 모두 모였는지 확인한다 (RUNBOOK "수정 라운드의 재승인").

## 5. 보고 (짧게)

```
{게이트} 승인 기록
- 스크립트: {이름: PASS …}
- (G3) design-rules.md: status: confirmed
- artifactsHash: sha256:{앞 12자}…
- 이 산출물이 바뀌면 승인은 무효 — 다시 /approve {게이트}
다음: {G2 → /rules · G3 → /build · G5 → 완료 + 회고(design/05-review/retro.md)}
```
