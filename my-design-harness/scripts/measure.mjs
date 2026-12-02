#!/usr/bin/env node
/**
 * measure (G4 증거) — routes.json 의 한 화면×상태를 열어 지정한 요소를 재고, 캡처와 측정값을 파일로 남긴다.
 * prototype-builder 가 fix-list 행마다 "고쳤다"의 증거로 쓴다 (육안 확인은 참고일 뿐 · retro 1번).
 *
 *   node scripts/measure.mjs --route {screen}.{state}[.{overlay}] --sel "{선택자}" [--sel …] [--tag {fix-list 행 id}] [--phase before|after]
 *
 *   예) node scripts/measure.mjs --route creator-upload.editing --sel "button:text-is('등록')" --tag rv-24 --phase before
 *       node scripts/measure.mjs --route home.default.filter-sheet --sel "[data-testid=sheet-apply]"   (시트 안 요소)
 *
 * - 겹침 화면: --route 에 세 번째 조각(overlay id)이 있으면 routes.json 그 줄의 overlays 에서 같은 id 를 찾아
 *   capture 와 같은 방법(lib/browser.mjs openOverlay · config.capture.overlaySettleMs)으로 연 뒤 찍고 잰다.
 *   그 줄에 그 겹침 화면이 없거나 열지 못하면 FAIL
 * - 선택자: Playwright 선택자 (CSS · :text-is() · :has-text() · >> nth=0 …). 한 선택자에 여럿이 걸리면 모두 잰다 (최대 10개)
 * - 잰 값 (요소마다):
 *     폭 · 높이 · 좌표 (페이지 기준 CSS px) · 글자 크기 · 굵기 · 글자색 (요소 안 첫 글자를 담은 요소 기준) ·
 *     배경색 (요소 자신의 계산값) · 불투명도 (조상까지 곱) · 바탕색 (배경을 칠한 가장 가까운 조상 · 없으면 흰 캔버스) ·
 *     실제 면 색 (배경 × 불투명도를 바탕 위에 얹은 값) ·
 *     화면 픽셀 (찍은 PNG 에서 읽음 — 면: 요소 왼쪽 안쪽 가운데 · 바탕: 요소 왼쪽 바깥 4px, 왼쪽이 모자라면 오른쪽) ·
 *     대비 (글자↔면 · 면↔바탕 · 픽셀 면↔픽셀 바탕)
 *   계산값과 픽셀을 함께 적는다 — 계산값은 "무엇을 칠했나", 픽셀은 "실제로 어떻게 보이나"
 * - 화면 크기 · 개발 서버 · 프로젝트 확인은 capture 와 같다 (lib/browser.mjs)
 * - 결과: design/04-build/evidence/{tag--}{screen}--{state}{--overlay}{--phase}.json + 같은 이름의 .png (전체 페이지 · deviceScaleFactor 2)
 *   { tool, tag, phase, screen, state, overlay, url, viewport, codeHash, measuredAt, screenshot, elements: [...], compare? }
 *   --phase after 이고 같은 이름의 before 기록이 있으면 요소별로 바뀐 값을 compare 에 적는다 (수정 전·후 쌍)
 * - 게이트 결과 파일(design/gate-results/)은 남기지 않는다 — 판정 게이트가 아니라 증거 도구다.
 *   선택자에 걸린 요소가 없거나 · 페이지 오류가 있거나 · 재는 동안 코드가 바뀌면 FAIL (exit 1)
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createReport } from "./lib/report.mjs";
import { abs, exists, readJson } from "./lib/files.mjs";
import { PATHS, loadRoutes, viewports, viewportName } from "./lib/project.mjs";
import { computeCodeHash, shortHash } from "./lib/code-hash.mjs";
import { readIdentity } from "./lib/dev-port.mjs";
import { ensureServer, loadPlaywright, openOverlay, portMismatch } from "./lib/browser.mjs";
import { arrToColor, blend, contrast, decodePng, parseColor, pixelAt, rgbText } from "./lib/pixels.mjs";

const EVIDENCE_DIR = "design/04-build/evidence";
const SCALE = 2;
const MAX_PER_SELECTOR = 10;

/** 인자 → { route, sels, tag, phase, errors } */
function parseArgs(argv) {
  const out = { sels: [], errors: [] };
  for (let i = 0; i < argv.length; i++) {
    const [k, v] = [argv[i], argv[i + 1]];
    if (!["--route", "--sel", "--tag", "--phase"].includes(k)) {
      out.errors.push(`알 수 없는 인자 "${k}"`);
      continue;
    }
    if (v === undefined || v.startsWith("--")) {
      out.errors.push(`${k} 값 없음`);
      continue;
    }
    i++;
    if (k === "--sel") out.sels.push(v);
    else out[k.slice(2)] = v;
  }
  if (!out.route) out.errors.push("--route {screen}.{state}[.{overlay}] 없음");
  else if (!/^[^.\s]+\.[^.\s]+(\.[^.\s]+)?$/.test(out.route)) out.errors.push(`--route "${out.route}" — {screen}.{state}[.{overlay}] 형식`);
  if (!out.sels.length) out.errors.push("--sel 없음 — 잴 요소의 선택자를 하나 이상");
  for (const k of ["tag", "phase"])
    if (out[k] !== undefined && !/^[a-z0-9][a-z0-9-]*$/i.test(out[k])) out.errors.push(`--${k} "${out[k]}" — 영문 · 숫자 · - 만`);
  return out;
}

/** 브라우저 안에서 도는 측정 함수 (직렬화되어 넘어간다 — 바깥 변수를 쓰지 않는다) */
function measureInPage(els) {
  const painted = (c) => {
    const m = /^rgba?\(([^)]*)\)$/.exec(c || "");
    if (!m) return !!c && c !== "transparent";
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    return p.length < 4 || parseFloat(p[3]) > 0;
  };
  const label = (e) =>
    e.tagName.toLowerCase() +
    (e.id ? "#" + e.id : "") +
    (typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "");
  return els.map((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
    });
    const tn = walker.nextNode();
    const te = tn ? tn.parentElement : el;
    const ts = getComputedStyle(te);
    let opacity = 1;
    for (let e = el; e; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity);
    let backdrop = null;
    for (let e = el.parentElement; e && !backdrop; e = e.parentElement) {
      const bg = getComputedStyle(e).backgroundColor;
      if (painted(bg)) backdrop = { color: bg, from: label(e) };
    }
    return {
      tag: label(el),
      text: (el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 40),
      disabled: el.disabled === true || el.getAttribute("aria-disabled") === "true" || el.hasAttribute("data-disabled"),
      rect: { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height },
      fontSize: ts.fontSize,
      fontWeight: ts.fontWeight,
      color: ts.color,
      textFrom: label(te),
      backgroundColor: cs.backgroundColor,
      opacity,
      backdrop: backdrop ?? { color: "rgb(255, 255, 255)", from: "칠한 조상 없음 — 흰 캔버스로 봄" },
    };
  });
}

const round = (n) => Math.round(n * 10) / 10;

/** 브라우저 측정값 + PNG → 기록할 요소 한 줄 */
function finishElement(m, img, selector, index) {
  const rect = Object.fromEntries(Object.entries(m.rect).map(([k, v]) => [k, round(v)]));
  const { x, y, width: w, height: h } = m.rect;
  const inside = { x: round(x + Math.min(6, w / 4)), y: round(y + h / 2) };
  const outside = x >= 6 ? { x: round(x - 4), y: inside.y } : { x: round(x + w + 4), y: inside.y };
  const px = (p) => rgbText(arrToColor(img ? pixelAt(img, p.x * SCALE, p.y * SCALE) : null));

  const bg = parseColor(m.backgroundColor);
  const back = parseColor(m.backdrop.color);
  const text = parseColor(m.color);
  const surface = bg && back ? blend(bg, back.a < 1 ? blend(back, { r: 255, g: 255, b: 255, a: 1 }) : back, m.opacity) : null;
  const pxIn = arrToColor(img ? pixelAt(img, inside.x * SCALE, inside.y * SCALE) : null);
  const pxOut = arrToColor(img ? pixelAt(img, outside.x * SCALE, outside.y * SCALE) : null);
  return {
    selector,
    index,
    tag: m.tag,
    text: m.text,
    disabled: m.disabled,
    rect,
    fontSize: m.fontSize,
    fontWeight: m.fontWeight,
    color: m.color,
    textFrom: m.textFrom,
    backgroundColor: m.backgroundColor,
    opacity: round(m.opacity * 100) / 100,
    backdrop: m.backdrop,
    surface: rgbText(surface),
    pixel: { surface: { at: inside, rgb: px(inside) }, backdrop: { at: outside, rgb: px(outside) } },
    contrast: {
      textOnSurface: text && surface ? contrast(blend(text, surface, m.opacity), surface) : null,
      surfaceOnBackdrop: surface && back ? contrast(surface, back.a < 1 ? blend(back, { r: 255, g: 255, b: 255, a: 1 }) : back) : null,
      pixelSurfaceOnBackdrop: pxIn && pxOut ? contrast(pxIn, pxOut) : null,
    },
  };
}

const summary = (e) =>
  `${e.selector}[${e.index}] ${e.tag}${e.text ? ` "${e.text}"` : ""}${e.disabled ? " (비활성)" : ""}: ` +
  `폭 ${e.rect.width} · 높이 ${e.rect.height} · 좌표 (${e.rect.x}, ${e.rect.y}) · 글자 ${e.fontSize} ${e.color} · ` +
  `배경 ${e.backgroundColor}${e.opacity < 1 ? ` · 불투명도 ${e.opacity}` : ""} · 바탕 ${e.backdrop.color} (${e.backdrop.from}) · ` +
  `픽셀 면 ${e.pixel.surface.rgb ?? "-"} / 바탕 ${e.pixel.backdrop.rgb ?? "-"} · 대비 면↔바탕 ${e.contrast.pixelSurfaceOnBackdrop ?? e.contrast.surfaceOnBackdrop ?? "-"}:1`;

const COMPARE_FIELDS = [
  ["rect.width", (e) => e.rect.width],
  ["rect.height", (e) => e.rect.height],
  ["rect.x", (e) => e.rect.x],
  ["rect.y", (e) => e.rect.y],
  ["fontSize", (e) => e.fontSize],
  ["fontWeight", (e) => e.fontWeight],
  ["color", (e) => e.color],
  ["backgroundColor", (e) => e.backgroundColor],
  ["opacity", (e) => e.opacity],
  ["backdrop", (e) => e.backdrop.color],
  ["pixel.surface", (e) => e.pixel.surface.rgb],
  ["pixel.backdrop", (e) => e.pixel.backdrop.rgb],
];

/** 수정 전 기록과 요소별 비교 → [{ element, field, before, after }] */
function compareRecords(before, after) {
  const key = (e) => `${e.selector}[${e.index}]`;
  const prev = new Map(before.elements.map((e) => [key(e), e]));
  const changes = [];
  for (const e of after.elements) {
    const b = prev.get(key(e));
    if (!b) {
      changes.push({ element: key(e), field: "(요소)", before: null, after: "새로 잼" });
      continue;
    }
    for (const [field, get] of COMPARE_FIELDS)
      if (JSON.stringify(get(b)) !== JSON.stringify(get(e))) changes.push({ element: key(e), field, before: get(b), after: get(e) });
  }
  for (const k of prev.keys()) if (!after.elements.some((e) => key(e) === k)) changes.push({ element: k, field: "(요소)", before: "있었음", after: null });
  return changes;
}

const args = parseArgs(process.argv.slice(2));
const r = createReport("measure", "G4", { record: false });
let server = null;
let browser = null;
try {
  await main();
} catch (e) {
  r.item("스크립트 실행", `오류: ${e.message}`);
} finally {
  try {
    await browser?.close();
  } catch {}
  server?.proc?.kill();
}
r.finish();

async function main() {
  if (!r.item("인자 (--route · --sel · --tag · --phase)", args.errors)) return;
  const [screen, state, overlayId] = args.route.split(".");
  const cell = `${screen}.${state}`;

  const pw = await loadPlaywright();
  r.item(`Playwright (프로젝트 설치${pw.name ? ` · ${pw.name}` : ""})`, pw.error ? [pw.error] : []);
  const routes = loadRoutes();
  const rt = routes.data?.routes?.find((x) => x?.screen === screen && x?.state === state);
  const re = [...routes.errors];
  if (routes.data && !rt) re.push(`${cell} 줄이 routes.json 에 없음`);
  r.item(`routes.json 에서 ${cell} 찾기${rt ? ` (${rt.url})` : ""}`, re);
  let overlay = null;
  if (overlayId !== undefined && rt) {
    overlay = (Array.isArray(rt.overlays) ? rt.overlays : []).find((o) => o?.id === overlayId) ?? null;
    const have = (Array.isArray(rt.overlays) ? rt.overlays : []).map((o) => o?.id).filter(Boolean);
    r.item(
      `겹침 화면 ${args.route}${overlay ? ` (${overlay.kind} · 여는 방법 routes.json)` : ""}`,
      overlay ? [] : [`routes.json ${cell} 줄의 overlays 에 "${overlayId}" 없음 (있는 id: ${have.join(", ") || "없음"})`],
    );
  }
  const vp = viewports();
  const vname = rt ? viewportName(rt) : null;
  const size = vname ? vp.viewports[vname] : null;
  r.item(`화면 크기${size ? ` (${vname} ${size.width}×${size.height})` : ""}`, [
    ...vp.errors,
    ...(rt && !size ? [`viewport "${vname}" 가 ${PATHS.config} 에 없음`] : []),
  ]);
  const ident = readIdentity();
  r.item(`개발 포트 · 프로젝트 표시${ident.errors.length ? "" : ` (devPort ${ident.devPort} · ${ident.projectId})`}`, ident.errors);
  if (pw.error || !rt || !size || ident.errors.length || (overlayId !== undefined && !overlay)) return r.blocked("측정", "Playwright · routes.json · 화면 크기 · 개발 포트 준비 안 됨");

  const baseUrl = routes.data.baseUrl.replace(/\/+$/, "");
  const mismatch = portMismatch(baseUrl, ident.devPort, "routes.json baseUrl");
  if (mismatch) return r.item(`개발 서버 (${baseUrl})`, mismatch);
  server = await ensureServer(baseUrl, ident.projectId);
  const how = server.reused ? "이미 열려 있던 서버" : "vite 를 띄움";
  if (!r.item(`개발 서버 (${baseUrl} · ${how})`, server.error ? [server.error] : [])) return;

  const before = computeCodeHash().hash;
  const cellName = [screen, state, overlayId].filter(Boolean).join("--");
  const base = [args.tag, cellName, args.phase].filter(Boolean).join("--");
  const shotFile = `${EVIDENCE_DIR}/${base}.png`;
  const jsonFile = `${EVIDENCE_DIR}/${base}.json`;
  mkdirSync(abs(EVIDENCE_DIR), { recursive: true });

  browser = await pw.chromium.launch();
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: SCALE });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message.split("\n")[0]));
  const settle = Number(readJson(PATHS.config).data?.capture?.settleMs) || 1000;
  const res = await page.goto(baseUrl + rt.url, { waitUntil: "load", timeout: 30_000 });
  const oe = [];
  if (res && !res.ok()) oe.push(`응답 ${res.status()}`);
  await page.waitForTimeout(settle);
  if (overlay && !oe.length) {
    const overlaySettle = Number(readJson(PATHS.config).data?.capture?.overlaySettleMs) || 300;
    try {
      await openOverlay(overlay.open, overlaySettle)(page);
    } catch (e) {
      oe.push(`겹침 화면 ${overlayId} 를 열지 못함 — ${e.message}`);
    }
  }
  const buf = oe.length ? null : await page.screenshot({ path: abs(shotFile), fullPage: true });
  if (pageErrors.length) oe.push(`페이지 오류 — ${pageErrors.join(" | ")}`);
  if (!r.item(`화면 열기${overlay ? ` · 겹침 화면 ${overlayId} 열기` : ""} · 캡처 (${rt.url} → ${shotFile})`, oe)) return;

  let img = null;
  const de = [];
  try {
    img = decodePng(Buffer.isBuffer(buf) ? buf : readFileSync(abs(shotFile)));
  } catch (e) {
    de.push(`캡처 PNG 를 읽지 못함 — ${e.message} (픽셀 값은 비워 둠)`);
  }
  r.item("캡처 픽셀 읽기", de);

  const elements = [];
  for (const sel of args.sels) {
    const found = (await page.locator(sel).evaluateAll(measureInPage)).slice(0, MAX_PER_SELECTOR);
    if (!r.item(`선택자 ${sel} (${found.length}개)`, found.length ? [] : ["걸린 요소 없음 — 선택자 · 상태를 확인"])) continue;
    found.forEach((m, i) => {
      const e = finishElement(m, img, sel, i);
      elements.push(e);
      r.item(summary(e));
    });
  }

  const after = computeCodeHash().hash;
  const record = {
    tool: "measure",
    tag: args.tag ?? null,
    phase: args.phase ?? null,
    screen,
    state,
    overlay: overlayId ?? null,
    url: rt.url,
    viewport: { name: vname, ...size, deviceScaleFactor: SCALE },
    codeHash: after,
    measuredAt: new Date().toISOString(),
    screenshot: shotFile,
    elements,
  };
  if (args.phase === "after") {
    const prevFile = `${EVIDENCE_DIR}/${[args.tag, cellName, "before"].filter(Boolean).join("--")}.json`;
    if (exists(prevFile)) {
      const prev = JSON.parse(readFileSync(abs(prevFile), "utf-8"));
      const changes = compareRecords(prev, record);
      record.compare = { against: prevFile, beforeCodeHash: prev.codeHash, changes };
      const head = changes.slice(0, 6).map((c) => `${c.element} ${c.field} ${c.before} → ${c.after}`).join(" · ");
      r.item(`수정 전과 비교 (${prevFile} · 바뀐 값 ${changes.length}개${head ? " — " + head : ""}${changes.length > 6 ? " …" : ""})`);
    } else r.item(`수정 전과 비교 (${prevFile} 없음 — 비교하지 않음)`);
  }
  const ie = [];
  if (after !== before) ie.push(`재는 동안 코드가 바뀜 (${shortHash(before)} → ${shortHash(after)}) — 다시 잰다`);
  if (!r.passed) ie.push("앞 항목이 실패해 기록을 쓰지 않음");
  if (!ie.length) writeFileSync(abs(jsonFile), JSON.stringify(record, null, 2) + "\n");
  r.item(ie.length ? "측정 기록 (쓰지 않음)" : `측정 기록 (${jsonFile} · 코드 해시 ${shortHash(after)})`, ie);
}
