import { test } from "node:test";
import { project, assertPass, assertFail, assertWait } from "./helpers.mjs";

const SCRIPT = "check-coverage.mjs";
const ROUTES = "design/04-build/routes.json";
const SCEN = "src/mocks/scenarios.ts";

/** G3 승인 + 확정까지 마친 프로젝트 */
function approved() {
  const p = project();
  p.approveThroughG3();
  return p;
}

test("G4 coverage PASS — 7칸 모두 주소 + 시나리오", () => {
  assertPass(approved().run(SCRIPT));
});

test("G4 coverage WAIT — G3 승인 기록 없음", () => {
  const p = project();
  p.approve("G2");
  assertWait(p.run(SCRIPT), /G3 승인 기록 없음/);
});

test("G4 coverage FAIL — G3 승인 뒤 content.json 이 바뀜", () => {
  const p = approved();
  p.editJson("design/03-rules/content.json", (d) => {
    d.screens["gym-detail"].default.book = "바로 예약하기";
  });
  assertFail(p.run(SCRIPT), /승인 뒤 G3 산출물이 바뀜/);
});

test("G4 coverage WAIT — design-rules.md 가 draft (사용자 확정 전)", () => {
  const p = project();
  p.approve("G2");
  p.approve("G3");
  assertWait(p.run(SCRIPT), /status: draft — 사용자가 \/approve G3 로 확정/);
});

test("G4 coverage WAIT — routes.json 없음", () => {
  const p = approved();
  p.remove(ROUTES);
  assertWait(p.run(SCRIPT), /routes\.json 없음/);
});

test("G4 coverage FAIL — 필수 상태 주소 누락", () => {
  const p = approved();
  p.editJson(ROUTES, (d) => {
    d.routes = d.routes.filter((rt) => !(rt.screen === "gym-list" && rt.state === "empty"));
  });
  assertFail(p.run(SCRIPT), /gym-list\.empty: 주소 없음/);
});

test("G4 coverage FAIL — 제외한 상태 주소가 남음", () => {
  const p = approved();
  p.editJson(ROUTES, (d) => {
    d.routes.push({ screen: "gym-detail", state: "empty", url: "/gym-detail/g1?state=empty", scenario: "gym-detail.empty" });
  });
  assertFail(p.run(SCRIPT), /gym-detail\.empty: 계약의 필수 상태가 아님/);
});

test("G4 coverage FAIL — 같은 칸 두 번", () => {
  const p = approved();
  p.editJson(ROUTES, (d) => {
    d.routes.push({ ...d.routes[0] });
  });
  assertFail(p.run(SCRIPT), /gym-list\.default: 두 번 적힘/);
});

test("G4 coverage FAIL — url 에 ?state= 가 없음", () => {
  const p = approved();
  p.editJson(ROUTES, (d) => {
    d.routes[3].url = "/gym-list";
  });
  assertFail(p.run(SCRIPT), /gym-list\.error: url "\/gym-list" 에 \?state=error 없음/);
});

test("G4 coverage FAIL — url 경로가 화면 id 와 다름", () => {
  const p = approved();
  p.editJson(ROUTES, (d) => {
    d.routes[4].url = "/detail/g1?state=default";
  });
  assertFail(p.run(SCRIPT), /gym-detail\.default: url .* 경로가 \/gym-detail 로 시작하지 않음/);
});

test("G4 coverage FAIL — scenario 이름이 screen.state 가 아님", () => {
  const p = approved();
  p.editJson(ROUTES, (d) => {
    d.routes[1].scenario = "gym-list.default";
  });
  assertFail(p.run(SCRIPT), /gym-list\.loading: scenario "gym-list\.default" — "gym-list\.loading" 여야 함/);
});

test("G4 coverage FAIL — msw 시나리오 누락", () => {
  const p = approved();
  p.edit(SCEN, (t) => t.replace(/ {4}empty: \[http\.get\("\/api\/gyms", \(\) => HttpResponse\.json\(\[\]\)\)\],\n/, ""));
  assertFail(p.run(SCRIPT), /gym-list\.empty: scenarios\["gym-list"\]\.empty 없음/);
});

test("G4 coverage FAIL — 화면 시나리오 통째로 없음", () => {
  const p = approved();
  p.edit(SCEN, (t) => t.replace('"gym-detail": {', '"gym-info": {'));
  assertFail(p.run(SCRIPT), /gym-detail\.default: scenarios\["gym-detail"\] 없음/);
});

test("G4 coverage FAIL — 핸들러 배열이 비어 있음", () => {
  const p = approved();
  p.edit(SCEN, (t) => t.replace(/error: \[http\.get\("\/api\/gyms\/:id".*\],/, "error: [],"));
  assertFail(p.run(SCRIPT), /gym-detail\.error: 핸들러 배열이 비어 있음/);
});

test("G4 coverage — 주석 속 시나리오는 치지 않음", () => {
  const p = approved();
  p.edit(SCEN, (t) =>
    t.replace(/ {4}empty: \[http\.get\("\/api\/gyms", \(\) => HttpResponse\.json\(\[\]\)\)\],\n/, "    // empty: [http.get(\"/x\", () => HttpResponse.json([]))],\n"),
  );
  assertFail(p.run(SCRIPT), /gym-list\.empty: scenarios\["gym-list"\]\.empty 없음/);
});

test("G4 coverage WAIT — scenarios.ts 없음", () => {
  const p = approved();
  p.remove(SCEN);
  assertWait(p.run(SCRIPT), /src\/mocks\/scenarios\.ts 없음/);
});

// ── 화면 크기 (viewport) ──
const SCREENS = "design/02-structure/screens.json";

/** gym-detail 을 desktop 화면으로 계약 (G2·G3 승인 전에 바꾼다) */
function desktopDetail() {
  const p = project();
  p.editJson(SCREENS, (d) => {
    d.screens.find((s) => s.id === "gym-detail").viewport = "desktop";
  });
  p.approveThroughG3();
  return p;
}

test("G4 coverage PASS — routes.json 줄의 viewport 가 화면 viewport 와 같음", () => {
  const p = desktopDetail();
  p.editJson(ROUTES, (d) => {
    for (const rt of d.routes) if (rt.screen === "gym-detail") rt.viewport = "desktop";
  });
  assertPass(p.run(SCRIPT));
});

test("G4 coverage FAIL — desktop 화면인데 routes.json 줄에 viewport 없음", () => {
  assertFail(
    desktopDetail().run(SCRIPT),
    /gym-detail\.default: viewport "mobile" \(없어서 기본값\) — screens\.json 의 "desktop" 와 같아야 함/,
  );
});

test("G4 coverage FAIL — routes.json viewport 가 화면과 다름", () => {
  const p = approved();
  p.editJson(ROUTES, (d) => {
    d.routes[0].viewport = "desktop";
  });
  assertFail(p.run(SCRIPT), /gym-list\.default: viewport "desktop" — screens\.json 의 "mobile" 와 같아야 함/);
});

test("G4 coverage FAIL — routes.json viewport 가 빈 문자열", () => {
  const p = approved();
  p.editJson(ROUTES, (d) => {
    d.routes[2].viewport = "";
  });
  assertFail(p.run(SCRIPT), /gym-list\.empty: viewport "" — config 의 화면 크기 이름/);
});
