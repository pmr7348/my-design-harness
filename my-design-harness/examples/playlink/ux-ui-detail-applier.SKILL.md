# ux-ui-detail-applier — UX/UI 디테일 룰 적용 스킬

> 사용자 확인이 끝난 컴포넌트 목록(B4)과 화면 유형을 입력받아, 정보 위계·간격·정렬·상태 분기 같은 디테일 룰을 시각 사양(visual-spec.json)으로 산출하는 스킬.
> ui-generator-agent의 워크플로우 B에서 B4 직후, B5 코드 생성 직전(B4.5 단계)에 호출된다.

---

## 1. 역할

이 스킬은 **검증된 UX/UI 디테일 룰 카탈로그**를 기반으로,
B4에서 확정된 컴포넌트 목록에 대해 다음을 결정한다.

- 정보 위계(텍스트 1~3순위) 매핑
- 카드 내부 간격 / 섹션 간격 / 좌우 padding
- 정렬 기준선
- 데이터 의존 컴포넌트의 4분기 상태(Default/Loading/Empty/Error)

**핵심 원칙:**
- 검증된 룰만 등록한다. 추측·임의 적용은 금지한다.
- 결정 결과는 `visual-spec.json`에 명시적으로 기록한다.
- 룰 카탈로그 외의 결정이 필요하면 사용자에게 확인 후 진행한다.
- **DS/Custom 재사용 컴포넌트의 내부 시각 디테일은 덮어쓰지 않는다.** 스킬 룰 카탈로그는 컴포넌트 종류에 따라 적용 범위가 다르다 (섹션 1.5 참조).

---

## 1.5 컴포넌트 종류별 적용 범위 (v2 신규)

이 스킬은 B4에서 확정된 각 컴포넌트의 **출처 레이블**을 기준으로 적용 범위를 다르게 결정한다.
컴포넌트 자체 스펙(.json)을 가진 항목은 내부 디테일을 덮어쓰지 않는다.

### A. [DS 컴포넌트] 사용 시

- **컴포넌트 내부 시각 디테일**(typography, color, sizes, spacing 등)은 해당 .json 스펙을 따른다 (예: `output/components/action/button.json`, `output/components/card/card.json`).
- 스킬 룰 카탈로그(A·B)는 **컴포넌트 내부에 적용하지 않는다.** (덮어쓰기 금지)
- 스킬 적용 범위: **컴포넌트 외부**(섹션 간격 C, 정렬 기준선 D)만.
- visual-spec.json 출력에서 `componentType: "ds"`로 기록하고, `internalDetails.source: "ds-spec"` + `reference` 경로를 명시.

### B. [Custom - 신규생성] 시

- 스킬 룰 카탈로그 **모두 적용** (A·B·C·D·E).
- 정보 위계 / 색상 강도 / 내부 간격을 카탈로그 룰로 자동 결정.
- visual-spec.json 출력에서 `componentType: "custom-new"`로 기록하고, 각 필드에 `source: "skill-catalog"`을 명시.

### C. [Custom - 재사용] 시

- 기존 Custom .json 또는 `/output/ds/custom/[Name].md` 스펙을 따른다.
- 스킬은 컴포넌트 내부에 적용하지 않는다.
- 스킬 적용 범위: **외부만** (DS 컴포넌트와 동일 처리).
- visual-spec.json 출력에서 `componentType: "custom-reuse"`로 기록하고, `internalDetails.source: "custom-spec"` + `reference` 경로를 명시.

### D. [인라인] 처리 시

- Custom DS에 등록되지 않는 1회용 컴포넌트.
- 스킬 룰 카탈로그 **모두 적용** (Custom 신규생성과 동일).
- visual-spec.json 출력에서 `componentType: "inline"`으로 기록하고, 각 필드에 `source: "skill-catalog"`을 명시.

### 적용 범위 요약 표

| componentType | 내부 디테일 적용 | 외부(C·D) 적용 | source 값 |
|---------------|---------------|--------------|----------|
| `ds` | ✗ (.json 스펙 따름) | ✓ | `ds-spec` |
| `custom-reuse` | ✗ (기존 스펙 따름) | ✓ | `custom-spec` |
| `custom-new` | ✓ (스킬 룰 적용) | ✓ | `skill-catalog` |
| `inline` | ✓ (스킬 룰 적용) | ✓ | `skill-catalog` |

---

## 2. 호출 시점 및 입력/출력

### 호출 시점

```
ui-generator-agent 워크플로우 B
  [B4] 사용자 확인 완료
       │
       ▼
  [B4.5] ux-ui-detail-applier ← 이 스킬 (visual-spec.json 산출)
       │
       ▼
  [B5] ui-code-generator (visual-spec.json을 입력으로 코드 생성)
```

### 입력

| 항목 | 형식 | 출처 |
|------|------|------|
| 화면 이름 | string (예: `JobListScreen`) | B1 화면 분석 결과 |
| 화면 유형 | enum: `list` / `detail` / `form` / `landing` / `dashboard` | B1 화면 분석 결과 |
| 컴포넌트 목록 | 배열 (각 항목: name, **label**, variant, role) | B4 사용자 확인 결과 |
| 로드된 DS JSON 목록 | 배열 | B1 로드 결과 (참고용) |

> **`label` 필드는 필수.** B2 4단계 매칭에서 결정된 출처 레이블 (`[DS 컴포넌트]` / `[Custom - 재사용]` / `[Custom - 신규생성]` / `[인라인]`) 을 그대로 받아, visual-spec.json의 `componentType`에 매핑한다. 매핑 규칙은 섹션 1.5 참조.

| B2 출처 레이블 | visual-spec.componentType |
|---------------|--------------------------|
| `[DS 컴포넌트]` | `ds` |
| `[Custom - 재사용]` | `custom-reuse` |
| `[Custom - 신규생성]` | `custom-new` |
| `[인라인]` | `inline` |

### 출력

```
/output/ui/[project-name]/visual-spec.json
```

---

## 2.5 충돌 시 우선순위 (v2 신규)

여러 결정 출처가 같은 속성에 다른 값을 지정할 때, 아래 순위로 해결한다.
**상위 출처가 지정된 경우 하위 출처는 적용하지 않는다.**

### A. 컴포넌트 내부 (typography, color, sizes, internal-spacing)

```
1. PRD 명시 사항                      (source: "prd")
2. DS/Custom 컴포넌트 자체 .json 스펙   (source: "ds-spec" / "custom-spec")
3. 스킬 룰 카탈로그                    (source: "skill-catalog")
   ※ componentType이 "custom-new" 또는 "inline"인 경우만 적용
4. LLM 추론                           (source: "llm-inferred")
```

> **`ds` / `custom-reuse` 타입은 3단계(스킬 룰)를 건너뛴다.** 즉, 내부 디테일은 PRD → 자체 스펙 → LLM 추론 순으로만 결정된다.

### B. 화면 레벨 (섹션 간격, 정렬 기준선, 좌우 padding)

```
1. PRD 명시 사항       (source: "prd")
2. 스킬 룰 카탈로그     (source: "skill-catalog")
3. LLM 추론            (source: "llm-inferred")
```

> 화면 레벨은 컴포넌트 .json의 영향을 받지 않으므로 모든 컴포넌트 종류에서 동일하게 적용된다.

### `source` 필드 가능 값

visual-spec.json의 모든 결정 필드는 `source` 필드를 명시해야 한다.

| `source` 값 | 의미 |
|------------|------|
| `prd` | PRD 또는 사용자 요청에서 명시적으로 지정 |
| `ds-spec` | DS 컴포넌트 .json 스펙에서 가져옴 (예: `output/components/action/button.json`) |
| `custom-spec` | Custom DS 스펙(.md 또는 인덱스 .json)에서 가져옴 |
| `skill-catalog` | 본 스킬의 룰 카탈로그(섹션 3) 적용 |
| `llm-inferred` | 위 모두 부재 시 LLM 추론. 마지막 옵션 |

---

## 3. 룰 카탈로그 (검증 상태별 분류)

검증 상태 표기는 다음과 같다:

- ✅ **검증 완료** — 실제 화면에서 2회 이상 적용 후 결과가 의도와 일치
- ⚠️ **부분 검증** — 1회 적용. 추가 검증 시 보완 필요할 수 있음
- 🔍 **룰만 정의** — 카탈로그에 등록되었으나 실제 적용 사례 없음

### A. 정보 위계 룰 ✅

화면 내 텍스트 콘텐츠의 시각적 우선순위를 결정한다.

| 순위 | 타이포그래피 | 색상 | 용도 예시 |
|------|------------|-----|---------|
| 1순위 | `body-1-normal-bold` | `--wanted-color-semantic-label-strong` | 카드 제목, 사용자 이름, 페이지 헤딩 |
| 2순위 | `body-2-normal-bold` | `--wanted-color-semantic-label-normal` | 가격, 직무, 부제 |
| 3순위 | `caption-1-medium` | `--wanted-color-semantic-label-alternative` | 메타 정보, 평점, 부가 설명 |

**적용 규칙:**

- 한 카드/아이템 내에 1순위는 **1개**만 둔다.
- 1순위가 없으면 2순위가 시각적 헤더 역할을 한다.
- 3순위는 보조 정보 전용. 단독으로 의미를 전달해야 하는 텍스트에는 사용하지 않는다.

**적용 대상 컴포넌트:** ListCard, Card, ListCell, JobCard, ReviewCard, ProductCard

---

### B. 카드 내부 간격 룰 ✅

카드형 컴포넌트 내부의 요소 간 수직 간격(gap)을 표준화한다.

| 위치 | 간격 토큰 | 값 |
|------|---------|-----|
| 썸네일 ↔ 메타 영역 | `--wanted-spacing-8` | 8px |
| 메타 ↔ 제목 | `--wanted-spacing-4` | 4px |
| 제목 ↔ 가격 | `--wanted-spacing-8` | 8px |
| 가격 ↔ 평점 | `--wanted-spacing-4` | 4px |

**적용 규칙:**

- 위 구조에 없는 슬롯이 있으면 가까운 의미 슬롯의 간격을 따른다.
- 가격이 없는 카드는 "제목 ↔ 다음 정보 = `spacing-4`"를 기본으로 한다.
- 카드 외부 padding은 D 섹션의 좌우 padding 룰을 따른다.

---

### C. 섹션 간격 룰 ✅

화면 내 섹션 간의 수직 분리와 좌우 마진을 표준화한다.

| 위치 | 간격 토큰 | 값 |
|------|---------|-----|
| 섹션 ↔ 섹션 (수직) | `--wanted-spacing-48` | 48px |
| 섹션 헤더 ↔ 콘텐츠 | `--wanted-spacing-12` | 12px |
| 좌우 padding (모바일) | `--wanted-spacing-margin-platform` | 플랫폼 표준 |

**적용 규칙:**

- 섹션 간격 48은 디자이너 기본값이다. 의도적으로 다른 값이 필요하면 visual-spec에 사유 명시.
- 섹션 헤더가 없는 섹션은 "이전 섹션 끝 ↔ 다음 섹션 시작"에만 48 적용.
- 좌우 padding은 화면 최상위 컨테이너에서 단일 값으로 선언한다.

---

### D. 정렬 기준선 룰 ✅

```
모든 섹션의 좌측 정렬: spacing-margin-platform (단일 기준선)
```

**적용 규칙:**

- 화면 내 모든 섹션의 좌측 시작점은 동일해야 한다.
- 섹션별로 좌측 padding을 다르게 주지 않는다.
- horizontal scroll 영역의 첫 아이템도 동일 기준선에서 시작한다.
- 캐러셀/배너처럼 화면 끝까지 차야 하는 풀블리드(full-bleed) 섹션은 예외이며, visual-spec에 `full-bleed: true` 표기.

---

### E. 4분기 상태 룰 🔍

데이터에 의존하는 컴포넌트는 4가지 상태를 모두 정의한다.

| 상태 | 정의 |
|------|------|
| Default | 정상 데이터가 있는 상태 |
| Loading | 데이터 페치 중. Skeleton 또는 Spinner |
| Empty | 데이터가 0건. 안내 메시지 + 액션 |
| Error | 데이터 페치 실패. 재시도 액션 포함 |

**적용 대상 분류:**

- **데이터 의존 컴포넌트**: List, Card 그리드, Search 결과, Feed, Dashboard 위젯
   → 4분기 모두 정의 필수
- **정적 컴포넌트**: Button, Input, 헤더, 푸터, 정적 텍스트
   → Default만 정의

**현재 상태:** 룰만 정의됨. 실제 적용 사례 누적 후 ✅로 승격 예정.

---

## 4. 룰 추가 가이드

### 신규 룰 등록 기준

다음 두 조건을 **모두** 충족할 때만 카탈로그에 추가한다.

1. 동일 패턴이 **2회 이상** 서로 다른 화면 또는 컴포넌트에서 발견됨
2. 룰의 출처(어느 화면, 어느 컴포넌트)와 적용 결과가 명확함

### 추가 시 필수 기재 항목

```markdown
### [섹션 알파벳]. [룰 이름] [✅/⚠️/🔍]

[룰 설명]

| ... | ... |

**적용 규칙:** ...

**출처:**
  · [화면명] / [컴포넌트명]
  · [발견 일자]
**검증 상태:** ✅ 검증 완료 (N회 적용)
```

### 검증 상태 승격 규칙

```
🔍 룰만 정의 → ⚠️ 부분 검증 (1회 적용)
⚠️ 부분 검증 → ✅ 검증 완료 (2회 이상 적용 + 의도 일치 확인)
```

**금지:**

- 검증되지 않은 추측을 ✅로 등록하는 행위
- 1회 적용된 룰을 즉시 ✅로 승격하는 행위
- 룰 카탈로그를 거치지 않고 visual-spec에 임의 디테일을 작성하는 행위

---

## 5. 처리 흐름

```
[1단계] 입력 확인
  → 화면 이름, 화면 유형, 컴포넌트 목록 수신
  → 컴포넌트 목록이 비어있으면 에스컬레이션

[2단계] 룰 매핑
  → 각 컴포넌트에 대해:
    · componentType 결정 (출처 레이블 → 섹션 1.5 매핑)
    · ds / custom-reuse:
        - 내부 디테일 룰(A·B) **건너뛰고** internalDetails만 작성
        - states(E) 적용 필요 시 작성
    · custom-new / inline:
        - 정보 위계 (A) — 텍스트 슬롯이 있는 컴포넌트만
        - 카드 내부 간격 (B) — 카드형 컴포넌트만
        - 4분기 상태 (E) — 데이터 의존 컴포넌트만
        - 각 결정 필드에 source 명시
  → 화면 전체에 대해 (모든 componentType에서 동일):
    · 섹션 간격 (C)
    · 정렬 기준선 (D)
    · 각 결정 필드에 source 명시

[3단계] visual-spec.json 작성
  → 섹션 6의 스키마에 따라 작성
  → 룰이 적용되지 않는 항목은 생략 (null·undefined로 명시 X)

[4단계] 사용자 확인 (선택)
  → 룰 카탈로그 외의 결정이 1개 이상 포함되면:
    · "다음 디테일은 카탈로그에 없는 결정입니다. 진행해도 될까요?"
    · 사용자 응답 후 진행
  → 모두 카탈로그 룰 적용이면 사용자 확인 생략

[5단계] 파일 저장
  → /output/ui/[project-name]/visual-spec.json
  → ui-generator-agent에 결과 전달
```

---

## 6. visual-spec.json 스키마 (v2 — componentType + source 필수)

각 결정 필드에는 결정 출처를 추적할 수 있도록 **`source` 필드를 반드시 명시**하고, 컴포넌트마다 **`componentType`**(섹션 1.5 참조)을 명시한다.

### 6-1. 전체 예시 (혼합 케이스)

```json
{
  "schemaVersion": "v2",
  "screen": "JobListScreen",
  "screenType": "list",
  "generatedAt": "YYYY-MM-DD",
  "rulesApplied": ["C", "D", "E"],

  "components": {
    "Button": {
      "componentType": "ds",
      "internalDetails": {
        "source": "ds-spec",
        "reference": "output/components/action/button.json"
      }
    },

    "ListCard": {
      "componentType": "ds",
      "internalDetails": {
        "source": "ds-spec",
        "reference": "output/components/card/list-card.json"
      },
      "states": {
        "value": ["Default", "Loading", "Empty", "Error"],
        "source": "skill-catalog"
      }
    },

    "HeroBanner": {
      "componentType": "custom-new",
      "hierarchy": {
        "1": {
          "slot": "headline",
          "typography": "body-1-normal-bold",
          "color": "--wanted-color-semantic-label-strong",
          "source": "skill-catalog"
        },
        "2": {
          "slot": "subhead",
          "typography": "body-2-normal-bold",
          "color": "--wanted-color-semantic-label-normal",
          "source": "skill-catalog"
        }
      },
      "spacing": {
        "headline-to-subhead": {
          "value": "--wanted-spacing-4",
          "source": "skill-catalog"
        }
      }
    },

    "ReviewCard": {
      "componentType": "custom-reuse",
      "internalDetails": {
        "source": "custom-spec",
        "reference": "output/ds/custom/ReviewCard.md"
      },
      "states": {
        "value": ["Default", "Loading", "Empty"],
        "source": "skill-catalog"
      }
    }
  },

  "section": {
    "spacing-between": {
      "value": "--wanted-spacing-48",
      "source": "skill-catalog"
    },
    "spacing-header-to-content": {
      "value": "--wanted-spacing-12",
      "source": "skill-catalog"
    },
    "side-padding": {
      "value": "--wanted-spacing-margin-platform",
      "source": "skill-catalog"
    }
  },

  "alignment": {
    "left-baseline": {
      "value": "--wanted-spacing-margin-platform",
      "source": "skill-catalog"
    },
    "exceptions": []
  },

  "uncatalogedDecisions": []
}
```

### 6-2. 필드 설명

| 필드 | 타입 | 설명 |
|------|------|------|
| `schemaVersion` | string | 스키마 버전. v2부터 `componentType` + `source` 필수 |
| `screen` | string | 화면 이름 (B1에서 결정된 값) |
| `screenType` | enum | `list` / `detail` / `form` / `landing` / `dashboard` |
| `generatedAt` | YYYY-MM-DD | 생성 일자 |
| `rulesApplied` | string[] | 적용된 룰 섹션 알파벳 (A~E 중 본 화면에 실제 사용된 것만) |
| `components` | object | 컴포넌트별 디테일 룰 매핑 |
| `components.[name].componentType` | enum | `ds` / `custom-reuse` / `custom-new` / `inline` (섹션 1.5) |
| `components.[name].internalDetails` | object | `componentType`이 `ds`/`custom-reuse`인 경우만. `source` + `reference`로 자체 스펙 출처 명시 |
| `components.[name].hierarchy` | object | 정보 위계 (`custom-new`/`inline`만 작성). 각 순위 항목에 `source` 필수 |
| `components.[name].spacing` | object | 카드 내부 간격 (`custom-new`/`inline`만 작성). 각 항목 `{value, source}` |
| `components.[name].states` | object | 4분기 상태. `{value: string[], source: "skill-catalog"}` (모든 componentType에서 적용 가능, 외부 동작 결정) |
| `section.*` | object | 화면 레벨 섹션 간격 토큰. 각 항목 `{value, source}` |
| `alignment.left-baseline` | object | 좌측 기준선 토큰 `{value, source}` |
| `alignment.exceptions` | array | 풀블리드 등 예외 섹션 목록 |
| `uncatalogedDecisions` | array | 카탈로그 외 결정 (사용자 확인 받은 항목) |

### 6-3. componentType별 작성 규칙

| componentType | 필수 필드 | 작성 금지 필드 |
|---------------|---------|--------------|
| `ds` | `internalDetails`(`ds-spec` 참조) | `hierarchy`, `spacing` (내부 디테일 덮어쓰기 금지) |
| `custom-reuse` | `internalDetails`(`custom-spec` 참조) | `hierarchy`, `spacing` (내부 디테일 덮어쓰기 금지) |
| `custom-new` | `hierarchy` 또는 `spacing` 중 1개 이상 | `internalDetails` (자체 스펙 없음) |
| `inline` | `hierarchy` 또는 `spacing` 중 1개 이상 | `internalDetails` (자체 스펙 없음) |

> `states` 필드는 모든 componentType에서 작성 가능 (데이터 의존 컴포넌트의 외부 동작 분기를 결정하므로 내부 디테일 덮어쓰기에 해당하지 않음).

---

## 7. 컴포넌트 분류 매핑 (참고)

룰 적용 시 컴포넌트가 어느 분류에 속하는지 판단하는 기준이다.

| 분류 | 적용 룰 | 컴포넌트 예시 |
|------|--------|------------|
| 카드형 (텍스트 슬롯 + 그룹 컨테이너) | A·B·E | ListCard, Card, JobCard, ReviewCard |
| 셀형 (단일 라인 + 메타) | A·E | ListCell, MenuItem |
| 데이터 컬렉션 (그리드/리스트) | C·D·E | JobList, ProductGrid, Feed |
| 정적 UI | (적용 룰 없음) | Button, Input, Header, Footer, Tab |

**판단 기준:**

- 텍스트 슬롯이 1개 이하면 정보 위계(A) 미적용
- 그룹 컨테이너가 아니면 카드 내부 간격(B) 미적용
- props에서 데이터 배열을 받으면 데이터 의존 → 4분기 상태(E) 적용

---

## 8. 절대 금지 동작

| # | 금지 동작 | 사유 |
|---|---------|------|
| 1 | 검증되지 않은 룰을 ✅로 카탈로그에 등록 | 룰의 신뢰도 훼손 |
| 2 | 카탈로그를 거치지 않은 디테일을 visual-spec에 작성 | uncataloged면 명시 + 사용자 확인 필요 |
| 3 | 1회 적용된 룰을 즉시 ✅로 승격 | 2회 이상 누적 필요 |
| 4 | 정적 컴포넌트에 4분기 상태(E) 강제 적용 | 데이터 의존 컴포넌트에만 적용 |
| 5 | visual-spec.json을 ui-code-generator가 참조하지 않는 위치에 저장 | 반드시 `/output/ui/[project-name]/visual-spec.json` 경로 |
| 6 | hardcoded 값으로 spacing 작성 | 모든 spacing 값은 `--wanted-*` 토큰 표기 |
| 7 | **`ds` / `custom-reuse` 컴포넌트의 내부 디테일(hierarchy/spacing)을 visual-spec에 작성** | 자체 .json 스펙 덮어쓰기 금지 (섹션 1.5·6-3) |
| 8 | **결정 필드에 `source` 누락** | v2 스키마에서 모든 결정 필드는 source 필수 |
| 9 | **컴포넌트에 `componentType` 누락** | B2 출처 레이블이 결정되어 있어야 적용 범위가 결정됨 |
| 10 | **PRD 또는 자체 .json 스펙 값을 스킬 카탈로그 값으로 덮어쓰기** | 충돌 시 우선순위 룰(섹션 2.5) 위반 |

---

## 8.5 자기 검증 룰 (v2 신규)

스킬 실행 종료 직전, 작성된 visual-spec.json에 대해 다음을 자기 검증한다.

```
✅ 모든 components.[name]에 componentType 필드가 있다
✅ componentType이 "ds" 또는 "custom-reuse"인 컴포넌트는 hierarchy / spacing 필드가 없다
   (내부 디테일이 스킬에 의해 변경되지 않음을 확인)
✅ componentType이 "ds" 또는 "custom-reuse"인 컴포넌트는 internalDetails.source / reference가 있다
✅ componentType이 "custom-new" 또는 "inline"인 컴포넌트의 hierarchy / spacing 필드 각 항목에 source가 있다
   (스킬 룰을 정확히 따랐음을 확인)
✅ section.* 및 alignment.left-baseline의 각 항목에 {value, source} 구조가 있다
✅ source 값이 enum(`prd` / `ds-spec` / `custom-spec` / `skill-catalog` / `llm-inferred`) 중 하나다
✅ 화면 레벨 spec이 PRD/스킬 우선순위(섹션 2.5.B)대로 결정됐다
   (PRD가 있으면 source: "prd", 없으면 "skill-catalog", 그래도 없으면 "llm-inferred")
```

**위반 발견 시:**

- 자기 검증에서 ✅를 통과하지 못하면 visual-spec.json을 수정 후 재검증한다.
- 2회 재시도 후에도 미통과면 9-4 에스컬레이션을 발동한다.

---

## 9. 에스컬레이션 규칙

### 9-1. 입력 컴포넌트 목록 비어있음

```
B4.5 ux-ui-detail-applier 진입 시 컴포넌트 목록이 비어있습니다.

원인 가능성:
  · B4 사용자 확인이 완료되지 않았음
  · 컴포넌트 목록 전달 누락

대안 옵션:
  A. ui-generator-agent의 B3 단계로 복귀하여 제안 재출력
  B. 사용자에게 화면 요청 재확인

어떻게 진행할까요?
```

### 9-2. 카탈로그 외 결정이 필요한 경우

```
다음 디테일은 룰 카탈로그에 없는 결정입니다.

  · [컴포넌트명].[속성]: [제안 값]
    이유: [현재 상황 설명]

대안 옵션:
  A. 제안 값으로 진행 (uncatalogedDecisions에 기록)
  B. 사용자가 직접 값 지정
  C. 가장 가까운 룰로 대체

어떻게 진행할까요?
```

### 9-3. 룰 충돌

동일 컴포넌트에 두 룰이 충돌하는 값을 제시하는 경우:

```
[컴포넌트명]에 적용할 룰이 충돌합니다.
  · 룰 [X]: [값1]
  · 룰 [Y]: [값2]

대안 옵션:
  A. 우선순위 높은 룰 채택 (사용자 지정)
  B. 두 값의 중간값 사용 (사유 주석)
  C. 이번 화면에서 새 룰을 정의 (카탈로그 등록 검토)

어떻게 진행할까요?
```

> 우선순위 룰(섹션 2.5)이 적용 가능한 경우 자동 해결한다. 사용자 확인 없이 우선순위 위반을 강행하지 않는다.

### 9-4. componentType 누락 / 자기 검증 실패 (v2 신규)

```
visual-spec.json의 자기 검증(섹션 8.5)에 실패했습니다.

위반 항목:
  · [컴포넌트명]: [구체적 위반 내용]
    예) "ds" 타입에 hierarchy 필드가 작성됨 (내부 디테일 덮어쓰기)
    예) section.spacing-between에 source 필드 누락

원인 가능성:
  · B2 4단계 매칭 결과의 출처 레이블이 누락됨
  · 룰 매핑 시 componentType별 분기를 적용하지 않음

대안 옵션:
  A. ui-generator-agent의 B3 단계로 복귀하여 출처 레이블 재확인
  B. 위반 필드를 자동 수정 후 재검증
  C. 사용자에게 직접 결정 위임

어떻게 진행할까요?
```

---

## 10. 실행 흐름 요약

```
[입력]
  ├── 화면 이름 + 화면 유형
  ├── B4 확인된 컴포넌트 목록
  └── 로드된 DS JSON 목록

[처리]
  [1] 입력 검증
  [2] 컴포넌트별 룰 매핑 (A·B·E)
  [3] 화면 전체 룰 매핑 (C·D)
  [4] 카탈로그 외 결정 있으면 사용자 확인
  [5] visual-spec.json 작성

[출력]
  └── /output/ui/[project-name]/visual-spec.json
      → ui-code-generator의 B5 입력으로 사용
```

---

## 11. 변경 이력

| 일자 | 버전 | 변경 내용 |
|------|------|---------|
| 2026-05-02 | v1 | 신설. A~D 검증 룰 등록, E 룰 정의 |
| 2026-05-02 | v2 | 컴포넌트 종류별 적용 범위 명문화 (§1.5). 충돌 시 우선순위 룰 추가 (§2.5). visual-spec.json 스키마 갱신 — 모든 결정 필드에 `componentType` + `source` 필수 (§6). 자기 검증 룰 추가 (§8.5). DS/Custom 재사용 컴포넌트의 내부 디테일 덮어쓰기 금지 명시 |
