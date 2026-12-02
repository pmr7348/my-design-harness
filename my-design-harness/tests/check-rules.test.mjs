import { test } from "node:test";
import assert from "node:assert/strict";
import { project, assertPass, assertFail, assertWait } from "./helpers.mjs";

const SCRIPT = "check-rules.mjs";
const MAP = "design/03-rules/seed-map.json";
const REG = "design/03-rules/custom-registry.json";
const DIR = "design/03-rules/direction.md";
const VS = "design/03-rules/visual-spec.json";
const PV = "design/05-review/preview-review.md";

/** G2 승인까지 마친 프로젝트 */
function approved() {
  const p = project();
  p.approve("G2");
  return p;
}

test("G3 PASS — G2 승인 · 2안 · SEED/Custom 매핑 · 등록부 정상", () => {
  assertPass(approved().run(SCRIPT));
});

test("G3 PASS — design-rules.md 가 draft 여도 통과 (confirmed 검사 안 함)", () => {
  const p = approved();
  assert.match(p.read("design/03-rules/design-rules.md"), /status: draft/);
  const res = p.run(SCRIPT);
  assertPass(res);
  assert.doesNotMatch(res.out, /confirmed/);
});

test("G3 WAIT — G2 승인 기록 없음", () => {
  assertWait(project().run(SCRIPT), /G2 승인 기록 없음/);
});

test("G3 FAIL — G2 승인 뒤 screens.json 이 바뀜", () => {
  const p = approved();
  p.edit("design/02-structure/screens.json", (t) => t.replace("시간을 골라 예약한다", "시간을 골라 바로 예약한다"));
  assertFail(p.run(SCRIPT), /승인 뒤 G2 산출물이 바뀜/);
});

test("G3 PASS — 다시 승인하면 마지막 기록으로 판정", () => {
  const p = approved();
  p.edit("design/02-structure/flows.md", (t) => t + "\n");
  p.approve("G2");
  assertPass(p.run(SCRIPT));
});

test("G3 FAIL — 등록 안 된 부품 (SEED 에 없는 컴포넌트)", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-detail"].default[1].component = "FancyButton";
  });
  assertFail(p.run(SCRIPT), /gym-detail\.default\.book: "FancyButton" 는 SEED\(@seed-design\/react\) 에 없는 컴포넌트/);
});

test("G3 FAIL — SEED 타입 export 를 컴포넌트로 씀", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-detail"].default[1].component = "ActionButtonProps";
  });
  assertFail(p.run(SCRIPT), /"ActionButtonProps" 는 SEED/);
});

test("G3 FAIL — 등록 안 된 Custom", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-list"].default[1].component = "TimeChips";
  });
  assertFail(p.run(SCRIPT), /Custom "TimeChips" 는 custom-registry\.json 에 등록되지 않음/);
});

test("G3 FAIL — SEED 에 없는 토큰", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-list"].error[1].tokens = ["--seed-dimension-x99"];
  });
  assertFail(p.run(SCRIPT), /토큰 --seed-dimension-x99 은 SEED 토큰 목록에 없음/);
});

// ── seed-map props ↔ 설치된 SEED 타입 정의 (fixture: ActionButton.d.ts + css/recipes) ──

test("G3 PASS — SEED 타입에 있는 prop · 허용 값", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-detail"].default[1].props = { variant: "neutralSolid", size: "large", fontWeight: "bold" };
  });
  const res = p.run(SCRIPT);
  assertPass(res);
  assert.match(res.out, /✓ seed-map props 가 설치된 SEED 타입 정의에 있음/);
  assert.doesNotMatch(res.out, /확인 불가/);
});

test("G3 FAIL — 허용 값 밖의 variant 값", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-detail"].default[1].props = { variant: "superSolid" };
  });
  assertFail(p.run(SCRIPT), /gym-detail\.default\.book: ActionButton\.variant="superSolid" — 허용 값 아님/);
});

test("G3 FAIL — 컴포넌트가 받지 않는 SEED 스타일 prop (FieldLabel textStyle 사례)", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-detail"].default[1].props = { variant: "brandSolid", textStyle: "t3Medium" };
  });
  assertFail(p.run(SCRIPT), /ActionButton 는 SEED 스타일 prop "textStyle" 를 받지 않음/);
});

test("G3 FAIL — 닫힌 Props 타입에 없는 prop", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-list"].default[0].props = { subtitle: "오늘" };
  });
  assertFail(p.run(SCRIPT), /gym-list\.default\.title: AppBar 는 prop "subtitle" 를 받지 않음/);
});

test("G3 PASS — Custom 의 props 는 대조 제외 (확인 불가로 표시)", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-list"].default[1].props = { density: "comfortable", textStyle: "t3Medium" };
  });
  const res = p.run(SCRIPT);
  assertPass(res);
  assert.match(res.out, /\? seed-map props 대조 — 확인 불가 1건/);
  assert.match(res.out, /gym-list\.default\.gym-card: Custom "GymCard" — SEED 패키지와 대조 제외/);
});

test("G3 PASS — 타입 정보가 없는 prop 은 FAIL 이 아니라 확인 불가", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-detail"].default[1].props = { variant: "brandSolid", onClick: "book()" };
    d.screens["gym-list"].loading[0].props = { radius: "16" };
  });
  const res = p.run(SCRIPT);
  assertPass(res);
  assert.match(res.out, /확인 불가 2건/);
  assert.match(res.out, /ActionButton\.onClick — SEED 타입에 없음/);
  assert.match(res.out, /Skeleton 의 Props 타입을 찾지 못함/);
});

test("G3 FAIL — 토큰 직접값", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-list"].error[1].tokens = ["16px"];
  });
  assertFail(p.run(SCRIPT), /토큰 "16px" — --seed-… CSS 변수 이름으로/);
});

test("G3 FAIL — seed-map 이 필수 상태를 빠뜨림", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    delete d.screens["gym-list"].empty;
  });
  assertFail(p.run(SCRIPT), /gym-list\.empty: 매핑 없음/);
});

test("G3 FAIL — seed-map 에 제외한 상태 키", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-detail"].empty = [{ element: "title", kind: "seed", component: "AppBar" }];
  });
  assertFail(p.run(SCRIPT), /gym-detail\.empty: 필수 상태가 아님/);
});

test("G3 FAIL — Custom 등록부에 대체 불가 이유 없음", () => {
  const p = approved();
  p.editJson(REG, (d) => {
    d.components[0].reason = "";
  });
  assertFail(p.run(SCRIPT), /GymCard: SEED 로 대체할 수 없는 이유\(reason\) 없음/);
});

test("G3 FAIL — Custom 이 SEED 밖 토큰 사용", () => {
  const p = approved();
  p.editJson(REG, (d) => {
    d.components[0].tokens = ["--my-card-radius"];
  });
  assertFail(p.run(SCRIPT), /GymCard: 토큰 "--my-card-radius"/);
});

test("G3 FAIL — direction.md 에 1안뿐", () => {
  const p = approved();
  p.edit(DIR, (t) => t.replace(/^\| B .*\n/m, ""));
  assertFail(p.run(SCRIPT), /안이 1개 — 2안 필요/);
});

test("G3 FAIL — 안의 코드 경로가 없음", () => {
  const p = approved();
  p.remove("src/preview/b");
  assertFail(p.run(SCRIPT), /B안: 코드 경로 src\/preview\/b 가 없음/);
});

test("G3 FAIL — 선택 이유 비어 있음", () => {
  const p = approved();
  p.edit(DIR, (t) => t.replace(/- 선택 이유: .*/, "- 선택 이유: {사용자 결정 후 채움}"));
  assertFail(p.run(SCRIPT), /선택 이유: 비어 있음/);
});

test("G3 FAIL — SEED 패키지 미설치", () => {
  const p = approved();
  p.remove("node_modules/@seed-design/react");
  assertFail(p.run(SCRIPT), /@seed-design\/react\/lib\/index\.d\.ts 없음/);
});

// ── --draft (사용자 선택 전) ──

test("G3 --draft PASS — 선택 · 선택 이유 · 시안 검수가 비어 있어도 '보류'로 통과", () => {
  const p = approved();
  p.edit(DIR, (t) => t.replace(/- 선택: .*/, "- 선택: 미정").replace(/- 선택 이유: .*/, "- 선택 이유: {사용자 결정 후 채움}"));
  p.remove(PV);
  const res = p.run(SCRIPT, ["--draft"]);
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /⏸ direction\.md 선택 · 선택 이유 — 보류/);
  assert.match(res.out, /⏸ preview-review\.md 미해결 Critical\/Major 0 — 보류/);
  assert.match(res.out, /(\d+)\/\1 통과 · 보류 3 — PASS/);
});

test("G3 FAIL — --draft 없이 선택 미정이면 FAIL", () => {
  const p = approved();
  p.edit(DIR, (t) => t.replace(/- 선택: .*/, "- 선택: 미정"));
  assertFail(p.run(SCRIPT), /선택: 비어 있거나 미정/);
});

test("G3 --draft FAIL — 선택 밖 항목은 같은 판정 (등록 안 된 Custom)", () => {
  const p = approved();
  p.editJson(MAP, (d) => {
    d.screens["gym-list"].default[1].component = "TimeChips";
  });
  const res = p.run(SCRIPT, ["--draft"]);
  assertFail(res, /Custom "TimeChips" 는 custom-registry\.json 에 등록되지 않음/);
  assert.match(res.out, /보류 3 — FAIL/);
});

test("G3 --draft FAIL — 2안 · 코드 경로는 그대로 판정", () => {
  const p = approved();
  p.remove("src/preview/b");
  assertFail(p.run(SCRIPT, ["--draft"]), /B안: 코드 경로 src\/preview\/b 가 없음/);
});

test("G3 --draft WAIT — G2 승인 기록 없음", () => {
  assertWait(project().run(SCRIPT, ["--draft"]), /G2 승인 기록 없음/);
});

// ── visual-spec.json (guides/ui-detail.md §4) ──

test("G3 WAIT — visual-spec.json 없음", () => {
  const p = approved();
  p.remove(VS);
  assertWait(p.run(SCRIPT), /visual-spec\.json 없음 — rules-builder\(\/rules\) 전/);
});

test("G3 FAIL — visual-spec 이 화면을 빠뜨림", () => {
  const p = approved();
  p.editJson(VS, (d) => {
    delete d.screens["gym-detail"];
  });
  assertFail(p.run(SCRIPT), /gym-detail: 화면 없음/);
});

test("G3 FAIL — visual-spec 에 screens.json 에 없는 화면", () => {
  const p = approved();
  p.editJson(VS, (d) => {
    d.screens["gym-map"] = { components: {} };
  });
  assertFail(p.run(SCRIPT), /gym-map: screens\.json 에 없는 화면/);
});

test("G3 FAIL — visual-spec 결정에 source 없음", () => {
  const p = approved();
  p.editJson(VS, (d) => {
    delete d.screens["gym-list"].section.between.source;
  });
  assertFail(p.run(SCRIPT), /gym-list\.section\.between: source 없음/);
});

test("G3 FAIL — visual-spec 부품 위계 결정에 source 없음", () => {
  const p = approved();
  p.editJson(VS, (d) => {
    d.screens["gym-list"].components.GymCard.hierarchy["1"].source = "";
  });
  assertFail(p.run(SCRIPT), /gym-list\.components\.GymCard\.hierarchy\.1: source 없음/);
});

test("G3 FAIL — visual-spec source 가 정해진 출처가 아님", () => {
  const p = approved();
  p.editJson(VS, (d) => {
    d.screens["gym-detail"].alignment.left.source = "감";
  });
  assertFail(p.run(SCRIPT), /gym-detail\.alignment\.left: source "감" — prd · ds-spec/);
});

test("G3 FAIL — visual-spec 이 카탈로그에 없는 ui-detail 룰 ID 를 댐", () => {
  const p = approved();
  p.editJson(VS, (d) => {
    d.screens["gym-list"].section.between.source = "ui-detail:Z";
  });
  assertFail(p.run(SCRIPT), /source "ui-detail:Z" — ui-detail 카탈로그에 없는 룰 ID/);
});

test("G3 FAIL — SEED 부품에 hierarchy (내부 덮어쓰기)", () => {
  const p = approved();
  p.editJson(VS, (d) => {
    d.screens["gym-detail"].components.ActionButton.hierarchy = { 1: { slot: "label", value: "--seed-color-fg-neutral", source: "ui-detail:A" } };
  });
  assertFail(p.run(SCRIPT), /gym-detail\.components\.ActionButton: SEED 부품에 hierarchy/);
});

test("G3 FAIL — SEED 부품에 spacing (내부 덮어쓰기)", () => {
  const p = approved();
  p.editJson(VS, (d) => {
    d.screens["gym-list"].components.AppBar.spacing = { inner: { value: "--seed-dimension-x4", source: "ui-detail:B" } };
  });
  assertFail(p.run(SCRIPT), /gym-list\.components\.AppBar: SEED 부품에 spacing/);
});

test("G3 --draft FAIL — visual-spec 항목은 --draft 에서도 판정", () => {
  const p = approved();
  p.editJson(VS, (d) => {
    delete d.screens["gym-detail"];
  });
  assertFail(p.run(SCRIPT, ["--draft"]), /gym-detail: 화면 없음/);
});

// ── preview-review.md (ux-auditor preview 모드) ──

test("G3 WAIT — preview-review.md 없음 (시안 검수 전)", () => {
  const p = approved();
  p.remove(PV);
  assertWait(p.run(SCRIPT), /preview-review\.md 없음 — ux-auditor 시안 검수\(\/audit preview\) 전/);
});

test("G3 FAIL — preview-review 에 미해결 Major", () => {
  const p = approved();
  p.edit(PV, (t) => t.replace(/(\| pv-01 .*\| )resolved \|/, "$1open |"));
  assertFail(p.run(SCRIPT), /pv-01: Major 이 open/);
});

test("G3 FAIL — preview-review 에 미해결 Critical", () => {
  const p = approved();
  p.edit(PV, (t) => t.replace("| pv-02 | b.gym-detail | Minor |", "| pv-02 | b.gym-detail | Critical |"));
  assertFail(p.run(SCRIPT), /pv-02: Critical 이 open/);
});

test("G3 PASS — preview-review 의 미해결 Minor 는 막지 않음", () => {
  const p = approved();
  assert.match(p.read(PV), /\| pv-02 .*Minor.*\| open \|/);
  assertPass(p.run(SCRIPT));
});

test("G3 --draft PASS — preview-review 에 미해결 Major 가 있어도 보류", () => {
  const p = approved();
  p.edit(PV, (t) => t.replace(/(\| pv-01 .*\| )resolved \|/, "$1open |"));
  const res = p.run(SCRIPT, ["--draft"]);
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /⏸ preview-review\.md 미해결 Critical\/Major 0 — 보류/);
});

// ── 시안 해시 (preview-review.md 가 현재 시안을 검수했는지) ──

test("G3 FAIL — preview-review 에 시안 해시 줄 없음", () => {
  const p = approved();
  p.edit(PV, (t) => t.replace(/^- 시안 해시: .*\n/m, ""));
  assertFail(p.run(SCRIPT), /`- 시안 해시: sha256:…` 줄 없음/);
});

test("G3 FAIL — 시안 검수 뒤 시안 코드가 바뀜", () => {
  const p = approved();
  p.edit("src/preview/a/Preview.tsx", (t) => t + "\n");
  assertFail(p.run(SCRIPT), /검수한 시안 sha256:[0-9a-f]+… ≠ 현재 sha256:[0-9a-f]+… — 시안이 바뀜: capture --preview → \/audit preview 다시/);
});

test("G3 PASS — 시안 밖 코드(src/)가 바뀌어도 시안 해시는 그대로", () => {
  const p = approved();
  p.edit("src/App.tsx", (t) => t + "\n");
  assertPass(p.run(SCRIPT));
});

test("G3 --draft PASS — 시안이 바뀌어도 시안 해시는 보류", () => {
  const p = approved();
  p.edit("src/preview/a/Preview.tsx", (t) => t + "\n");
  const res = p.run(SCRIPT, ["--draft"]);
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /⏸ preview-review\.md 가 현재 시안을 검수함 \(시안 해시\) — 보류/);
});
