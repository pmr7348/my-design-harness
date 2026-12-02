import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import path from "node:path";
import { project, assertPass, assertFail } from "./helpers.mjs";
import { blend, contrast, decodePng, parseColor, pixelAt } from "../scripts/lib/pixels.mjs";

// 실제 측정(Playwright · vite)은 /init 으로 깐 프로젝트에서 확인한다 (DECISIONS V1-04 — yielda 복사본).
// 여기서는 PNG 읽기 · 색 계산과, 가짜 Playwright 로 기록 형식 · 전후 비교 · 실패 조건을 본다.

/** RGB PNG 만들기 — 줄마다 필터를 바꿔 쓴다 (0 없음 · 1 Sub · 2 Up · 3 Average · 4 Paeth) */
function encodePng(width, height, colorAt) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type, "latin1"), body]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(tb));
    return Buffer.concat([len, tb, c]);
  };
  const stride = width * 3;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) px.set(colorAt(x, y), y * stride + x * 3);
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const f = y % 5;
    raw[y * (stride + 1)] = f;
    for (let i = 0; i < stride; i++) {
      const cur = px[y * stride + i];
      const a = i >= 3 ? px[y * stride + i - 3] : 0;
      const b = y > 0 ? px[(y - 1) * stride + i] : 0;
      const c = i >= 3 && y > 0 ? px[(y - 1) * stride + i - 3] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      raw[y * (stride + 1) + 1 + i] = (cur - pred) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// ── lib/pixels ──

test("pixels — PNG 필터 0~4 를 풀어 픽셀을 그대로 읽음", () => {
  const color = (x, y) => [(x * 7 + y) % 256, (y * 13) % 256, (x * y) % 256];
  const img = decodePng(encodePng(23, 11, color));
  assert.equal(img.width, 23);
  assert.equal(img.height, 11);
  for (const [x, y] of [[0, 0], [22, 10], [5, 3], [11, 4], [17, 9]]) assert.deepEqual(pixelAt(img, x, y), color(x, y));
  assert.equal(pixelAt(img, 23, 0), null, "그림 밖은 null");
  assert.throws(() => decodePng(Buffer.from("not a png")), /PNG 파일이 아님/);
});

test("pixels — 색 문자열 · 대비 · 겹침", () => {
  assert.deepEqual(parseColor("rgb(243, 244, 245)"), { r: 243, g: 244, b: 245, a: 1 });
  assert.deepEqual(parseColor("rgba(0, 0, 0, 0)"), { r: 0, g: 0, b: 0, a: 0 });
  assert.deepEqual(parseColor("rgb(10 20 30 / 50%)"), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.equal(parseColor("oklch(0.5 0.1 200)"), null);
  assert.equal(contrast({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }), 21);
  assert.equal(contrast({ r: 243, g: 244, b: 245 }, { r: 243, g: 244, b: 245 }), 1);
  assert.deepEqual(blend({ r: 0, g: 0, b: 0, a: 1 }, { r: 200, g: 200, b: 200, a: 1 }, 0.5), { r: 100, g: 100, b: 100, a: 1 });
});

// ── measure (가짜 Playwright) ──
// 화면: 200×120 CSS px 를 2배로 찍은 PNG. 바탕 (243,244,245) · 버튼 면 (x 20~96 · y 30~82) 은 design/fake-shot.json 의 색.
// 측정값: design/fake-measure.json 의 선택자 → 요소 목록을 evaluateAll 이 그대로 돌려준다.
// 겹침 화면: click · fill · waitForSelector 를 design/fake-actions.json 에 적는다. waitFor 가 끝나 열린 뒤에는 overlay 목록을 먼저 본다.
// 선택자에 "gone" 이 들어가면 click 이, "missing" 이 들어가면 waitForSelector 가 실패한다.
const FAKE_PLAYWRIGHT = `import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
${encodePng.toString()}
const cfg = () => JSON.parse(readFileSync("design/fake-measure.json", "utf-8"));
export const chromium = {
  async launch() {
    return {
      async newContext() {
        return {
          async newPage() {
            const actions = [];
            let opened = false;
            return {
              on() {},
              async goto() { return { ok: () => true, status: () => 200 }; },
              async waitForTimeout() {},
              async click(sel) { if (sel.includes("gone")) throw new Error("Timeout 10000ms exceeded"); actions.push("click " + sel); },
              async fill(sel, value) { actions.push("fill " + sel + " " + value); },
              async waitForSelector(sel) { if (sel.includes("missing")) throw new Error("Timeout 10000ms exceeded"); actions.push("wait " + sel); opened = true; },
              async screenshot({ path }) {
                writeFileSync("design/fake-actions.json", JSON.stringify(actions));
                const { button } = cfg();
                const buf = encodePng(400, 240, (x, y) => (x >= 40 && x < 192 && y >= 60 && y < 164 ? button : [243, 244, 245]));
                writeFileSync(path, buf);
                return buf;
              },
              locator(sel) { return { async evaluateAll() { return (opened ? cfg().overlay?.[sel] : undefined) ?? cfg().elements[sel] ?? []; } }; },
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

const SUBMIT = {
  tag: "button.seed-action-button",
  text: "등록",
  disabled: true,
  rect: { x: 20, y: 30, width: 76, height: 52 },
  fontSize: "18px",
  fontWeight: "700",
  color: "rgb(209, 211, 216)",
  textFrom: "span",
  backgroundColor: "rgb(243, 244, 245)",
  opacity: 1,
  backdrop: { color: "rgb(243, 244, 245)", from: "div.seed-box" },
};

async function devServer() {
  const html = `<html><head><meta name="harness-project" content="fixture-project" /></head></html>`;
  const src = `require('http').createServer((q,s)=>s.end(${JSON.stringify(html)})).listen(0,'127.0.0.1',function(){console.log(this.address().port)})`;
  const proc = spawn(process.execPath, ["-e", src]);
  const port = await new Promise((ok, no) => {
    proc.stdout.once("data", (d) => ok(String(d).trim()));
    proc.once("error", no);
  });
  return { url: `http://127.0.0.1:${port}`, port: Number(port), stop: () => proc.kill() };
}

/** 가짜 Playwright · 가짜 서버를 둔 프로젝트 → { p, run(args, fake), stop } */
async function fakeProject() {
  const p = project();
  mkdirSync(path.join(p.dir, "node_modules/playwright"), { recursive: true });
  p.write("node_modules/playwright/package.json", '{ "name": "playwright", "type": "module", "main": "index.js" }');
  p.write("node_modules/playwright/index.js", FAKE_PLAYWRIGHT);
  const server = await devServer();
  p.editJson("design/04-build/routes.json", (d) => {
    d.baseUrl = server.url;
  });
  p.editJson("design/config.json", (d) => {
    d.devPort = server.port;
  });
  const run = (args, fake = { button: [243, 244, 245], elements: { "button.submit": [SUBMIT] } }) => {
    p.write("design/fake-measure.json", JSON.stringify(fake));
    return p.run("measure.mjs", args);
  };
  return { p, run, stop: server.stop };
}

const ARGS = ["--route", "gym-list.default", "--sel", "button.submit", "--tag", "rv-24"];

test("measure PASS — 폭 · 좌표 · 글자 · 배경 · 바탕 계산값과 캡처 픽셀을 evidence 에 남김", async () => {
  const { p, run, stop } = await fakeProject();
  try {
    const res = run([...ARGS, "--phase", "before"]);
    assertPass(res);
    assert.match(res.out, /button\.submit\[0\] .* "등록" \(비활성\): 폭 76 · 높이 52 · 좌표 \(20, 30\) · 글자 18px rgb\(209, 211, 216\)/);
    assert.match(res.out, /픽셀 면 rgb\(243, 244, 245\) \/ 바탕 rgb\(243, 244, 245\) · 대비 면↔바탕 1:1/);
    const rec = JSON.parse(p.read("design/04-build/evidence/rv-24--gym-list--default--before.json"));
    assert.equal(rec.screen, "gym-list");
    assert.equal(rec.url, "/gym-list?state=default");
    assert.equal(rec.codeHash, p.run("code-hash.mjs").out.trim());
    assert.equal(rec.screenshot, "design/04-build/evidence/rv-24--gym-list--default--before.png");
    assert.ok(p.exists(rec.screenshot));
    const [e] = rec.elements;
    assert.deepEqual(e.rect, { x: 20, y: 30, width: 76, height: 52 });
    assert.equal(e.backgroundColor, "rgb(243, 244, 245)");
    assert.equal(e.backdrop.color, "rgb(243, 244, 245)");
    assert.deepEqual(e.pixel.surface, { at: { x: 26, y: 56 }, rgb: "rgb(243, 244, 245)" });
    assert.deepEqual(e.pixel.backdrop, { at: { x: 16, y: 56 }, rgb: "rgb(243, 244, 245)" });
    assert.equal(e.contrast.surfaceOnBackdrop, 1);
    assert.ok(!p.exists("design/gate-results/measure.json"), "게이트 결과 파일은 남기지 않음");
  } finally {
    stop();
  }
});

test("measure PASS — --phase after 는 before 기록과 바뀐 값을 compare 에 적음", async () => {
  const { p, run, stop } = await fakeProject();
  try {
    assertPass(run([...ARGS, "--phase", "before"]));
    const fixed = { ...SUBMIT, backgroundColor: "rgb(220, 222, 227)", rect: { ...SUBMIT.rect, width: 96 } };
    const res = run([...ARGS, "--phase", "after"], { button: [220, 222, 227], elements: { "button.submit": [fixed] } });
    assertPass(res);
    assert.match(res.out, /수정 전과 비교 \(design\/04-build\/evidence\/rv-24--gym-list--default--before\.json · 바뀐 값 3개/);
    const rec = JSON.parse(p.read("design/04-build/evidence/rv-24--gym-list--default--after.json"));
    assert.deepEqual(
      rec.compare.changes.map((c) => [c.field, c.before, c.after]),
      [
        ["rect.width", 76, 96],
        ["backgroundColor", "rgb(243, 244, 245)", "rgb(220, 222, 227)"],
        ["pixel.surface", "rgb(243, 244, 245)", "rgb(220, 222, 227)"],
      ],
    );
    assert.ok(rec.elements[0].contrast.pixelSurfaceOnBackdrop > 1);
  } finally {
    stop();
  }
});

test("measure FAIL — 선택자에 걸린 요소가 없음", async () => {
  const { p, run, stop } = await fakeProject();
  try {
    const res = run(["--route", "gym-list.default", "--sel", "button.nope"]);
    assertFail(res, /선택자 button\.nope \(0개\)\n\s+- 걸린 요소 없음/);
    assert.ok(!p.exists("design/04-build/evidence/gym-list--default.json"));
  } finally {
    stop();
  }
});

test("measure FAIL — routes.json 에 없는 화면×상태", async () => {
  const { run, stop } = await fakeProject();
  try {
    assertFail(run(["--route", "gym-list.editing", "--sel", "button.submit"]), /gym-list\.editing 줄이 routes\.json 에 없음/);
  } finally {
    stop();
  }
});

// ── 겹침 화면 안 요소 (--route {screen}.{state}.{overlay}) ──
// 실제 브라우저 연기 시험(V1-09)에서 시트 안 요소를 잴 수 없던 결함 — routes.json 의 여는 방법으로 열고 잰다

const SHEET_APPLY = { ...SUBMIT, text: "적용", disabled: false, rect: { x: 16, y: 90, width: 168, height: 20 } };
const OVERLAY_FAKE = { button: [243, 244, 245], elements: {}, overlay: { "button.apply": [SHEET_APPLY] } };

test("measure PASS — 겹침 화면을 routes.json 여는 방법대로 연 뒤 시트 안 요소를 잼", async () => {
  const { p, run, stop } = await fakeProject();
  try {
    p.addOverlays();
    const res = run(["--route", "gym-list.default.date-sheet", "--sel", "button.apply", "--tag", "rv-30"], OVERLAY_FAKE);
    assertPass(res);
    assert.match(res.out, /겹침 화면 gym-list\.default\.date-sheet \(sheet · 여는 방법 routes\.json\)/);
    assert.match(res.out, /button\.apply\[0\] .* "적용": 폭 168 · 높이 20/);
    assert.deepEqual(JSON.parse(p.read("design/fake-actions.json")), ['click [data-testid="date-chip"]', 'wait [data-testid="date-sheet"]']);
    const rec = JSON.parse(p.read("design/04-build/evidence/rv-30--gym-list--default--date-sheet.json"));
    assert.equal(rec.overlay, "date-sheet");
    assert.equal(rec.state, "default");
    assert.equal(rec.screenshot, "design/04-build/evidence/rv-30--gym-list--default--date-sheet.png");
    assert.ok(p.exists(rec.screenshot));
  } finally {
    stop();
  }
});

test("measure PASS — --phase after 는 같은 겹침 화면의 before 기록과 비교", async () => {
  const { p, run, stop } = await fakeProject();
  try {
    p.addOverlays();
    const args = ["--route", "gym-list.default.date-sheet", "--sel", "button.apply", "--tag", "rv-30"];
    assertPass(run([...args, "--phase", "before"], OVERLAY_FAKE));
    const wider = { ...OVERLAY_FAKE, overlay: { "button.apply": [{ ...SHEET_APPLY, rect: { ...SHEET_APPLY.rect, width: 180 } }] } };
    const res = run([...args, "--phase", "after"], wider);
    assertPass(res);
    assert.match(res.out, /수정 전과 비교 \(design\/04-build\/evidence\/rv-30--gym-list--default--date-sheet--before\.json · 바뀐 값 1개 — button\.apply\[0\] rect\.width 168 → 180/);
  } finally {
    stop();
  }
});

test("measure FAIL — 겹침 화면을 열지 않으면 시트 안 요소는 걸리지 않음 (세 번째 조각 없음)", async () => {
  const { p, run, stop } = await fakeProject();
  try {
    p.addOverlays();
    assertFail(run(["--route", "gym-list.default", "--sel", "button.apply"], OVERLAY_FAKE), /선택자 button\.apply \(0개\)/);
    assert.deepEqual(JSON.parse(p.read("design/fake-actions.json")), [], "겹침 화면을 열지 않음");
  } finally {
    stop();
  }
});

test("measure FAIL — routes.json 그 줄에 없는 겹침 화면", async () => {
  const { p, run, stop } = await fakeProject();
  try {
    p.addOverlays();
    const res = run(["--route", "gym-list.default.nope-sheet", "--sel", "button.apply"], OVERLAY_FAKE);
    assertFail(res, /routes\.json gym-list\.default 줄의 overlays 에 "nope-sheet" 없음 \(있는 id: date-sheet\)/);
    assert.match(res.out, /✗ 측정\n\s+- 검사할 수 없음/);
  } finally {
    stop();
  }
});

test("measure FAIL — 여는 방법이 실패하면 찍지 않고 기록하지 않음", async () => {
  const { p, run, stop } = await fakeProject();
  try {
    p.addOverlays();
    p.editJson("design/04-build/routes.json", (d) => {
      d.routes.find((rt) => rt.screen === "gym-list" && rt.state === "default").overlays[0].open.waitFor = "missing-sheet";
    });
    const res = run(["--route", "gym-list.default.date-sheet", "--sel", "button.apply"], OVERLAY_FAKE);
    assertFail(res, /겹침 화면 date-sheet 를 열지 못함 — waitFor missing-sheet 가 뜨지 않음/);
    assert.ok(!p.exists("design/04-build/evidence/gym-list--default--date-sheet.json"));
    assert.ok(!p.exists("design/04-build/evidence/gym-list--default--date-sheet.png"));
  } finally {
    stop();
  }
});

test("measure FAIL — 인자 없음 · 형식 오류", () => {
  const p = project();
  const res = p.run("measure.mjs", ["--route", "gym-list", "--tag", "rv 24"]);
  assertFail(res, /--route "gym-list" — \{screen\}\.\{state\}\[\.\{overlay\}\] 형식/);
  assert.match(res.out, /--sel 없음/);
  assert.match(res.out, /--tag "rv 24" — 영문 · 숫자 · - 만/);
});

test("measure FAIL — 프로젝트에 Playwright 없음", () => {
  const res = project().run("measure.mjs", ARGS);
  assertFail(res, /프로젝트에 playwright 가 없음/);
  assert.match(res.out, /✗ 측정\n\s+- 검사할 수 없음/);
});
