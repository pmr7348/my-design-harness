import { test } from "node:test";
import assert from "node:assert/strict";
import { project, assertPass, assertFail, OVERLAYS } from "./helpers.mjs";

// 겹침 화면 (시트 · 다이얼로그 · 토스트) — screens.json 필수 상태의 overlays (선택)
// 계약(check-contract) → 캡처 지시(check-coverage) → 캡처 · 검수 대조(check-review). capture 는 capture.test.mjs
const SCREENS = "design/02-structure/screens.json";
const ROUTES = "design/04-build/routes.json";
const REVIEW = "design/05-review/review.json";
const INDEX = "design/04-build/captures/index.json";
const OVERLAY_KEYS = Object.entries(OVERLAYS).flatMap(([k, list]) => list.map((o) => `${k}.${o.id}`));

const state = (d, sid, st) => d.screens.find((s) => s.id === sid).states.find((s) => s.id === st);

/** 겹침 화면을 넣은 계약에 결함 하나를 넣고 check-contract */
function contractWith(mutate) {
  const p = project();
  p.addOverlays();
  if (mutate)
    p.editJson(SCREENS, (d) => {
      mutate(d);
    });
  return p.run("check-contract.mjs");
}

// ── check-contract ──

test("겹침 G2 PASS — 필수 상태에 겹침 화면 (sheet · toast · dialog)", () => {
  assertPass(contractWith());
});

test("겹침 G2 PASS — overlays 가 없는 옛 계약은 그대로 (겹침 화면 문구 없음)", () => {
  const res = project().run("check-contract.mjs");
  assertPass(res);
  assert.doesNotMatch(res.out, /overlays|겹침/);
});

for (const [name, mutate, pattern] of [
  ["kind 가 목록 밖", (d) => (state(d, "gym-list", "default").overlays[0].kind = "modal"), /gym-list\.default\.date-sheet: kind "modal" — sheet \| dialog \| toast \| popover/],
  ["waitFor 없음", (d) => delete state(d, "gym-list", "default").overlays[0].open.waitFor, /gym-list\.default\.date-sheet: open\.waitFor "" — 떠야 할 요소의 data-testid 값/],
  ["steps 가 비었음", (d) => (state(d, "gym-list", "default").overlays[0].open.steps = []), /gym-list\.default\.date-sheet: open\.steps 가 비었음/],
  ["open 없음", (d) => delete state(d, "gym-list", "default").overlays[0].open, /gym-list\.default\.date-sheet: open 없음/],
  ["fill 에 value 없음", (d) => delete state(d, "gym-detail", "default").overlays[1].open.steps[0].value, /gym-detail\.default\.leave-confirm: open\.steps\[0\] fill 에 value\(문자열\) 없음/],
  ["한 줄에 click 과 fill", (d) => (state(d, "gym-detail", "default").overlays[0].open.steps[0].fill = "x"), /gym-detail\.default\.book-toast: open\.steps\[0\] 는 click 또는 fill 하나/],
  ["testid 가 선택자 (kebab 아님)", (d) => (state(d, "gym-list", "default").overlays[0].open.steps[0].click = "#date"), /open\.steps\[0\]\.click "#date" — data-testid 값/],
  ["겹침 화면 id 중복", (d) => state(d, "gym-detail", "default").overlays.push(structuredClone(OVERLAYS["gym-detail.default"][0])), /gym-detail\.default\.book-toast: 겹침 화면 id 중복/],
  ["overlays 가 배열이 아님", (d) => (state(d, "gym-list", "default").overlays = {}), /gym-list\.default: overlays 가 배열이 아님/],
  [
    "제외한 상태에 overlays",
    (d) => (state(d, "gym-detail", "empty").overlays = structuredClone(OVERLAYS["gym-list.default"])),
    /gym-detail\.empty: 제외한 상태에 overlays 가 있음/,
  ],
])
  test(`겹침 G2 FAIL — ${name}`, () => assertFail(contractWith(mutate), pattern));

// ── check-coverage ──

function coverage({ routes = true, mutateRoutes } = {}) {
  const p = project();
  p.addOverlays({ routes });
  p.approveThroughG3();
  if (mutateRoutes) p.editJson(ROUTES, mutateRoutes);
  return p.run("check-coverage.mjs");
}

test("겹침 G4 coverage PASS — routes.json 이 계약의 겹침 화면을 그대로 옮김", () => {
  const res = coverage();
  assertPass(res);
  assert.match(res.out, /겹침 화면마다 캡처 지시 \(routes\.json overlays = 계약 · 3\/3개\)/);
});

test("겹침 G4 coverage PASS — 옛 계약에는 겹침 화면 항목이 없음", () => {
  const p = project();
  p.approveThroughG3();
  const res = p.run("check-coverage.mjs");
  assertPass(res);
  assert.doesNotMatch(res.out, /겹침/);
});

test("겹침 G4 coverage FAIL — routes.json 에 겹침 화면을 옮기지 않음 (capture 가 찍지 않음)", () => {
  const res = coverage({ routes: false });
  assertFail(res, /gym-list\.default\.date-sheet: routes\.json 에 없음 — 그 상태 줄의 overlays 에 screens\.json 것을 그대로 옮긴다/);
  assert.match(res.out, /0\/3개/);
});

test("겹침 G4 coverage FAIL — 여는 방법이 계약과 다름", () => {
  const res = coverage({
    mutateRoutes: (d) => {
      d.routes.find((rt) => rt.screen === "gym-list" && rt.state === "default").overlays[0].open.waitFor = "sheet";
    },
  });
  assertFail(res, /gym-list\.default\.date-sheet: kind · 여는 방법\(open\)이 screens\.json 과 다름/);
});

test("겹침 G4 coverage FAIL — 계약에 없는 겹침 화면", () => {
  const res = coverage({
    mutateRoutes: (d) => {
      d.routes.find((rt) => rt.screen === "gym-list" && rt.state === "error").overlays = [{ id: "retry-toast", kind: "toast", open: { steps: [{ click: "retry" }], waitFor: "toast" } }];
    },
  });
  assertFail(res, /gym-list\.error\.retry-toast: 계약에 없는 겹침 화면/);
});

test("겹침 G4 coverage FAIL — routes.json overlays 가 배열이 아님", () => {
  const res = coverage({
    mutateRoutes: (d) => {
      d.routes[0].overlays = "date-sheet";
    },
  });
  assertFail(res, /gym-list\.default: overlays 가 배열이 아님/);
});

// ── check-review ──

/** 겹침 화면까지 캡처 · 검수한 프로젝트 */
function reviewedWithOverlays() {
  const p = project();
  p.addOverlays();
  p.reviewed();
  p.editJson(REVIEW, (d) => {
    d.reviewed.push(...OVERLAY_KEYS);
  });
  return p;
}

test("겹침 G5 PASS — 겹침 화면까지 캡처 · 검수", () => {
  const res = reviewedWithOverlays().run("check-review.mjs");
  assertPass(res);
  assert.match(res.out, /캡처가 계약의 화면×필수 상태를 모두 덮음 \(7\/7칸 · 겹침 화면 3\/3\)/);
  assert.match(res.out, /모든 화면×필수 상태가 검수됨 \(reviewed\) \(7\/7칸 · 겹침 화면 3\/3\)/);
});

test("겹침 G5 PASS — 지적 · 근거의 at 에 겹침 화면 키", () => {
  const p = reviewedWithOverlays();
  p.editJson(REVIEW, (d) => {
    d.scores.usability.evidence.push({ at: "gym-detail.default.leave-confirm", where: "다이얼로그 버튼", observation: "나가기 · 계속 쓰기 둘 다 보임" });
    d.findings.push({
      id: "rv-09", at: "gym-list.default.date-sheet", where: "시트 위 손잡이", dimension: "consistency",
      severity: "Minor", tags: ["ui-detail:A"], observation: "…", suggestion: "…", owner: "prototype-builder", status: "open",
    });
  });
  assertPass(p.run("check-review.mjs"));
});

test("겹침 G5 FAIL — 겹침 화면을 검수하지 않음", () => {
  const p = project();
  p.addOverlays();
  p.reviewed();
  const res = p.run("check-review.mjs");
  assertFail(res, /gym-detail\.default\.leave-confirm: 검수 안 됨 \(겹침 화면\)/);
  assert.match(res.out, /\(7\/7칸 · 겹침 화면 0\/3\)/);
});

test("겹침 G5 FAIL — 겹침 화면 캡처가 없음", () => {
  const p = reviewedWithOverlays();
  p.editJson(INDEX, (d) => {
    d.captures = d.captures.filter((c) => c.overlay !== "book-toast");
  });
  assertFail(p.run("check-review.mjs"), /gym-detail\.default\.book-toast: 캡처 없음 \(겹침 화면\)/);
});

test("겹침 G5 FAIL — 겹침 화면 캡처 파일이 없음", () => {
  const p = reviewedWithOverlays();
  p.remove("design/04-build/captures/gym-list--default--date-sheet.png");
  assertFail(p.run("check-review.mjs"), /gym-list\.default\.date-sheet: 캡처 파일 .* 없음/);
});

test("겹침 G5 FAIL — 계약에 없는 겹침 화면을 검수했다고 적음", () => {
  const p = reviewedWithOverlays();
  p.editJson(REVIEW, (d) => {
    d.reviewed.push("gym-list.error.retry-toast");
  });
  assertFail(p.run("check-review.mjs"), /gym-list\.error\.retry-toast: 계약의 필수 상태의 겹침 화면이 아님/);
});
