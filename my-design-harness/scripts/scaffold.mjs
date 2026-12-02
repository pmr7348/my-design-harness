#!/usr/bin/env node
/**
 * scaffold (/init) — 현재 폴더(= 프로젝트 루트)에 하네스 뼈대를 깐다. 매번 같은 결과.
 *
 *   node scripts/scaffold.mjs                 뼈대 파일 · 템플릿 복사 · 설치 · msw 워커 · Playwright 브라우저
 *   node scripts/scaffold.mjs --skip-install  뼈대 파일 · 템플릿 복사 · 개발 포트만 (npm 에 가지 않는다 — 테스트용)
 *   node scripts/scaffold.mjs --migrate-port  이미 만든 프로젝트에 개발 포트 · 프로젝트 표시만 넣는다
 *                                             (design/config.json · index.html · vite.config.* 만 고친다)
 *
 * 1. 패키지 이름 확인 — 설치할 패키지를 npm 레지스트리에서 실제로 조회한다 (없는 이름이면 아무것도 쓰지 않고 FAIL)
 * 2. 뼈대 파일 — Vite + React + TS 앱 · msw 시나리오 틀(src/mocks) · SEED CSS 진입점
 * 3. 템플릿 복사 — 플러그인 template/ 의 CLAUDE.md · PRD.md · eslint.config.js · design/
 * 3b. 개발 포트 · 프로젝트 표시 (lib/dev-port.mjs) — config.json 의 devPort(5200–5899, 프로젝트마다) · projectId,
 *     vite.config 의 server.port = devPort · strictPort: true, index.html 의 <meta name="harness-project">
 * 4. 설치 — 의존성: react · react-dom · @seed-design/react · @seed-design/css
 *           개발용: vite · @vitejs/plugin-react · typescript · @types/* · msw · playwright · eslint 묶음
 * 5. msw 워커 — public/mockServiceWorker.js (npx msw init public --save)
 * 6. Playwright 브라우저 — chromium (capture 가 쓴다)
 * 이미 있는 파일은 덮지 않고 건너뛰며, 건너뛴 목록을 출력한다.
 * (package.json 이 이미 있으면 파일은 그대로 두고 npm install 이 의존성 항목만 더한다)
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createReport } from "./lib/report.mjs";
import { PLUGIN_ROOT, abs, copyMissing, exists } from "./lib/files.mjs";
import { applyDevPort, projectName } from "./lib/dev-port.mjs";

const SKIP_INSTALL = process.argv.includes("--skip-install");
const MIGRATE_PORT = process.argv.includes("--migrate-port");

// 메이저 버전을 고정해 매번 같은 조합이 깔리게 한다 (@vitejs/plugin-react 6 ↔ vite 8 · typescript-eslint 8 ↔ typescript <6.1 · eslint-plugin-react 7 ↔ eslint 9)
export const DEPENDENCIES = ["react@^19", "react-dom@^19", "@seed-design/react@^2", "@seed-design/css@^2"];
export const DEV_DEPENDENCIES = [
  "vite@^8",
  "@vitejs/plugin-react@^6",
  "typescript@~6.0",
  "@types/react@^19",
  "@types/react-dom@^19",
  "@types/node@^24",
  "msw@^2",
  "playwright@^1",
  "eslint@^9",
  "typescript-eslint@^8",
  "eslint-plugin-react@^7",
];

const pkgName = (spec) => spec.replace(/@[^@/]*$/, "");

// ── 뼈대 파일 ─────────────────────────────────────────────────
const FILES = {
  "package.json": () =>
    JSON.stringify(
      {
        name: projectName(),
        private: true,
        version: "0.0.0",
        type: "module",
        scripts: {
          dev: "vite",
          build: "tsc -b && vite build",
          typecheck: "tsc -b",
          lint: "eslint .",
          preview: "vite preview",
        },
      },
      null,
      2,
    ) + "\n",

  "index.html": () => `<!doctype html>
<html lang="ko" data-seed-color-mode="light-only" data-seed-user-color-scheme="light">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>prototype</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,

  "vite.config.ts": () => `import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 개발 포트는 design/config.json 의 devPort 다 — /init(또는 scaffold --migrate-port)이 server.port 에 넣는다.
// strictPort: 다른 프로젝트가 그 포트를 쓰고 있으면 다른 번호로 옮기지 않고 오류 (capture 가 이 포트로 연다)
export default defineConfig({
  plugins: [react()],
});
`,

  "tsconfig.json": () =>
    JSON.stringify({ files: [], references: [{ path: "./tsconfig.app.json" }, { path: "./tsconfig.node.json" }] }, null, 2) +
    "\n",

  "tsconfig.app.json": () =>
    JSON.stringify(
      {
        compilerOptions: {
          tsBuildInfoFile: "./node_modules/.tmp/tsconfig.app.tsbuildinfo",
          target: "es2023",
          lib: ["ES2023", "DOM", "DOM.Iterable"],
          module: "esnext",
          types: ["vite/client"],
          skipLibCheck: true,
          moduleResolution: "bundler",
          allowImportingTsExtensions: true,
          resolveJsonModule: true,
          verbatimModuleSyntax: true,
          moduleDetection: "force",
          noEmit: true,
          jsx: "react-jsx",
          strict: true,
          noUnusedLocals: true,
          noUnusedParameters: true,
          erasableSyntaxOnly: true,
          noFallthroughCasesInSwitch: true,
        },
        include: ["src"],
        exclude: ["src/preview"],
      },
      null,
      2,
    ) + "\n",

  "tsconfig.node.json": () =>
    JSON.stringify(
      {
        compilerOptions: {
          tsBuildInfoFile: "./node_modules/.tmp/tsconfig.node.tsbuildinfo",
          target: "es2023",
          lib: ["ES2023"],
          types: ["node"],
          skipLibCheck: true,
          module: "nodenext",
          allowImportingTsExtensions: true,
          verbatimModuleSyntax: true,
          moduleDetection: "force",
          noEmit: true,
          strict: true,
          erasableSyntaxOnly: true,
        },
        include: ["vite.config.ts"],
      },
      null,
      2,
    ) + "\n",

  ".gitignore": () => `node_modules
dist
*.local
.DS_Store

# 비밀값 — 토큰 · 키는 .env 에만 두고 깃에 올리지 않는다 (.env.example 만 공유)
.env
.env.*
!.env.example
*.pem
*.key
.claude/settings.local.json
`,

  "src/main.tsx": () => `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@seed-design/css/all.css";
import App from "./App.tsx";

// msw 워커는 개발·캡처 모드(vite dev 서버)에서만 켠다
async function enableMocking() {
  if (!import.meta.env.DEV) return;
  const { startMocking } = await import("./mocks/browser.ts");
  await startMocking();
}

enableMocking().then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
`,

  "src/App.tsx": () => `// 화면은 prototype-builder 가 src/screens/{screen-id}/ 에 만들고 여기서 경로(/{screen-id})로 잇는다
export default function App() {
  return <main />;
}
`,

  "src/mocks/handlers.ts": () => `import type { RequestHandler } from "msw";

// 모든 화면이 공통으로 쓰는 기본 응답 (상태별 응답은 scenarios.ts)
export const handlers: RequestHandler[] = [];
`,

  "src/mocks/scenarios.ts": () => `import type { RequestHandler } from "msw";

// screen id → state id → 그 상태를 만드는 msw 핸들러
// 모든 화면×필수 상태는 /{screen-id}?state={state-id} 로 열린다 (check-coverage · capture 가 이 주소로 들어온다)
// 예)
//   "gym-list": {
//     default: [http.get("/api/gyms", () => HttpResponse.json(gyms))],
//     empty:   [http.get("/api/gyms", () => HttpResponse.json([]))],
//   },
export const scenarios: Record<string, Record<string, RequestHandler[]>> = {};
`,

  "src/mocks/browser.ts": () => `import type { RequestHandler } from "msw";
import { setupWorker } from "msw/browser";
import { handlers } from "./handlers.ts";
import { scenarios } from "./scenarios.ts";

export const worker = setupWorker(...handlers);

/** 현재 경로의 screen id 와 ?state= 로 시나리오를 건 뒤 워커를 켠다. 없는 조합이면 콘솔 오류 + default */
export async function startMocking() {
  await worker.start({ onUnhandledRequest: "bypass", quiet: true });
  const screen = location.pathname.split("/").filter(Boolean)[0] ?? "";
  const state = new URLSearchParams(location.search).get("state") ?? "default";
  const table: Partial<Record<string, Partial<Record<string, RequestHandler[]>>>> = scenarios;
  const byScreen = table[screen];
  if (!byScreen) return;
  let chosen = byScreen[state];
  if (!chosen) {
    console.error(\`[msw] 시나리오 없음: \${screen}.\${state} — default 로 엽니다\`);
    chosen = byScreen.default ?? [];
  }
  worker.use(...chosen);
}
`,
};

// ── 실행 ──────────────────────────────────────────────────────
const isWin = process.platform === "win32";

/** npm/npx 명령 → { ok, out } (출력은 마지막 몇 줄만) */
function sh(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: process.cwd(), encoding: "utf-8", shell: isWin });
  const out = `${r.stdout || ""}${r.stderr || ""}`.trim();
  return { ok: r.status === 0, out, tail: out.split("\n").slice(-6).join(" | ") };
}

function checkNames(r) {
  const specs = [...DEPENDENCIES, ...DEV_DEPENDENCIES];
  const errs = [];
  for (const spec of specs) {
    const res = sh("npm", ["view", spec, "version", "--json"]);
    let versions = null;
    try {
      versions = JSON.parse(res.out);
    } catch {}
    if (!res.ok || versions === null || (Array.isArray(versions) && !versions.length))
      errs.push(`${spec}: npm 레지스트리에서 찾지 못함 (${res.tail || "응답 없음"})`);
  }
  return r.item(`패키지 이름 확인 (npm 레지스트리 · ${specs.length}개)`, errs);
}

const r = createReport(MIGRATE_PORT ? "scaffold --migrate-port" : "scaffold", "/init", { record: false }); // 게이트가 아니라 결과 파일을 남기지 않는다
const created = [];
const skipped = [];

const cwd = path.resolve(process.cwd()).toLowerCase();
const plugin = PLUGIN_ROOT.toLowerCase();
if (cwd === plugin || cwd.startsWith(plugin + path.sep)) {
  r.item("대상 폴더", `플러그인 폴더 안에서 실행함 (${process.cwd()}) — 프로젝트 폴더에서 실행하세요`);
  r.finish();
}

/** 개발 포트 · 프로젝트 표시 (/init 과 --migrate-port 가 같은 코드) */
async function devPortStep() {
  const res = await applyDevPort();
  const label = res.devPort ? `개발 포트 · 프로젝트 표시 (devPort ${res.devPort} · ${res.projectId})` : "개발 포트 · 프로젝트 표시";
  r.item(label, res.errors);
  console.log(`고침 ${res.changed.length}개${res.changed.length ? ": " + res.changed.join(" · ") : " (이미 맞음)"}`);
}

if (MIGRATE_PORT) {
  await devPortStep();
  r.finish();
}

if (SKIP_INSTALL) r.pending("패키지 이름 확인 (npm 레지스트리)", "--skip-install");
else if (!checkNames(r)) {
  r.blocked("뼈대 파일", "패키지 이름 확인 FAIL — 아무것도 쓰지 않음");
  r.finish();
}

// 뼈대 파일
try {
  for (const [rel, make] of Object.entries(FILES)) {
    if (exists(rel)) {
      skipped.push(rel);
      continue;
    }
    mkdirSync(path.dirname(abs(rel)), { recursive: true });
    writeFileSync(abs(rel), make());
    created.push(rel);
  }
  r.item("뼈대 파일 (Vite + React + TS · msw 시나리오 틀 · SEED CSS 진입점)");
} catch (e) {
  r.item("뼈대 파일 (Vite + React + TS · msw 시나리오 틀 · SEED CSS 진입점)", `오류: ${e.message}`);
}

// 템플릿 복사
try {
  const T = path.join(PLUGIN_ROOT, "template");
  const one = (name) => {
    if (existsSync(abs(name))) skipped.push(name);
    else {
      copyFileSync(path.join(T, name), abs(name));
      created.push(name);
    }
  };
  for (const f of ["CLAUDE.md", "PRD.md", "eslint.config.js"]) one(f);
  const d = copyMissing(path.join(T, "design"), abs("design"), "design");
  created.push(...d.copied);
  skipped.push(...d.skipped);
  r.item("템플릿 복사 (CLAUDE.md · PRD.md · eslint.config.js · design/)");
} catch (e) {
  r.item("템플릿 복사 (CLAUDE.md · PRD.md · eslint.config.js · design/)", `오류: ${e.message}`);
}

await devPortStep();

if (SKIP_INSTALL) {
  for (const l of ["의존성 설치", "msw 워커 (public/mockServiceWorker.js)", "Playwright 브라우저 (chromium)"])
    r.pending(l, "--skip-install");
} else {
  const dep = sh("npm", ["install", "--no-audit", "--no-fund", ...DEPENDENCIES]);
  const dev = dep.ok ? sh("npm", ["install", "--no-audit", "--no-fund", "--save-dev", ...DEV_DEPENDENCIES]) : null;
  const installed = r.item(
    `의존성 설치 (${DEPENDENCIES.map(pkgName).join(" · ")} + 개발용 ${DEV_DEPENDENCIES.length}개)`,
    !dep.ok ? [`npm install 실패: ${dep.tail}`] : !dev.ok ? [`npm install --save-dev 실패: ${dev.tail}`] : [],
  );

  const WORKER = "public/mockServiceWorker.js";
  if (!installed) r.blocked(`msw 워커 (${WORKER})`, "설치 FAIL");
  else if (exists(WORKER)) {
    skipped.push(WORKER);
    r.item(`msw 워커 (${WORKER})`);
  } else {
    const w = sh("npx", ["--no-install", "msw", "init", "public", "--save"]);
    if (w.ok && exists(WORKER)) created.push(WORKER);
    r.item(`msw 워커 (${WORKER})`, w.ok && exists(WORKER) ? [] : [`msw init 실패: ${w.tail}`]);
  }

  if (!installed) r.blocked("Playwright 브라우저 (chromium)", "설치 FAIL");
  else {
    const pw = sh("npx", ["--no-install", "playwright", "install", "chromium"]);
    r.item("Playwright 브라우저 (chromium)", pw.ok ? [] : [`playwright install 실패: ${pw.tail}`]);
  }
}

console.log(`만듦 ${created.length}개${created.length ? ": " + created.join(" · ") : ""}`);
console.log(`건너뜀(이미 있음) ${skipped.length}개${skipped.length ? ": " + skipped.join(" · ") : ""}`);
r.finish();
