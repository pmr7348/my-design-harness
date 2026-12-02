/**
 * scripts/lib/browser.mjs — 프로젝트의 Playwright 찾기 · 개발 서버 열기(또는 이미 열린 서버 확인) · 겹침 화면 열기.
 * capture · measure 가 같이 쓴다. 규칙은 capture.mjs 머리 주석(DECISIONS S6-03)과 같다.
 */
import { spawn } from "node:child_process";
import http from "node:http";
import https from "node:https";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { abs, exists } from "./files.mjs";
import { PATHS } from "./project.mjs";
import { markerOf } from "./dev-port.mjs";

const VITE_BIN = "node_modules/vite/bin/vite.js";
const SERVER_TIMEOUT = 60_000;

export async function loadPlaywright() {
  const req = createRequire(abs("package.json"));
  for (const name of ["playwright", "@playwright/test"]) {
    try {
      const mod = await import(pathToFileURL(req.resolve(name)).href);
      const chromium = mod.chromium ?? mod.default?.chromium;
      if (chromium) return { chromium, name };
    } catch {}
  }
  return { error: "프로젝트에 playwright 가 없음 — /init 으로 설치 먼저" };
}

/**
 * GET → { status, body } | null — 연결을 다시 쓰지 않는다 (agent: false).
 * fetch 는 keep-alive 소켓을 남겨, 곧바로 process.exit 하면 Windows 에서 Node 가 죽는다 (UV_HANDLE_CLOSING)
 */
function httpGet(url, timeout) {
  return new Promise((resolve) => {
    const req = (url.startsWith("https:") ? https : http).get(url, { agent: false, timeout }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (d) => (body += d));
      res.on("end", () => resolve({ status: res.statusCode, body }));
      res.on("error", () => resolve(null));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
  });
}

async function reachable(url) {
  const res = await httpGet(url, 2000);
  return !!res && res.status < 500;
}

/** 서버의 / 에 적힌 프로젝트 표시 → 문자열 | null */
async function serverProject(baseUrl) {
  const res = await httpGet(baseUrl + "/", 5000);
  return res ? markerOf(res.body) : null;
}

/** baseUrl 의 포트가 config devPort 와 다르면 오류 문구 */
export function portMismatch(baseUrl, devPort, where) {
  const u = new URL(baseUrl);
  const port = Number(u.port || (u.protocol === "https:" ? 443 : 80));
  return port === devPort ? null : `${where} ${baseUrl} 의 포트 ${port} ≠ ${PATHS.config} devPort ${devPort} — http://localhost:${devPort} 로 맞춘다`;
}

const testid = (id) => `[data-testid="${id}"]`;

/**
 * 겹침 화면 열기 — open.steps 차례로({ click } 누르기 · { fill, value } 입력) → waitFor 요소가 보일 때까지(최대 10초)
 * → overlaySettle 만큼 더 기다림. 요소는 [data-testid="{값}"]. 실패하면 이유를 담아 throw
 * capture(겹침 화면 캡처) · measure(--route {screen}.{state}.{overlay})가 같이 쓴다 — 두 곳이 갈라지면 찍힌 것과 잰 것이 달라진다
 */
export function openOverlay(open, overlaySettle) {
  return async (page) => {
    for (const [i, st] of (open?.steps ?? []).entries()) {
      const what = st?.click !== undefined ? `click ${st.click}` : `fill ${st?.fill}`;
      try {
        if (st?.click !== undefined) await page.click(testid(st.click), { timeout: 10_000 });
        else await page.fill(testid(st.fill), String(st.value ?? ""), { timeout: 10_000 });
      } catch (e) {
        throw new Error(`open.steps[${i}] ${what} 실패 — ${e.message.split("\n")[0]}`);
      }
    }
    try {
      await page.waitForSelector(testid(open?.waitFor), { state: "visible", timeout: 10_000 });
    } catch (e) {
      throw new Error(`waitFor ${open?.waitFor} 가 뜨지 않음 — ${e.message.split("\n")[0]}`);
    }
    await page.waitForTimeout(overlaySettle);
  };
}

/**
 * baseUrl 에 서버가 없으면 vite 를 띄우고(끝나면 끈다), 있든 띄웠든 그 서버가 이 프로젝트인지 표시로 확인한다
 * → { proc?, reused, error? }
 */
export async function ensureServer(baseUrl, projectId) {
  const res = await startOrReuse(baseUrl);
  if (res.error) return res;
  const who = await serverProject(baseUrl);
  if (who !== projectId)
    res.error =
      who === null
        ? `다른 프로젝트 서버가 이 포트를 쓰고 있음 — ${baseUrl} 의 서버에 프로젝트 표시가 없음 (이 프로젝트 "${projectId}"). 그 서버를 끄고 다시`
        : `다른 프로젝트 서버가 이 포트를 쓰고 있음 — 서버 "${who}" ≠ 이 프로젝트 "${projectId}". 그 서버를 끄고 다시`;
  return res;
}

async function startOrReuse(baseUrl) {
  if (await reachable(baseUrl)) return { reused: true };
  if (!exists(VITE_BIN)) return { error: `${baseUrl} 에 서버가 없고 ${VITE_BIN} 도 없음 — /init 먼저` };
  const u = new URL(baseUrl);
  const port = u.port || (u.protocol === "https:" ? "443" : "80");
  const proc = spawn(process.execPath, [abs(VITE_BIN), "--port", port, "--strictPort", "--host", u.hostname], {
    cwd: process.cwd(),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  const until = Date.now() + SERVER_TIMEOUT;
  while (Date.now() < until) {
    if (proc.exitCode !== null) break;
    if (await reachable(baseUrl)) return { proc, reused: false };
    await new Promise((r) => setTimeout(r, 300));
  }
  proc.kill();
  return { error: `vite 개발 서버를 ${baseUrl} 로 띄우지 못함: ${log.trim().split("\n").slice(-3).join(" | ") || "시간 초과"}` };
}

