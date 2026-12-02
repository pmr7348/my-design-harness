/**
 * scripts/lib/dev-port.mjs — 프로젝트별 개발 포트 · 프로젝트 표시 (DECISIONS S6-03).
 *
 * 다른 프로젝트의 개발 서버가 같은 포트(특히 vite 기본 5173)를 차지하면 capture 가 엉뚱한 화면을 찍는다. 그래서:
 *   - design/config.json 의 devPort(프로젝트마다 고유) · projectId(프로젝트 표시)
 *   - vite.config.* 의 server: { port: devPort, strictPort: true } — 겹치면 다른 번호로 옮기지 않고 오류
 *   - 루트 index.html 의 <meta name="harness-project" content="{projectId}" /> — capture 가 서버의 / 를 받아 대조
 * applyDevPort() 는 scaffold(/init) 와 scaffold --migrate-port 가 같이 부른다 (이 세 파일만 고친다).
 */
import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { abs, exists, readJson } from "./files.mjs";

export const CONFIG = "design/config.json";
export const MARKER = "harness-project";
export const PORT_MIN = 5200;
export const PORT_SPAN = 700; // 5200–5899
const VITE_CONFIGS = ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"];

const sha = (s) => createHash("sha256").update(s).digest("hex");

/** 폴더 이름 → 패키지 이름 형식 */
export function projectName(dir = process.cwd()) {
  const n = path
    .basename(dir)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-._]+|[-._]+$/g, "");
  return n || "prototype";
}

/** 새 프로젝트 표시 — 폴더 이름 + 절대 경로 해시 6자 (같은 이름의 다른 폴더와도 다르다) */
export const newProjectId = (dir = process.cwd()) => `${projectName(dir)}-${sha(path.resolve(dir).toLowerCase()).slice(0, 6)}`;

const validPort = (p) => Number.isInteger(p) && p > 0 && p < 65536;
const validId = (s) => typeof s === "string" && /^[a-z0-9][a-z0-9._-]*$/.test(s);

/** html 의 프로젝트 표시 → 문자열 | null */
export function markerOf(html) {
  const m = String(html).match(/<meta\s+name=["']harness-project["']\s+content=["']([^"']*)["']/i);
  return m ? m[1] : null;
}

const markerTag = (id) => `<meta name="${MARKER}" content="${id}" />`;

/** 이 프로젝트의 개발 포트 · 표시 → { devPort, projectId, errors: [] } (capture 가 쓴다) */
export function readIdentity() {
  const { data, error } = readJson(CONFIG);
  const errors = [];
  const hint = "— scaffold --migrate-port 로 넣는다";
  if (error) return { errors: [`${error} ${hint}`] };
  if (!validPort(data?.devPort)) errors.push(`${CONFIG} 에 devPort 없음 ${hint}`);
  if (!validId(data?.projectId)) errors.push(`${CONFIG} 에 projectId 없음 ${hint}`);
  const html = exists("index.html") ? readFileSync(abs("index.html"), "utf-8") : null;
  if (html === null) errors.push("index.html 없음 — /init 먼저");
  else if (validId(data?.projectId)) {
    const mark = markerOf(html);
    if (mark === null) errors.push(`index.html 에 프로젝트 표시(<meta name="${MARKER}">) 없음 ${hint}`);
    else if (mark !== data.projectId) errors.push(`index.html 의 프로젝트 표시 "${mark}" ≠ config projectId "${data.projectId}" ${hint}`);
  }
  return { devPort: data?.devPort, projectId: data?.projectId, errors };
}

/** 그 포트를 지금 누가 쓰고 있는가 (127.0.0.1 · ::1 둘 다 본다) */
async function portBusy(port) {
  const tryHost = (host) =>
    new Promise((resolve) => {
      const s = createServer();
      s.once("error", (e) => resolve(e.code === "EADDRINUSE" || e.code === "EACCES"));
      s.listen({ port, host, exclusive: true }, () => s.close(() => resolve(false)));
    });
  return (await tryHost("127.0.0.1")) || (await tryHost("::1"));
}

/** 표시에서 정해지는 포트부터, 지금 쓰이는 포트는 건너뛰고 고른다 (5173 은 쓰지 않는다 — vite 기본값) */
export async function pickPort(projectId) {
  const start = parseInt(sha(projectId).slice(0, 8), 16) % PORT_SPAN;
  for (let i = 0; i < PORT_SPAN; i++) {
    const port = PORT_MIN + ((start + i) % PORT_SPAN);
    if (!(await portBusy(port))) return port;
  }
  return null;
}

/** vite 설정 글 → port · strictPort 를 넣은 글 | null (고칠 자리를 못 찾음) */
export function patchViteConfig(text, port) {
  const server = text.match(/server\s*:\s*\{([^{}]*)\}/);
  if (server) {
    let body = server[1];
    body = /\bport\s*:/.test(body) ? body.replace(/\bport\s*:\s*[^,}\s]+/, `port: ${port}`) : ` port: ${port},${body}`;
    body = /\bstrictPort\s*:/.test(body)
      ? body.replace(/\bstrictPort\s*:\s*[^,}\s]+/, "strictPort: true")
      : body.replace(/(\bport\s*:\s*\d+)/, "$1, strictPort: true");
    return text.replace(server[0], `server: {${body}}`);
  }
  const open = text.match(/defineConfig\(\s*\{[ \t]*\n?/);
  if (!open) return null;
  return text.replace(open[0], `${open[0].endsWith("\n") ? open[0] : open[0] + "\n"}  server: { port: ${port}, strictPort: true },\n`);
}

/** vite 설정 글에 적힌 port · strictPort */
const viteSays = (text) => ({
  port: Number(text.match(/server\s*:\s*\{[^{}]*\bport\s*:\s*(\d+)/)?.[1]),
  strict: /server\s*:\s*\{[^{}]*\bstrictPort\s*:\s*true/.test(text),
});

/**
 * config.json · index.html · vite.config.* 에 devPort · 프로젝트 표시를 넣는다 (이미 맞으면 건드리지 않음 — 매번 같은 결과).
 * → { devPort, projectId, changed: [파일], errors: [] }
 */
export async function applyDevPort() {
  const errors = [];
  const changed = [];
  const { data, error } = readJson(CONFIG);
  if (error) return { changed, errors: [`${error} — /init 먼저`] };

  const cfg = { ...data };
  if (!validId(cfg.projectId)) cfg.projectId = newProjectId();
  if (!validPort(cfg.devPort)) {
    const port = await pickPort(cfg.projectId);
    if (port === null) return { changed, errors: [`${PORT_MIN}–${PORT_MIN + PORT_SPAN - 1} 에 빈 포트가 없음`] };
    cfg.devPort = port;
  }
  if (cfg.devPort !== data.devPort || cfg.projectId !== data.projectId) {
    // 두 키가 아예 없으면 맨 앞에 글로 끼워 넣는다 (나머지 모양은 그대로) · 틀린 값이 있으면 다시 쓴다
    const text = readFileSync(abs(CONFIG), "utf-8");
    const fresh = !("devPort" in data) && !("projectId" in data) && /^\s*\{/.test(text);
    let out = fresh
      ? text.replace(/^(\s*)\{/, `$1{\n  "projectId": ${JSON.stringify(cfg.projectId)},\n  "devPort": ${cfg.devPort},`).replace(/,\s*\}\s*$/, "\n}\n")
      : null;
    try {
      JSON.parse(out);
    } catch {
      out = JSON.stringify(cfg, null, 2) + "\n";
    }
    writeFileSync(abs(CONFIG), out);
    changed.push(CONFIG);
  }

  // index.html — 프로젝트 표시
  if (!exists("index.html")) errors.push("index.html 없음");
  else {
    const html = readFileSync(abs("index.html"), "utf-8");
    const mark = markerOf(html);
    let out = html;
    if (mark === null) {
      if (!/<\/head>/i.test(html)) errors.push("index.html 에 </head> 없음 — 표시를 넣을 자리를 찾지 못함");
      else out = html.replace(/([ \t]*)<\/head>/i, (m, indent) => `${indent}  ${markerTag(cfg.projectId)}\n${m}`);
    } else if (mark !== cfg.projectId)
      out = html.replace(/(<meta\s+name=["']harness-project["']\s+content=["'])[^"']*(["'])/i, `$1${cfg.projectId}$2`);
    if (out !== html) {
      writeFileSync(abs("index.html"), out);
      changed.push("index.html");
    }
  }

  // vite.config.* — port · strictPort
  const vc = VITE_CONFIGS.find(exists);
  if (!vc) errors.push("vite.config.* 없음");
  else {
    const text = readFileSync(abs(vc), "utf-8");
    const now = viteSays(text);
    if (now.port !== cfg.devPort || !now.strict) {
      const out = patchViteConfig(text, cfg.devPort);
      if (out === null) errors.push(`${vc}: defineConfig({ … }) 를 찾지 못함 — server: { port: ${cfg.devPort}, strictPort: true } 를 직접 넣는다`);
      else {
        writeFileSync(abs(vc), out);
        changed.push(vc);
      }
    }
  }
  return { devPort: cfg.devPort, projectId: cfg.projectId, changed, errors };
}
