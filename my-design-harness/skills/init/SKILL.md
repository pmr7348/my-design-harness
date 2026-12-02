---
name: init
description: 새 프로젝트를 하네스용으로 초기화한다. scaffold 스크립트로 Vite + React + TS + SEED + msw 뼈대를 깔고, 플러그인 template 의 CLAUDE.md · PRD.md · design/ 틀을 현재 프로젝트로 복사한다 (이미 있는 파일은 덮지 않는다). "프로젝트 초기화", "하네스 시작", "뼈대 깔아줘" 요청에 쓴다.
argument-hint: "(인자 없음)"
disable-model-invocation: true
---

# /init · 프로젝트 초기화

코디네이터(메인 세션)가 직접 실행한다. 에이전트에 넘기지 않는다.
대상은 **현재 작업 디렉터리**(= 프로젝트 루트)다. 플러그인 폴더 안에서 실행 중이면 멈추고 알린다.

## 1. 뼈대 — `scaffold` 스크립트

`${CLAUDE_PLUGIN_ROOT}/scripts/` 에서 이름이 `scaffold` 로 시작하는 파일을 찾는다.
- 있으면 프로젝트 루트에서 실행한다 (`.mjs`/`.js` → `node` · `.sh` → `bash` · `.py` → `python`). 출력 마지막 줄과 exit code 를 그대로 보고한다. 실패하면 2단계로 넘어가지 않고 멈춘다.
- 없으면 실행하지 않고 `scaffold: 스크립트 없음 — 뼈대를 깔지 않았습니다` 라고 알린다. 직접 `npm create` · `npm install` 로 대신 깔지 않는다. 2단계는 진행한다.

## 2. 틀 복사 — 덮지 않는다

`${CLAUDE_PLUGIN_ROOT}/template/` 의 다음을 프로젝트 루트로 같은 상대 경로에 복사한다.

| 원본 | 대상 |
|---|---|
| `template/CLAUDE.md` | `CLAUDE.md` |
| `template/PRD.md` | `PRD.md` |
| `template/design/` 아래 모든 파일 (`.gitkeep` 포함) | `design/` 아래 같은 경로 |

- 대상 파일이 **이미 있으면 건너뛴다.** 내용을 합치거나 고치지 않는다.
- 폴더가 없으면 만든다.
- 파일 단위로 판단한다 — `design/` 이 있어도 그 안에 없는 파일은 복사한다.

## 3. 보고 (짧게)

```
초기화
- scaffold: {결과 줄 | 스크립트 없음 — 건너뜀}
- 복사: {n}개 — {경로 목록}
- 건너뜀(이미 있음): {n}개 — {경로 목록}
다음: PRD.md 를 채우고 /prd-check
```
