#!/usr/bin/env node
/**
 * capture (G4) — routes.json 의 모든 화면×상태(와 그 겹침 화면)를 프로젝트에 설치된 Playwright 로 캡처하고 코드 해시를 남긴다.
 *
 *   node scripts/capture.mjs
 *
 * - Playwright: 프로젝트의 node_modules 에서 찾는다 (playwright → @playwright/test). 플러그인은 의존성을 갖지 않는다
 * - 화면 크기: 줄마다 routes.json 의 viewport 이름(없으면 mobile)을 design/config.json 의 viewports 에서 찾아 그 크기로
 *   (옛 단일 viewport 형식은 mobile · 설정이 없으면 mobile 390×844) · deviceScaleFactor 2 · 전체 페이지.
 *   config 에 없는 이름이면 그 장은 FAIL
 * - 개발 포트 · 프로젝트 표시 (lib/dev-port.mjs · DECISIONS S6-03): design/config.json 의 devPort · projectId 와
 *   index.html 의 <meta name="harness-project"> 가 있어야 한다 (없으면 scaffold --migrate-port)
 * - 개발 서버: routes.json 의 baseUrl — 포트가 devPort 와 다르면 FAIL. 이미 열려 있으면 그 서버의 / 를 받아
 *   프로젝트 표시가 이 프로젝트인지 확인한다 (다르거나 없으면 FAIL — "다른 프로젝트 서버가 이 포트를 쓰고 있음").
 *   열려 있지 않으면 프로젝트의 vite 를 devPort 로 띄웠다가(같은 확인) 끝나면 닫는다
 * - 장마다: 주소를 열고(load) 잠시 기다린 뒤(config.capture.settleMs · 기본 1000ms) 찍는다.
 *   페이지 오류(uncaught exception) · 응답 실패가 있으면 그 장은 FAIL
 * - 겹침 화면: 줄에 overlays(screens.json 필수 상태의 겹침 화면을 옮긴 것)가 있으면 겹침 화면마다 새로 그 주소를 열고
 *   (load · settleMs) open.steps 를 차례로 한다 — { click: testid } 는 누르기 · { fill: testid, value } 는 입력.
 *   그다음 open.waitFor 요소가 보일 때까지 기다리고(최대 10초) config.capture.overlaySettleMs(기본 300ms) 뒤 찍는다.
 *   요소는 [data-testid="{값}"] 로 찾는다. 못 찾거나 안 뜨면 그 장은 FAIL
 * - 결과: design/04-build/captures/{screen}--{state}.png · 겹침 화면은 {screen}--{state}--{overlay}.png + captures/index.json
 *   { codeHash, capturedAt, viewports: { 이름: { width, height } }(쓴 것만), baseUrl,
 *     captures: [{ screen, state, url, file, viewport: 이름 }, { screen, state, overlay, kind, url, file, viewport }] }
 *   코드 해시(lib/code-hash.mjs)는 캡처 전후로 계산해 같아야 한다 (찍는 동안 코드가 바뀌면 FAIL).
 *   한 장이라도 실패하면 index.json 을 쓰지 않는다 (옛 index.json · 옛 png 는 시작할 때 지운다).
 *
 *   node scripts/capture.mjs --preview      P3 대표 2안(시안) 캡처 — ux-auditor 시안 검수(/audit preview)의 입력
 *
 * - 대상: direction.md 의 안 × 제목의 대표 화면(`# 방향 — 대표 화면 {id}[ · {id} …]`)마다
 *   `/{코드 경로}/index.html?screen={id}` (예: /src/preview/a/index.html?screen=store-home — vite 가 그대로 연다).
 *   rules-builder 가 안마다 index.html 진입 파일을 만들고, 대표 화면이 여럿이면 ?screen= 으로 화면을 고르게 한다.
 *   진입 파일이 없으면 그 안은 FAIL
 * - 화면 크기: 대표 화면마다 screens.json 의 viewport (없으면 mobile)
 * - 개발 서버: routes.json 이 있으면 그 baseUrl, 없으면 http://localhost:{devPort} — 확인 방식은 위와 같다
 * - 결과: design/05-review/preview/{안 소문자}--{screen}.png + preview/index.json
 *   { previewHash, capturedAt, screens, viewports(쓴 것만), baseUrl, captures: [{ variant, screen, url, file, viewport }] }
 *   시안 해시(src/preview/ + config.json)는 캡처 전후로 같아야 한다. 실패가 있으면 index.json 을 쓰지 않는다.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createReport } from "./lib/report.mjs";
import { abs, exists, isDir, readJson } from "./lib/files.mjs";
import { PATHS, loadRoutes, loadScreens, directionVariants, viewports, viewportName } from "./lib/project.mjs";
import { computeCodeHash, computePreviewHash, shortHash } from "./lib/code-hash.mjs";
import { readIdentity } from "./lib/dev-port.mjs";
import { ensureServer, loadPlaywright, openOverlay, portMismatch } from "./lib/browser.mjs";

function clearOld(dir) {
  if (!isDir(dir)) return;
  for (const f of readdirSync(abs(dir)))
    if (f === "index.json" || f.endsWith(".png")) rmSync(path.join(abs(dir), f), { force: true });
}

/** 한 장 찍기 → 오류 문구 | null (페이지 오류가 있으면 파일을 지운다) · act: 찍기 전 조작(겹침 화면 열기) */
async function shoot(context, url, file, settle, act) {
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message.split("\n")[0]));
  try {
    const res = await page.goto(url, { waitUntil: "load", timeout: 30_000 });
    if (res && !res.ok()) throw new Error(`응답 ${res.status()}`);
    await page.waitForTimeout(settle);
    if (act) await act(page);
    await page.screenshot({ path: abs(file), fullPage: true });
    if (pageErrors.length) {
      rmSync(abs(file), { force: true });
      return `페이지 오류 — ${pageErrors.join(" | ")}`;
    }
    return null;
  } catch (e) {
    return `캡처 실패 — ${e.message.split("\n")[0]}`;
  } finally {
    await page.close();
  }
}

const PREVIEW = process.argv.includes("--preview");

/** 포트 확인 → 서버 열기(또는 이미 열린 서버) → 프로젝트 표시 확인 → "개발 서버" 항목. 통과하면 true */
async function openServer(ident, baseUrl, where) {
  const mismatch = portMismatch(baseUrl, ident.devPort, where);
  if (mismatch) return r.item(`개발 서버 (${baseUrl})`, mismatch);
  server = await ensureServer(baseUrl, ident.projectId);
  const how = server.reused ? "이미 열려 있던 서버" : "vite 를 띄움";
  return r.item(`개발 서버 (${baseUrl} · ${how}${server.error ? "" : " · 프로젝트 " + ident.projectId + " 확인"})`, server.error ? [server.error] : []);
}

/** P3 대표 2안 캡처 (--preview) */
async function capturePreview(pw, vp, settle, ident) {
  const dir = directionVariants();
  const de = [];
  if (dir.error) de.push(`${dir.error} — rules-builder(/rules) 가 2안과 함께 쓴다`);
  else {
    if (!dir.screens.length) de.push("제목에 대표 화면 id 없음 — `# 방향 — 대표 화면 {screen id}[ · {screen id}]`");
    if (!dir.variants.length) de.push("| 안 | 코드 경로 | 표에 안이 없음");
    for (const v of dir.variants)
      if (!exists(`${v.path}/index.html`)) de.push(`${v.name}안: ${v.path}/index.html 없음 — 시안 진입 파일 (rules-builder)`);
  }
  const screenIds = dir.screens ?? [];
  r.item(`direction.md 시안 목록 (${dir.variants?.length ?? 0}안${screenIds.length ? " · 대표 화면 " + screenIds.join(" · ") : ""})`, de);

  // 대표 화면마다 화면 크기 (screens.json viewport → config)
  const { data: contract } = loadScreens();
  const ve = [];
  const sizes = new Map(); // screen id → { name, size }
  for (const id of screenIds) {
    const screen = contract?.screens?.find((s) => s?.id === id);
    const name = viewportName(screen);
    const size = vp.viewports[name];
    if (!screen) ve.push(`대표 화면 ${id} 이 screens.json 에 없음`);
    else if (!size) ve.push(`${id}: viewport "${name}" 가 ${PATHS.config} 에 없음 (있는 이름: ${Object.keys(vp.viewports).join(", ") || "없음"})`);
    else sizes.set(id, { name, size });
  }
  const sizeText = [...sizes].map(([id, s]) => `${id} ${s.name} ${s.size.width}×${s.size.height}`).join(" · ");
  r.item(`시안 화면 크기 (${sizeText || "없음"})`, ve);

  if (pw.error || de.length || ve.length || ident.errors.length) {
    r.blocked("개발 서버", "Playwright · 개발 포트 · direction.md · 화면 크기 준비 안 됨");
    r.blocked("시안 캡처", "준비 안 됨");
    r.blocked("캡처 중 시안 변경 없음 · preview/index.json 기록", "캡처하지 않음");
    return;
  }
  const routes = loadRoutes();
  const baseUrl = (routes.errors.length ? `http://localhost:${ident.devPort}` : routes.data.baseUrl).replace(/\/+$/, "");
  if (!(await openServer(ident, baseUrl, "routes.json baseUrl"))) {
    r.blocked("시안 캡처", "개발 서버 없음");
    r.blocked("캡처 중 시안 변경 없음 · preview/index.json 기록", "캡처하지 않음");
    return;
  }
  const before = computePreviewHash().hash;
  clearOld(PATHS.previewCaptures);
  mkdirSync(abs(PATHS.previewCaptures), { recursive: true });
  browser = await pw.chromium.launch();
  const contexts = new Map(); // 화면 크기 이름 → 브라우저 context
  const used = {};
  const shots = [];
  const errs = [];
  for (const v of dir.variants)
    for (const [id, { name, size }] of sizes) {
      if (!contexts.has(name)) contexts.set(name, await browser.newContext({ viewport: size, deviceScaleFactor: 2 }));
      used[name] = size;
      const url = `/${v.path}/index.html?screen=${id}`;
      const file = `${PATHS.previewCaptures}/${v.name.toLowerCase()}--${id}.png`;
      const err = await shoot(contexts.get(name), baseUrl + url, file, settle);
      if (err) errs.push(`${v.name}안 ${id}: ${url} ${err}`);
      else shots.push({ variant: v.name, screen: id, url, file, viewport: name });
    }
  r.item(`시안 캡처 (${shots.length}/${dir.variants.length * sizes.size}장 · ${sizeText})`, errs);

  const after = computePreviewHash().hash;
  const ie = [];
  if (after !== before) ie.push(`캡처하는 동안 시안이 바뀜 (${shortHash(before)} → ${shortHash(after)}) — 다시 캡처`);
  if (!errs.length && !ie.length) {
    const index = { previewHash: after, capturedAt: new Date().toISOString(), screens: screenIds, viewports: used, baseUrl, captures: shots };
    writeFileSync(abs(PATHS.previewIndex), JSON.stringify(index, null, 2) + "\n");
  }
  r.item(
    errs.length || ie.length ? "캡처 중 시안 변경 없음 · preview/index.json 기록 (쓰지 않음)" : `캡처 중 시안 변경 없음 · preview/index.json 기록 (시안 해시 ${after})`,
    errs.length ? [...ie, "캡처 실패가 있어 index.json 을 쓰지 않음"] : ie,
  );
}

const r = createReport(PREVIEW ? "capture --preview" : "capture", PREVIEW ? "G3" : "G4");
let server = null;
let browser = null;
try {
  const pw = await loadPlaywright();
  r.item(`Playwright (프로젝트 설치${pw.name ? ` · ${pw.name}` : ""})`, pw.error ? [pw.error] : []);
  const vp = viewports();
  r.item(`화면 크기 목록 (${Object.entries(vp.viewports).map(([n, v]) => `${n} ${v.width}×${v.height}`).join(" · ") || "없음"}${vp.note ? " · " + vp.note : ""})`, vp.errors);
  const settle = Number(readJson(PATHS.config).data?.capture?.settleMs) || 1000;
  const ident = readIdentity();
  r.item(`개발 포트 · 프로젝트 표시${ident.errors.length ? "" : ` (devPort ${ident.devPort} · ${ident.projectId})`}`, ident.errors);
  if (PREVIEW) await capturePreview(pw, vp, settle, ident);
  else await captureRoutes(pw, vp, settle, ident, Number(readJson(PATHS.config).data?.capture?.overlaySettleMs) || 300);
} catch (e) {
  r.item("스크립트 실행", `오류: ${e.message}`);
} finally {
  try {
    await browser?.close();
  } catch {}
  server?.proc?.kill();
}
r.finish();

/** P4 화면×상태 캡처 (routes.json) · 줄의 overlays 마다 겹침 화면도 */
async function captureRoutes(pw, vp, settle, ident, overlaySettle) {
  const routes = loadRoutes();
  r.item(`routes.json 형식 (${routes.data?.routes?.length ?? 0}줄)`, routes.errors);
  if (pw.error || routes.errors.length || !routes.data.routes.length || ident.errors.length) {
    r.blocked("개발 서버", "Playwright · 개발 포트 · routes.json 준비 안 됨");
    r.blocked("화면×상태 캡처", "Playwright · 개발 포트 · routes.json 준비 안 됨");
    r.blocked("캡처 중 코드 변경 없음 · index.json 기록", "캡처하지 않음");
  } else {
    const baseUrl = routes.data.baseUrl.replace(/\/+$/, "");
    if (!(await openServer(ident, baseUrl, "routes.json baseUrl"))) {
      r.blocked("화면×상태 캡처", "개발 서버 없음");
      r.blocked("캡처 중 코드 변경 없음 · index.json 기록", "캡처하지 않음");
    } else {
      const before = computeCodeHash().hash;
      clearOld(PATHS.captures);
      mkdirSync(abs(PATHS.captures), { recursive: true });
      browser = await pw.chromium.launch();
      const contexts = new Map(); // 화면 크기 이름 → 브라우저 context
      const used = {};
      const shots = [];
      const errs = [];
      let want = 0;
      let overlayWant = 0;
      for (const rt of routes.data.routes) {
        const overlays = Array.isArray(rt.overlays) ? rt.overlays : [];
        want += 1 + overlays.length;
        overlayWant += overlays.length;
        const file = `${PATHS.captures}/${rt.screen}--${rt.state}.png`;
        const name = viewportName(rt);
        const size = vp.viewports[name];
        if (!size) {
          errs.push(`${rt.screen}.${rt.state}${overlays.length ? ` (겹침 화면 ${overlays.length}개 포함)` : ""}: viewport "${name}" 가 ${PATHS.config} 에 없음 (있는 이름: ${Object.keys(vp.viewports).join(", ") || "없음"})`);
          continue;
        }
        if (!contexts.has(name)) contexts.set(name, await browser.newContext({ viewport: size, deviceScaleFactor: 2 }));
        used[name] = size;
        const err = await shoot(contexts.get(name), baseUrl + rt.url, file, settle);
        if (!err) shots.push({ screen: rt.screen, state: rt.state, url: rt.url, file, viewport: name });
        else if (err.startsWith("페이지 오류")) errs.push(`${rt.screen}.${rt.state}: ${err}`);
        else errs.push(`${rt.screen}.${rt.state}: ${rt.url} ${err}`);
        for (const o of overlays) {
          const at = `${rt.screen}.${rt.state}.${o?.id}`;
          const oFile = `${PATHS.captures}/${rt.screen}--${rt.state}--${o?.id}.png`;
          const oErr = await shoot(contexts.get(name), baseUrl + rt.url, oFile, settle, openOverlay(o?.open, overlaySettle));
          if (!oErr) shots.push({ screen: rt.screen, state: rt.state, overlay: o.id, kind: o.kind, url: rt.url, file: oFile, viewport: name });
          else errs.push(`${at} (겹침 화면): ${oErr}`);
        }
      }
      const sizes = Object.entries(used).map(([n, v]) => `${n} ${v.width}×${v.height}`).join(" · ");
      r.item(`화면×상태 캡처 (${shots.length}/${want}장${overlayWant ? ` · 겹침 화면 ${shots.filter((c) => c.overlay).length}/${overlayWant}` : ""}${sizes ? " · " + sizes : ""})`, errs);

      const after = computeCodeHash().hash;
      const ie = [];
      if (after !== before) ie.push(`캡처하는 동안 코드가 바뀜 (${shortHash(before)} → ${shortHash(after)}) — 다시 캡처`);
      if (!errs.length && !ie.length) {
        const index = { codeHash: after, capturedAt: new Date().toISOString(), viewports: used, baseUrl, captures: shots };
        writeFileSync(abs(PATHS.capturesIndex), JSON.stringify(index, null, 2) + "\n");
      }
      r.item(
        errs.length || ie.length ? "캡처 중 코드 변경 없음 · index.json 기록 (쓰지 않음)" : `캡처 중 코드 변경 없음 · index.json 기록 (코드 해시 ${after})`,
        errs.length ? [...ie, "캡처 실패가 있어 index.json 을 쓰지 않음"] : ie,
      );
    }
  }
}
