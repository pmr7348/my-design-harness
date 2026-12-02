# 시범 테스트 실행 순서 (v1)

> 명령은 프로젝트 폴더에서 Claude Code 세션 안에 입력한다. 스킬 이름 앞의 `/my-design-harness:` 는 줄여 적었다.
> 👤 표시는 내가 판단하고 직접 명령을 치는 곳. 나머지는 명령 후 결과만 확인한다.
> 막히면 `/status` 로 어디서 멈췄는지 본다 (✓ 통과 · ✗ FAIL · ⏳ WAIT). 같은 게이트 3회 FAIL 이면 에이전트가 멈추고 보고한다.
> **WAIT(⏳)는 통과가 아니다** — 앞 단계 산출물이나 내 승인이 아직 없다는 뜻이다. 고칠 것이 아니라 가리키는 것을 먼저 만든다. 판정은 `design/gate-results/{스크립트}.json` 의 `verdict` 로 확인한다.
> 변경 내역은 플러그인 `CHANGELOG.md`.

---

## 0. 준비 (한 번)

- 새 빈 폴더를 만든다 (시범 프로젝트용)
- 별도 채팅방에서 쓴 PRD 완성본을 준비한다 (`template/PRD.md` 형식)
- 레퍼런스 출처를 정한다: 직접 캡처면 경쟁 앱 화면 이미지를 모아 둔다
- 그 폴더에서 플러그인을 연결해 연다:
  `claude --plugin-dir "C:/Users/user/Downloads/하네스구축 실험/my-design-harness"`
- **반드시 이렇게 연 세션에서만 돌린다.** 플러그인 없이 연 세션에서 명령을 치면 하네스가 일반 에이전트로 대신 돌리지 않고 멈춰 이 명령으로 다시 켜라고 안내한다. 에이전트 보고 첫 줄 `실행 방식: 플러그인 에이전트` 로 확인한다

## 1. 초기화

| 순서 | 할 일 | 확인 |
|---|---|---|
| 1 | `/init` (약 1분 30초) | scaffold 7/7 PASS · "개발 포트 · 프로젝트 표시 (devPort 5xxx · 폴더이름-xxxxxx)" 줄 |
| 2 | 만들어진 `PRD.md` 를 내 PRD 완성본으로 바꾼다 | |
| 3 | `design/config.json` 의 `referenceSource` 를 `capture` · `uibowl` · 병행 `["uibowl", "capture"]` 중 하나로 | 기준 화면이 데스크톱이면 병행을 권한다 (uibowl 은 모바일 화면 위주) |
| 4 | capture 면 이미지를 `design/01-research/inbox/` 에 넣는다 | |

### 개발 포트 (프로젝트마다 다름)

- 프로젝트마다 고유 포트가 `design/config.json` 의 `devPort`(5200–5899)에 있다. `npm run dev` 도 이 포트로 뜬다. **5173 이 아니다**
- 이 포트를 다른 프로그램이 쓰고 있으면 vite 가 다른 번호로 옮기지 않고 오류로 멈춘다 (strictPort). 그 프로그램을 끄거나 `devPort` 를 바꾸고 `scaffold --migrate-port` 를 다시 돌린다
- 캡처는 그 포트의 서버가 **이 프로젝트인지** `index.html` 의 `<meta name="harness-project">` 로 확인한다. 다른 프로젝트 서버면 "다른 프로젝트 서버가 이 포트를 쓰고 있음" 으로 FAIL — 그 서버를 끄고 다시. 서버가 없으면 캡처가 직접 띄우고 끝나면 끈다
- **이 변경 전에 만든 프로젝트**(예: yielda)는 한 번 실행한다. `design/config.json` · `index.html` · `vite.config.*` 만 고친다:
  `node "C:/Users/user/Downloads/하네스구축 실험/my-design-harness/scripts/scaffold.mjs" --migrate-port`
  이미 `design/04-build/routes.json` 이 있으면 `baseUrl` 의 포트를 새 `devPort` 로 바꾼다 (캡처가 다르면 FAIL 로 알려 준다)

## 2. 탐색

| 단계 | 명령 | 게이트 · 내가 할 일 |
|---|---|---|
| P0 | `/prd-check` | G0 자동. `design/00-prd/prd-check.md` 는 항상 생긴다 (빈 항목이 없으면 "빈 항목 없음"). 가정 로그가 있으면 읽어 보고 틀린 가정은 PRD 를 고친다 |
| P1 | `/collect` | 앱 후보만 보여 주고 멈춘다 (아직 수집하지 않는다) |
| 👤 | `/collect 앱 확정: toss, karrot, …` | 앱을 빼거나 더해 확정한다. 이때 수집한다 |
| P1 | `/analyze` | G1 자동 (raw/README.md ↔ 실제 파일 대조 포함). competitors.md · analysis.md 를 훑어본다 |
| P2 | `/structure` → `/audit precheck` | 화면 목록 · 상태 · 시나리오 · 사전 점검 지적을 검토. 버튼을 눌러야 뜨는 시트 · 다이얼로그 · 토스트가 그 상태의 `overlays` 에 빠짐없이 있는지 본다 (없으면 캡처 · 검수에서 빠진다) |
| 👤 | `/approve G2` | 구조 승인. 고칠 게 있으면 승인 전에 말로 요청 → 다시 `/structure` |
| P3 | `/rules` | 대표 2안이 `src/preview/` 에 생기고 캡처된다 (`design/05-review/preview/`) |
| P3 | `/audit preview` | 시안 검수. FAIL 이면 `/rules` → `/audit preview` (**최대 3라운드** — 회차 3 에서도 FAIL 이면 멈추고 보고한다. 👤 계속 · 기준 조정 · 다른 방향 중 고른다. P5 와 같은 방식). PASS 면 `npm run dev` 로 `/src/preview/a/index.html` · `b/index.html` 을 직접 본다 |
| 👤 | "A안(또는 B안)으로, 이유: …" 라고 말한다 | rules-builder 가 선택 · 이유를 반영하고 규칙을 마무리한다 |
| P3 | `/write-copy` | 문구 초안 확인 |
| 👤 | `/approve G3` | 방향 승인 = 규칙 확정. 이후 규칙을 바꾸면 다시 승인해야 한다 |

## 3. 구현

| 단계 | 명령 | 게이트 · 내가 할 일 |
|---|---|---|
| P4 | `/build` | G4 자동 (빌드 · lint-tokens · 코드 직접 문구 검사 · 커버리지 · 겹침 화면 포함 캡처). `npm run dev` 로 `?state=` 주소를 몇 개 열어 본다. 코드 문구 검사에 걸린 문구가 정말 예외면(브랜드명 등) 내가 `design/rules/copy-exceptions.md` 에 적는다 |
| P5 | `/audit final` | 점수 · 지적 확인. 보고 첫 줄이 `검수 미완료` 면 판정 파일이 안 쓰인 것이다 — 결과로 치지 말고 다시 `/audit final`. FAIL 이면 fix-list → `/build` → `/audit final` (최대 3라운드). fix 라운드의 "고쳤다" 는 build-log 의 `measure` 전·후 증거로 확인한다 |
| 👤 | `/approve G5` | 최종 승인. 실제 화면을 보고 한다 |

### 수정 라운드의 재승인 (P4 · P5)

승인(G2 · G3) 뒤 설계 파일(`design/02-structure/*` · `design/03-rules/*` — content.json 포함)이 바뀌면 승인이 무효가 되어 게이트가 FAIL 한다. 판정에 **바뀐 파일 목록과 변경 종류**가 함께 나온다 (`바뀐 파일: design/03-rules/content.json — 키 추가만 2개 (…)` · `기존 값 변경 1개 (…)` · 그 밖의 파일은 `내용 변경`).

1. 한 라운드(fix-list 하나 · 또는 `/build` 중 나온 설계 수정)에서 설계 파일 수정이 필요한 항목을 **먼저 모두 모은다** — 문구는 `/write-copy`, 규칙 · 매핑은 `/rules`, 구조는 `/structure`.
2. 모은 수정을 한 번에 반영한다. 반영 중에는 `/approve` 하지 않는다 (고칠 때마다 재승인하지 않는다).
3. 그 단계 게이트(G3 이면 `check-rules` · `lint-copy`)를 돌려 PASS 를 본 뒤 `바뀐 파일:` 줄을 읽는다. 뜻밖의 파일 · `기존 값 변경` 이 있으면 승인 전에 확인한다 (`키 추가만` 은 새 칸에 문구를 더한 것이다).
4. 👤 **재승인은 라운드마다 한 번** — `/approve G3` (필요하면 G2 먼저) → `/build` → `/audit final`. `/approve` 도 기록 전에 `바뀐 파일:` 줄을 다시 보여 준다.
5. 같은 라운드에서 재승인 뒤 또 설계 파일을 고쳐야 하면, 다음 라운드로 넘겨 모은다.

---

## 기록표 (회고 근거 — 단계마다 한 줄)

| 단계 | 시작 | 끝 | 재작업 횟수 | 게이트 첫 통과 | 막힌 점 · 이상한 점 |
|---|---|---|---|---|---|
| 초기화 | | | | | |
| P0 | | | | | |
| P1 | | | | | |
| P2 | | | | | |
| P3 | | | | | |
| P4 | | | | | |
| P5 | | | | | |

- **시작 · 끝 · 걸린 시간은 코디네이터가 잰 값만 쓴다.** 코디네이터는 에이전트를 배정하기 직전과 끝난 직후에 `date -Iseconds` 를 돌려 `design/05-review/retro.md` 의 `에이전트 실행 기록` 표에 한 줄씩 적는다 (프로젝트 `CLAUDE.md` "시범 기간 기록"). 에이전트가 보고한 걸린 시간은 쓰지 않는다 — Yielda 시범에서 세션 기록과 3~6배 달랐다
- 단계의 시작 = 그 단계 첫 배정 시각, 끝 = 마지막 에이전트 끝 시각 (사용자 승인 대기는 빼지 않고 그대로 둔다). `/build` 처럼 직접 친 명령은 배정 칸이 `직접 호출` 로 남으니 세션 기록의 명령 시각으로 채운다
- "게이트 첫 통과" 는 `design/gate-results/log.jsonl`(실행마다 한 줄)로 센다. WAIT 는 FAIL 로 세지 않는다
- "막힌 점" 에는 **에이전트가 엉뚱하게 한 것 · 게이트가 부당하게 막은 것 · 게이트가 놓친 것**을 적는다. 하네스를 고칠 근거다
- 끝나면 이 표와 `design/05-review/retro.md` 를 하네스 채팅방에 가져온다
