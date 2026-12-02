import { test } from "node:test";
import assert from "node:assert/strict";
import { project, assertPass, assertFail, assertWait } from "./helpers.mjs";

const SCRIPT = "check-contract.mjs";
const SCREENS = "design/02-structure/screens.json";
const PRECHECK = "design/02-structure/ux-precheck.md";

const screen = (d, id) => d.screens.find((s) => s.id === id);
const state = (d, sid, st) => screen(d, sid).states.find((s) => s.id === st);

/** screens.json 에 결함 하나를 넣고 실행 */
function withScreens(mutate) {
  const p = project();
  p.editJson(SCREENS, mutate);
  return p.run(SCRIPT);
}

test("G2 PASS — 계약 · 시나리오 · 사전 점검 정상", () => {
  assertPass(project().run(SCRIPT));
});

test("G2 FAIL — 한 상태가 필수와 제외에 동시에 듦", () => {
  const res = withScreens((d) => {
    screen(d, "gym-list").states.push({ id: "empty", required: false, reason: "필요 없음" });
  });
  assertFail(res, /gym-list\.empty: 필수\(required: true\)와 제외\(required: false\)에 동시에/);
});

test("G2 FAIL — single 인데 행동 id 2개", () => {
  const res = withScreens((d) => {
    state(d, "gym-detail", "default").primaryAction.actions = ["book", "share"];
  });
  assertFail(res, /gym-detail\.default: single 은 행동 id 정확히 하나 \(지금 2개\)/);
});

test("G2 FAIL — none 인데 사유 없음", () => {
  const res = withScreens((d) => {
    state(d, "gym-list", "loading").primaryAction.reason = "";
  });
  assertFail(res, /gym-list\.loading: none 은 reason 필수/);
});

test("G2 FAIL — 제외한 상태에 사유 없음", () => {
  const res = withScreens((d) => {
    delete state(d, "gym-detail", "empty").reason;
  });
  assertFail(res, /gym-detail\.empty: 제외한 상태에 reason 없음/);
});

test("G2 FAIL — default 상태 없음", () => {
  const res = withScreens((d) => {
    screen(d, "gym-detail").states = screen(d, "gym-detail").states.filter((s) => s.id !== "default");
  });
  assertFail(res, /gym-detail: default 상태 없음/);
});

test("G2 FAIL — 화면 단위 primaryAction", () => {
  const res = withScreens((d) => {
    screen(d, "gym-list").primaryAction = { policy: "single", actions: ["open-gym"] };
  });
  assertFail(res, /gym-list: 화면 단위 primaryAction 금지/);
});

test("G2 FAIL — 피라미드 목표 2단계", () => {
  const res = withScreens((d) => {
    screen(d, "gym-list").pyramidTarget = 2;
  });
  assertFail(res, /gym-list: pyramidTarget 2/);
});

test("G2 FAIL — analysis.md 에 없는 패턴 id 로 매칭", () => {
  const res = withScreens((d) => {
    screen(d, "gym-list").referenceMatch = ["ux-09"];
  });
  assertFail(res, /gym-list: "ux-09" 는 analysis\.md 패턴 표에 없음/);
});

test("G2 FAIL — PRD 범위 화면이 계약에 없음", () => {
  const res = withScreens((d) => {
    d.prdScope = ["체육관 목록"];
    d.screens = d.screens.filter((s) => s.id !== "gym-detail");
  });
  assertFail(res, /PRD 범위 표의 "체육관 상세" 가 prdScope 에 없음/);
});

test("G2 FAIL — prdRef 가 prdScope 밖", () => {
  const res = withScreens((d) => {
    screen(d, "gym-detail").prdRef = "결제";
  });
  assertFail(res, /gym-detail: prdRef "결제" 가 prdScope 에 없음/);
});

test("G2 FAIL — flows.md 가 없는 화면 id 참조", () => {
  const p = project();
  p.edit("design/02-structure/flows.md", (t) => t.replace("| gym-detail |", "| booking-done |").replace("| - |", "| home |"));
  assertFail(p.run(SCRIPT), /화면 id "booking-done" 는 screens\.json 에 없음/);
});

test("G2 FAIL — flows.md 상태 칸이 제외한 상태", () => {
  const p = project();
  p.edit("design/02-structure/flows.md", (t) => t.replace("| 2 | gym-detail | default |", "| 2 | gym-detail | empty |"));
  assertFail(p.run(SCRIPT), /gym-detail 의 상태 "empty" 는 필수 상태가 아님/);
});

test("G2 FAIL — precheck 지적에 근거 태그 누락", () => {
  const p = project();
  p.edit(PRECHECK, (t) => t.replace("| Minor | llm-inferred |", "| Minor |  |"));
  assertFail(p.run(SCRIPT), /pc-02: 근거 태그 비어 있음/);
});

test("G2 FAIL — precheck 미해결 Critical", () => {
  const p = project();
  p.edit(PRECHECK, (t) => t.replace("| retry 를 single 로 | resolved |", "| retry 를 single 로 | open |"));
  assertFail(p.run(SCRIPT), /pc-01: Critical 이 open/);
});

test("G2 FAIL — ux-precheck.md 없음", () => {
  const p = project();
  p.remove(PRECHECK);
  assertWait(p.run(SCRIPT), /ux-precheck\.md 없음 — ux-auditor 사전 점검/);
});

// ── 화면 크기 (viewport) ──
const CONFIG = "design/config.json";

test("G2 PASS — 화면마다 viewport (desktop · 없으면 mobile)", () => {
  const p = project();
  p.editJson(SCREENS, (d) => {
    screen(d, "gym-detail").viewport = "desktop";
  });
  const res = p.run(SCRIPT);
  assertPass(res);
  assert.match(res.out, /화면 크기 \(viewport 가 config 의 이름 · mobile, desktop\)/);
});

test("G2 FAIL — config 에 없는 viewport 이름", () => {
  const res = withScreens((d) => {
    screen(d, "gym-list").viewport = "tablet";
  });
  assertFail(res, /gym-list: viewport "tablet" 는 design\/config\.json 에 없음 \(있는 이름: mobile, desktop\)/);
});

test("G2 FAIL — viewport 가 이름 문자열이 아님", () => {
  const res = withScreens((d) => {
    screen(d, "gym-list").viewport = { width: 1440, height: 900 };
  });
  assertFail(res, /gym-list: viewport \{"width":1440,"height":900\} — config 의 화면 크기 이름/);
});

test("G2 — 옛 단일 viewport 형식은 mobile 로 읽힘 (viewport 없는 화면 PASS · desktop 은 FAIL)", () => {
  const p = project();
  p.write(CONFIG, '{ "viewport": { "width": 375, "height": 812 }, "referenceSource": "capture" }');
  assertPass(p.run(SCRIPT));
  p.editJson(SCREENS, (d) => {
    screen(d, "gym-detail").viewport = "desktop";
  });
  assertFail(p.run(SCRIPT), /gym-detail: viewport "desktop" 는 design\/config\.json 에 없음 \(있는 이름: mobile\)/);
});

test("G2 FAIL — config 에 mobile 이 없는데 viewport 를 비운 화면", () => {
  const p = project();
  p.write(CONFIG, '{ "viewports": { "desktop": { "width": 1440, "height": 900 } } }');
  assertFail(p.run(SCRIPT), /gym-list: viewport "mobile" \(없어서 기본값\) 는 design\/config\.json 에 없음/);
});

test("G2 FAIL — config viewports 크기가 틀림", () => {
  const p = project();
  p.write(CONFIG, '{ "viewports": { "mobile": { "width": 390, "height": 844 }, "desktop": { "width": "1440" } } }');
  assertFail(p.run(SCRIPT), /viewports\.desktop — width · height 가 양의 정수가 아님/);
});
