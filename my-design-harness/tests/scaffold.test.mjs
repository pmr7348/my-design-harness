import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ROOT } from "./helpers.mjs";

const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function empty() {
  const d = mkdtempSync(path.join(tmpdir(), "mdh-init-"));
  dirs.push(d);
  return d;
}

const run = (cwd, args = ["--skip-install"]) => {
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/scaffold.mjs"), ...args], { cwd, encoding: "utf-8" });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
};

const SKELETON = [
  "package.json",
  "index.html",
  "vite.config.ts",
  "tsconfig.json",
  "tsconfig.app.json",
  "tsconfig.node.json",
  "src/main.tsx",
  "src/App.tsx",
  "src/mocks/browser.ts",
  "src/mocks/handlers.ts",
  "src/mocks/scenarios.ts",
];
const TEMPLATE = [
  "CLAUDE.md",
  "PRD.md",
  "eslint.config.js",
  "design/config.json",
  "design/approvals.json",
  "design/rules/ux-writing.project.md",
  "design/rules/copy-exceptions.md",
  "design/01-research/inbox/.gitkeep",
];

test("/init — 빈 폴더에 뼈대 + 템플릿 (설치는 보류)", () => {
  const d = empty();
  const res = run(d);
  assert.equal(res.code, 0, res.out);
  for (const f of [...SKELETON, ...TEMPLATE]) assert.ok(existsSync(path.join(d, f)), `${f} 없음\n${res.out}`);
  assert.match(res.out, /건너뜀\(이미 있음\) 0개/);
  assert.match(res.out, /⏸ 의존성 설치 — 보류 \(--skip-install\)/);
  assert.match(res.out, /3\/3 통과 · 보류 4 — PASS/);
  assert.equal(readFileSync(path.join(d, "CLAUDE.md"), "utf-8"), readFileSync(path.join(ROOT, "template/CLAUDE.md"), "utf-8"));
  const pkg = JSON.parse(readFileSync(path.join(d, "package.json"), "utf-8"));
  assert.equal(pkg.type, "module");
  assert.equal(pkg.scripts.build, "tsc -b && vite build");
  assert.match(readFileSync(path.join(d, "src/main.tsx"), "utf-8"), /@seed-design\/css/);
});

test("/init — 이미 있는 파일은 덮지 않고 건너뛴 목록을 출력", () => {
  const d = empty();
  writeFileSync(path.join(d, "PRD.md"), "# 내 PRD\n");
  mkdirSync(path.join(d, "design"), { recursive: true });
  writeFileSync(path.join(d, "design/config.json"), '{ "viewport": { "width": 375, "height": 812 } }');
  mkdirSync(path.join(d, "src"), { recursive: true });
  writeFileSync(path.join(d, "src/App.tsx"), "export default () => null;\n");
  const res = run(d);
  assert.equal(res.code, 0, res.out);
  assert.equal(readFileSync(path.join(d, "PRD.md"), "utf-8"), "# 내 PRD\n");
  assert.match(readFileSync(path.join(d, "design/config.json"), "utf-8"), /375/);
  assert.equal(readFileSync(path.join(d, "src/App.tsx"), "utf-8"), "export default () => null;\n");
  assert.match(res.out, /건너뜀\(이미 있음\) 3개: .*src\/App\.tsx.*PRD\.md.*design\/config\.json/);
  assert.ok(existsSync(path.join(d, "design/approvals.json")), "design/ 안의 없는 파일은 복사");
});

test("/init — 두 번 돌리면 모두 건너뜀 (매번 같은 결과)", () => {
  const d = empty();
  run(d);
  const res = run(d);
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /만듦 0개/);
  assert.match(res.out, new RegExp(`건너뜀\\(이미 있음\\) ${SKELETON.length + TEMPLATE.length + 1}개`));
});

test("/init FAIL — 플러그인 폴더 안에서 실행", () => {
  const res = run(path.join(ROOT, "tests"));
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /플러그인 폴더 안에서 실행함/);
  assert.ok(!existsSync(path.join(ROOT, "tests/package.json")));
});

// ── 개발 포트 · 프로젝트 표시 (DECISIONS S6-03) ──

const readJ = (d, f) => JSON.parse(readFileSync(path.join(d, f), "utf-8"));
const read = (d, f) => readFileSync(path.join(d, f), "utf-8");

test("/init — devPort(5200–5899) · projectId 를 config 에, 같은 포트를 vite strictPort 로, 표시를 index.html 에", () => {
  const d = empty();
  const res = run(d);
  assert.equal(res.code, 0, res.out);
  const cfg = readJ(d, "design/config.json");
  assert.ok(cfg.devPort >= 5200 && cfg.devPort <= 5899, String(cfg.devPort));
  assert.match(cfg.projectId, new RegExp(`^${path.basename(d).toLowerCase()}-[0-9a-f]{6}$`));
  assert.ok(cfg.viewports.mobile, "템플릿의 나머지 값은 그대로");
  assert.ok(read(d, "vite.config.ts").includes(`server: { port: ${cfg.devPort}, strictPort: true }`), read(d, "vite.config.ts"));
  assert.match(read(d, "index.html"), new RegExp(`<meta name="harness-project" content="${cfg.projectId}" />`));
  assert.match(res.out, new RegExp(`개발 포트 · 프로젝트 표시 \\(devPort ${cfg.devPort} · ${cfg.projectId}\\)`));
  const again = run(d);
  assert.match(again.out, /고침 0개 \(이미 맞음\)/);
  assert.equal(readJ(d, "design/config.json").devPort, cfg.devPort, "두 번째에도 같은 포트");
});

test("/init — 폴더가 다르면 표시가 다르다 (같은 이름이어도)", () => {
  const a = path.join(empty(), "shop");
  const b = path.join(empty(), "shop");
  for (const d of [a, b]) {
    mkdirSync(d);
    run(d);
  }
  assert.notEqual(readJ(a, "design/config.json").projectId, readJ(b, "design/config.json").projectId);
});

/** /init 전에 만든 프로젝트 모양 (vite 기본 5173 · 표시 없음) */
function oldProject(vite) {
  const d = empty();
  mkdirSync(path.join(d, "design"), { recursive: true });
  mkdirSync(path.join(d, "src"), { recursive: true });
  writeFileSync(path.join(d, "design/config.json"), '{ "viewports": { "mobile": { "width": 390, "height": 844 } }, "referenceSource": "uibowl" }\n');
  writeFileSync(path.join(d, "index.html"), '<!doctype html>\n<html lang="ko">\n  <head>\n    <meta charset="UTF-8" />\n    <title>prototype</title>\n  </head>\n  <body></body>\n</html>\n');
  writeFileSync(path.join(d, "vite.config.ts"), vite);
  writeFileSync(path.join(d, "src/App.tsx"), "export default () => null;\n");
  writeFileSync(path.join(d, "PRD.md"), "# 내 PRD\n");
  return d;
}

test("--migrate-port — 옛 /init 프로젝트(server.port 5173): 세 파일만 고치고 나머지는 그대로", () => {
  const d = oldProject('export default defineConfig({\n  plugins: [react()],\n  server: { port: 5173, strictPort: true },\n});\n');
  const res = run(d, ["--migrate-port"]);
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /고침 3개: design\/config\.json · index\.html · vite\.config\.ts/);
  const cfg = readJ(d, "design/config.json");
  assert.equal(cfg.referenceSource, "uibowl");
  assert.ok(read(d, "vite.config.ts").includes(`server: { port: ${cfg.devPort}, strictPort: true }`), read(d, "vite.config.ts"));
  assert.doesNotMatch(read(d, "vite.config.ts"), /5173/);
  assert.match(read(d, "index.html"), /<title>prototype<\/title>\n    <meta name="harness-project" content="[^"]+" \/>\n  <\/head>/);
  assert.equal(read(d, "src/App.tsx"), "export default () => null;\n");
  assert.equal(read(d, "PRD.md"), "# 내 PRD\n");
  for (const f of ["package.json", "CLAUDE.md", "src/main.tsx", "design/approvals.json"]) assert.ok(!existsSync(path.join(d, f)), `${f} 를 만들지 않음`);
  assert.match(run(d, ["--migrate-port"]).out, /고침 0개 \(이미 맞음\)/);
});

test("--migrate-port — server 설정이 없는 vite 설정 (vite 기본 5173 을 쓰던 프로젝트)", () => {
  const d = oldProject("import { defineConfig } from 'vite'\nimport react from '@vitejs/plugin-react'\n\nexport default defineConfig({\n  plugins: [react()]\n})\n");
  const res = run(d, ["--migrate-port"]);
  assert.equal(res.code, 0, res.out);
  const { devPort } = readJ(d, "design/config.json");
  assert.ok(read(d, "vite.config.ts").includes(`defineConfig({\n  server: { port: ${devPort}, strictPort: true },\n  plugins`), read(d, "vite.config.ts"));
});

test("--migrate-port — strictPort: false 는 true 로 · 이미 있는 devPort 는 유지", () => {
  const d = oldProject("export default defineConfig({\n  server: { host: true, port: 3000, strictPort: false },\n});\n");
  writeFileSync(path.join(d, "design/config.json"), '{ "devPort": 5444, "projectId": "keep-me" }\n');
  const res = run(d, ["--migrate-port"]);
  assert.equal(res.code, 0, res.out);
  assert.match(read(d, "vite.config.ts"), /server: \{ host: true, port: 5444, strictPort: true \}/);
  assert.match(read(d, "index.html"), /content="keep-me"/);
  assert.match(res.out, /고침 2개: index\.html · vite\.config\.ts/);
});

test("--migrate-port FAIL — design/config.json 없음 (/init 먼저)", () => {
  const d = empty();
  const res = run(d, ["--migrate-port"]);
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /design\/config\.json 없음 — \/init 먼저/);
});
