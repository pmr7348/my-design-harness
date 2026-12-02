import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { project, assertPass, assertFail, OVERLAYS } from "./helpers.mjs";

// 실제 캡처(Playwright · vite)는 /init 으로 깐 프로젝트에서 확인한다. 여기서는 준비가 안 됐을 때 멈추는지와 코드 해시 범위만 본다.

test("capture FAIL — 프로젝트에 Playwright 없음 (플러그인 것을 쓰지 않음)", () => {
  const res = project().run("capture.mjs");
  assertFail(res, /프로젝트에 playwright 가 없음 — \/init/);
  assert.match(res.out, /✗ 개발 서버\n\s+- 검사할 수 없음/);
});

test("capture FAIL — routes.json 없음", () => {
  const p = project();
  p.remove("design/04-build/routes.json");
  assertFail(p.run("capture.mjs"), /routes\.json 없음/);
});

test("capture FAIL — 준비가 안 되면 캡처·기록하지 않음", () => {
  const p = project();
  p.captured();
  const res = p.run("capture.mjs");
  assertFail(res, /캡처하지 않음/);
});

// ── 화면별 viewport ──
// 가짜 Playwright: 찍은 파일에 그 context 의 viewport 를 적는다 (겹침 화면을 열었으면 한 조작 actions 도). 개발 서버는 따로 띄운 빈 http 서버.
// 선택자에 "missing" 이 들어가면 waitForSelector 가, "gone" 이 들어가면 click 이 실패한다.
const FAKE_PLAYWRIGHT = `import { writeFileSync } from "node:fs";
export const chromium = {
  async launch() {
    return {
      async newContext({ viewport }) {
        return {
          async newPage() {
            const actions = [];
            return {
              on() {},
              async goto() { return { ok: () => true, status: () => 200 }; },
              async waitForTimeout() {},
              async click(sel) { if (sel.includes("gone")) throw new Error("Timeout 10000ms exceeded"); actions.push("click " + sel); },
              async fill(sel, value) { actions.push("fill " + sel + " " + value); },
              async waitForSelector(sel) { if (sel.includes("missing")) throw new Error("Timeout 10000ms exceeded"); actions.push("wait " + sel); },
              async screenshot({ path }) { writeFileSync(path, JSON.stringify(actions.length ? { ...viewport, actions } : viewport)); },
              async close() {},
            };
          },
        };
      },
      async close() {},
    };
  },
};
`;

/** 프로젝트 표시(projectId · null 이면 표시 없음)를 담은 html 을 주는 http 서버를 자식 프로세스로 띄운다 → { url, port, stop } */
async function devServer(projectId = "fixture-project") {
  const html = projectId === null ? "<html><head></head></html>" : `<html><head><meta name="harness-project" content="${projectId}" /></head></html>`;
  const src = `require('http').createServer((q,s)=>s.end(${JSON.stringify(html)})).listen(0,'127.0.0.1',function(){console.log(this.address().port)})`;
  const proc = spawn(process.execPath, ["-e", src]);
  const port = await new Promise((ok, no) => {
    proc.stdout.once("data", (d) => ok(String(d).trim()));
    proc.once("error", no);
  });
  return { url: `http://127.0.0.1:${port}`, port: Number(port), stop: () => proc.kill() };
}

/** 가짜 Playwright + 가짜 개발 서버(devPort = 그 서버 포트)로 capture 를 돌린다 */
async function withFakeCapture(setup, args = [], serverProjectId) {
  const p = project();
  mkdirSync(path.join(p.dir, "node_modules/playwright"), { recursive: true });
  p.write("node_modules/playwright/package.json", '{ "name": "playwright", "type": "module", "main": "index.js" }');
  p.write("node_modules/playwright/index.js", FAKE_PLAYWRIGHT);
  const server = await devServer(serverProjectId);
  try {
    p.editJson("design/04-build/routes.json", (d) => {
      d.baseUrl = server.url;
    });
    p.editJson("design/config.json", (d) => {
      d.devPort = server.port;
    });
    setup(p);
    return { p, res: p.run("capture.mjs", args) };
  } finally {
    server.stop();
  }
}

test("capture PASS — 화면마다 routes.json 의 viewport 크기로 찍고 index.json 에 기록", async () => {
  const { p, res } = await withFakeCapture((p) => {
    p.editJson("design/04-build/routes.json", (d) => {
      for (const rt of d.routes) if (rt.screen === "gym-detail") rt.viewport = "desktop";
    });
  });
  assertPass(res);
  assert.match(res.out, /화면×상태 캡처 \(7\/7장 · mobile 390×844 · desktop 1440×900\)/);
  const index = JSON.parse(p.read("design/04-build/captures/index.json"));
  assert.deepEqual(index.viewports, { mobile: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } });
  const by = Object.fromEntries(index.captures.map((c) => [`${c.screen}.${c.state}`, c.viewport]));
  assert.equal(by["gym-list.default"], "mobile");
  assert.equal(by["gym-detail.error"], "desktop");
  assert.deepEqual(JSON.parse(p.read("design/04-build/captures/gym-detail--default.png")), { width: 1440, height: 900 });
  assert.deepEqual(JSON.parse(p.read("design/04-build/captures/gym-list--default.png")), { width: 390, height: 844 });
});

test("capture PASS — 옛 단일 viewport 형식은 mobile 로 찍음", async () => {
  const { p, res } = await withFakeCapture((p) => {
    p.editJson("design/config.json", (d) => ({ projectId: d.projectId, devPort: d.devPort, viewport: { width: 375, height: 812 }, referenceSource: "capture" }));
  });
  assertPass(res);
  assert.match(res.out, /mobile 375×812 · 옛 viewport 형식 — mobile 로 읽음/);
  const index = JSON.parse(p.read("design/04-build/captures/index.json"));
  assert.deepEqual(index.viewports, { mobile: { width: 375, height: 812 } });
  assert.ok(index.captures.every((c) => c.viewport === "mobile"));
});

test("capture FAIL — config 에 없는 viewport 이름이면 그 장을 찍지 않고 index.json 도 쓰지 않음", async () => {
  const { p, res } = await withFakeCapture((p) => {
    p.editJson("design/04-build/routes.json", (d) => {
      d.routes[4].viewport = "tablet";
    });
  });
  assertFail(res, /gym-detail\.default: viewport "tablet" 가 design\/config\.json 에 없음 \(있는 이름: mobile, desktop\)/);
  assert.ok(!p.exists("design/04-build/captures/index.json"));
  assert.ok(!p.exists("design/04-build/captures/gym-detail--default.png"));
});

// ── 겹침 화면 (routes.json overlays) ──

test("capture PASS — 상태 화면을 연 뒤 여는 방법대로 조작해 겹침 화면도 찍음", async () => {
  const { p, res } = await withFakeCapture((p) => p.addOverlays());
  assertPass(res);
  assert.match(res.out, /화면×상태 캡처 \(10\/10장 · 겹침 화면 3\/3 · mobile 390×844\)/);
  const index = JSON.parse(p.read("design/04-build/captures/index.json"));
  const overlays = index.captures.filter((c) => c.overlay);
  assert.deepEqual(
    overlays.map((c) => [c.screen, c.state, c.overlay, c.kind, c.file]),
    [
      ["gym-list", "default", "date-sheet", "sheet", "design/04-build/captures/gym-list--default--date-sheet.png"],
      ["gym-detail", "default", "book-toast", "toast", "design/04-build/captures/gym-detail--default--book-toast.png"],
      ["gym-detail", "default", "leave-confirm", "dialog", "design/04-build/captures/gym-detail--default--leave-confirm.png"],
    ],
  );
  assert.equal(overlays[0].url, "/gym-list?state=default");
  assert.deepEqual(JSON.parse(p.read("design/04-build/captures/gym-detail--default--leave-confirm.png")).actions, [
    'fill [data-testid="memo-input"] 메모',
    'click [data-testid="back-button"]',
    'wait [data-testid="leave-dialog"]',
  ]);
  // 상태 화면 자체는 조작 없이 그대로
  assert.deepEqual(JSON.parse(p.read("design/04-build/captures/gym-detail--default.png")), { width: 390, height: 844 });
  assert.equal(index.captures.filter((c) => !c.overlay).length, 7);
  // 찍은 index.json 으로 check-review 의 캡처 대조가 통과
  p.approveThroughG3();
  p.editJson("design/05-review/review.json", (d) => {
    d.captureHash = index.codeHash;
    d.reviewed.push(...Object.entries(OVERLAYS).flatMap(([k, list]) => list.map((o) => `${k}.${o.id}`)));
  });
  assert.match(p.run("check-review.mjs").out, /✓ 캡처가 계약의 화면×필수 상태를 모두 덮음 \(7\/7칸 · 겹침 화면 3\/3\)/);
});

test("capture PASS — overlays 가 없는 옛 routes.json 은 전과 같음", async () => {
  const { res } = await withFakeCapture(() => {});
  assertPass(res);
  assert.match(res.out, /화면×상태 캡처 \(7\/7장 · mobile 390×844\)/);
});

test("capture FAIL — 기다릴 요소가 뜨지 않으면 그 겹침 화면은 실패 · index.json 안 씀", async () => {
  const { p, res } = await withFakeCapture((p) => {
    p.addOverlays();
    p.editJson("design/04-build/routes.json", (d) => {
      d.routes[0].overlays[0].open.waitFor = "missing-sheet";
    });
  });
  assertFail(res, /gym-list\.default\.date-sheet \(겹침 화면\): 캡처 실패 — waitFor missing-sheet 가 뜨지 않음/);
  assert.match(res.out, /9\/10장 · 겹침 화면 2\/3/);
  assert.ok(!p.exists("design/04-build/captures/index.json"));
});

test("capture FAIL — 누를 요소가 없으면 몇 번째 조작인지 짚음", async () => {
  const { res } = await withFakeCapture((p) => {
    p.addOverlays();
    p.editJson("design/04-build/routes.json", (d) => {
      d.routes.find((rt) => rt.screen === "gym-detail" && rt.state === "default").overlays[0].open.steps[1].click = "gone-button";
    });
  });
  assertFail(res, /gym-detail\.default\.book-toast \(겹침 화면\): 캡처 실패 — open\.steps\[1\] click gone-button 실패/);
});

// ── code-hash ──
const hash = (p) => p.run("code-hash.mjs").out.trim();

test("code-hash — src · content.json · routes.json · config.json 이 바뀌면 달라짐", () => {
  const p = project();
  const h0 = hash(p);
  assert.match(h0, /^sha256:[0-9a-f]{64}$/);
  for (const [rel, fn] of [
    ["src/App.tsx", (t) => t + " "],
    ["design/03-rules/content.json", (t) => t + " "],
    ["design/04-build/routes.json", (t) => t + " "],
    ["design/config.json", (t) => t + " "],
    ["src/components/custom/GymCard/GymCard.css", (t) => t + " "],
  ]) {
    const before = hash(p);
    p.edit(rel, fn);
    assert.notEqual(hash(p), before, `${rel} 변경이 해시에 반영돼야 함`);
  }
});

test("code-hash — src/preview · 캡처 · 검수 · 다른 design 파일은 해시에 넣지 않음", () => {
  const p = project();
  const h0 = hash(p);
  p.write("src/preview/a/Preview.tsx", "export default () => 1;\n");
  p.captured();
  p.edit("design/05-review/review.json", (t) => t + " ");
  p.edit("design/03-rules/design-rules.md", (t) => t + "\n");
  assert.equal(hash(p), h0);
});

test("code-hash — 파일 목록 (--files)", () => {
  const out = project().run("code-hash.mjs", ["--files"]).out;
  assert.match(out, /src\/mocks\/scenarios\.ts/);
  assert.match(out, /design\/03-rules\/content\.json/);
  assert.match(out, /package\.json/);
  assert.doesNotMatch(out, /src\/preview/);
});

// ── capture --preview (P3 대표 2안) ──

test("capture --preview PASS — direction.md 의 안마다 대표 화면 viewport 로 찍고 preview/index.json 에 시안 해시", async () => {
  const { p, res } = await withFakeCapture((p) => {
    p.editJson("design/02-structure/screens.json", (d) => {
      for (const s of d.screens) if (s.id === "gym-detail") s.viewport = "desktop";
    });
  }, ["--preview"]);
  assertPass(res);
  assert.match(res.out, /direction\.md 시안 목록 \(2안 · 대표 화면 gym-detail\)/);
  assert.match(res.out, /시안 캡처 \(2\/2장 · gym-detail desktop 1440×900\)/);
  const index = JSON.parse(p.read("design/05-review/preview/index.json"));
  assert.equal(index.previewHash, p.run("code-hash.mjs", ["--preview"]).out.trim());
  assert.deepEqual(index.screens, ["gym-detail"]);
  assert.deepEqual(index.viewports, { desktop: { width: 1440, height: 900 } });
  assert.deepEqual(
    index.captures.map((c) => [c.variant, c.screen, c.url, c.file]),
    [
      ["A", "gym-detail", "/src/preview/a/index.html?screen=gym-detail", "design/05-review/preview/a--gym-detail.png"],
      ["B", "gym-detail", "/src/preview/b/index.html?screen=gym-detail", "design/05-review/preview/b--gym-detail.png"],
    ],
  );
  assert.deepEqual(JSON.parse(p.read("design/05-review/preview/a--gym-detail.png")), { width: 1440, height: 900 });
  assert.ok(!p.exists("design/04-build/captures/index.json"), "P4 캡처는 건드리지 않음");
});

test("capture --preview PASS — 대표 화면이 여럿이면 안 × 화면마다 그 화면의 viewport 로", async () => {
  const { p, res } = await withFakeCapture((p) => {
    p.edit("design/03-rules/direction.md", (t) => t.replace(/^# .*$/m, "# 방향 — 대표 화면 gym-list · gym-detail"));
    p.editJson("design/02-structure/screens.json", (d) => {
      for (const s of d.screens) if (s.id === "gym-detail") s.viewport = "desktop";
    });
  }, ["--preview"]);
  assertPass(res);
  assert.match(res.out, /대표 화면 gym-list · gym-detail/);
  assert.match(res.out, /시안 캡처 \(4\/4장 · gym-list mobile 390×844 · gym-detail desktop 1440×900\)/);
  const index = JSON.parse(p.read("design/05-review/preview/index.json"));
  assert.deepEqual(index.screens, ["gym-list", "gym-detail"]);
  assert.deepEqual(index.viewports, { mobile: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } });
  assert.deepEqual(JSON.parse(p.read("design/05-review/preview/b--gym-list.png")), { width: 390, height: 844 });
  assert.deepEqual(JSON.parse(p.read("design/05-review/preview/b--gym-detail.png")), { width: 1440, height: 900 });
});

test("capture --preview FAIL — 대표 화면이 screens.json 에 없음", async () => {
  const { res } = await withFakeCapture(
    (p) => p.edit("design/03-rules/direction.md", (t) => t.replace(/^# .*$/m, "# 방향 — 대표 화면 gym-map")),
    ["--preview"],
  );
  assertFail(res, /대표 화면 gym-map 이 screens\.json 에 없음/);
});

test("capture --preview PASS — routes.json 이 없으면 기본 주소 (P3 에는 routes.json 이 아직 없다)", () => {
  const p = project();
  p.remove("design/04-build/routes.json");
  const res = p.run("capture.mjs", ["--preview"]);
  assert.doesNotMatch(res.out, /routes\.json/);
  assert.match(res.out, /direction\.md 시안 목록 \(2안 · 대표 화면 gym-detail\)/);
});

test("capture --preview FAIL — 안의 index.html 진입 파일 없음", async () => {
  const { p, res } = await withFakeCapture((p) => p.remove("src/preview/b/index.html"), ["--preview"]);
  assertFail(res, /B안: src\/preview\/b\/index\.html 없음 — 시안 진입 파일 \(rules-builder\)/);
  assert.ok(!p.exists("design/05-review/preview/index.json"));
});

test("capture --preview FAIL — 제목에 대표 화면 id 없음", async () => {
  const { res } = await withFakeCapture(
    (p) => p.edit("design/03-rules/direction.md", (t) => t.replace(/^# .*$/m, "# 방향")),
    ["--preview"],
  );
  assertFail(res, /제목에 대표 화면 id 없음/);
});

test("code-hash --preview — src/preview · config.json 만 반영", () => {
  const p = project();
  const ph = () => p.run("code-hash.mjs", ["--preview"]).out.trim();
  const h0 = ph();
  assert.match(h0, /^sha256:[0-9a-f]{64}$/);
  p.edit("src/App.tsx", (t) => t + " ");
  p.edit("design/03-rules/content.json", (t) => t + " ");
  assert.equal(ph(), h0, "앱 코드 · 문구는 시안 해시에 넣지 않음");
  p.edit("src/preview/b/Preview.tsx", (t) => t + " ");
  const h1 = ph();
  assert.notEqual(h1, h0);
  p.edit("design/config.json", (t) => t + " ");
  assert.notEqual(ph(), h1);
});

test("code-hash --preview FAIL — src/preview 없음", () => {
  const p = project();
  p.remove("src/preview");
  const res = p.run("code-hash.mjs", ["--preview"]);
  assert.equal(res.code, 1);
  assert.match(res.out, /src\/preview\/ 없음 — rules-builder\(\/rules\)/);
});

// ── 개발 포트 · 프로젝트 표시 (DECISIONS S6-03) ──

test("capture PASS — 열려 있는 서버가 이 프로젝트면 그대로 씀", async () => {
  const { res } = await withFakeCapture(() => {});
  assertPass(res);
  assert.match(res.out, /개발 포트 · 프로젝트 표시 \(devPort \d+ · fixture-project\)/);
  assert.match(res.out, /개발 서버 \(http:\/\/127\.0\.0\.1:\d+ · 이미 열려 있던 서버 · 프로젝트 fixture-project 확인\)/);
});

for (const [mode, args] of [["P4", []], ["preview", ["--preview"]]]) {
  test(`capture ${mode} FAIL — 다른 프로젝트 서버가 devPort 를 쓰고 있음 (찍지 않음)`, async () => {
    const { p, res } = await withFakeCapture(() => {}, args, "playlink-app-1a2b3c");
    assertFail(res, /다른 프로젝트 서버가 이 포트를 쓰고 있음 — 서버 "playlink-app-1a2b3c" ≠ 이 프로젝트 "fixture-project"/);
    assert.ok(!p.exists("design/04-build/captures/index.json"));
    assert.ok(!p.exists("design/05-review/preview/index.json"));
  });

  test(`capture ${mode} FAIL — devPort 의 서버에 프로젝트 표시가 없음`, async () => {
    const { res } = await withFakeCapture(() => {}, args, null);
    assertFail(res, /다른 프로젝트 서버가 이 포트를 쓰고 있음 — .* 의 서버에 프로젝트 표시가 없음/);
  });
}

test("capture FAIL — routes.json baseUrl 포트가 devPort 와 다름", async () => {
  const { res } = await withFakeCapture((p) =>
    p.editJson("design/config.json", (d) => {
      d.devPort = 5999;
    }),
  );
  assertFail(res, /routes\.json baseUrl http:\/\/127\.0\.0\.1:\d+ 의 포트 \d+ ≠ design\/config\.json devPort 5999/);
});

test("capture FAIL — config 에 devPort 없음 (옛 프로젝트) → scaffold --migrate-port 안내", async () => {
  const { res } = await withFakeCapture((p) =>
    p.editJson("design/config.json", (d) => {
      delete d.devPort;
    }),
  );
  assertFail(res, /design\/config\.json 에 devPort 없음 — scaffold --migrate-port/);
  assert.match(res.out, /✗ 개발 서버\n\s+- 검사할 수 없음/);
});

test("capture FAIL — index.html 에 프로젝트 표시 없음", async () => {
  const { res } = await withFakeCapture((p) => p.edit("index.html", (t) => t.replace(/.*harness-project.*\n/, "")));
  assertFail(res, /index\.html 에 프로젝트 표시\(<meta name="harness-project">\) 없음 — scaffold --migrate-port/);
});
