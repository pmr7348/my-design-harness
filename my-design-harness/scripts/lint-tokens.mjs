#!/usr/bin/env node
/**
 * lint-tokens (G4 lint) — 앱 코드(src/, preview · mocks 제외)가 확정 규칙 밖의 값·부품을 쓰지 않는지.
 *
 *   node scripts/lint-tokens.mjs
 *
 * - JSX 안 문구 직접 입력 0 — 프로젝트 ESLint(eslint.config.js · ESLint 기존 규칙 react/jsx-no-literals ·
 *   no-restricted-syntax)를 돌린다. 설정에서 두 규칙이 꺼져 있어도 FAIL
 * - 토큰 밖 색 직접값 0 — #hex · rgb()/hsl() 등 색 함수 · 색 속성의 이름 색(white · red …)
 * - 토큰 밖 크기 직접값 0 — px · rem · em · pt 등 길이 단위 (0 과 1px 선 두께는 허용 — SEED 에 1px 토큰이 없다)
 *   · tsx 의 style 숫자값(padding: 16 → React 가 px 로 그림). @media · @container 조건은 제외 (var() 를 쓸 수 없다)
 * - var(--…) 참조가 SEED 토큰 목록(@seed-design/css 의 --seed-… 정의)에 있음
 * - 부품: src/components/ 아래는 custom/{등록 이름}/ 만 · 등록 안 된 Custom import 0 ·
 *   @seed-design/react 에 없는 컴포넌트 0 · SEED 밖 UI 패키지의 컴포넌트 0 · src/preview import 0
 * 검사 대상: src/ 아래 .ts · .tsx · .css (src/preview/ — 대표 2안 · src/mocks/ — 데이터 · *.d.ts 제외)
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { runGate } from "./lib/report.mjs";
import { abs, exists, isDir, listFiles, readJson, readText, walkFiles } from "./lib/files.mjs";
import { PATHS } from "./lib/project.mjs";
import { seedComponents, seedTokens } from "./lib/seed.mjs";
import { jsxComponents, lineAt, parseImports, stripComments } from "./lib/source.mjs";

const EXCLUDE = ["src/preview", "src/mocks"];
const ESLINT_BIN = "node_modules/eslint/bin/eslint.js";
const ESLINT_RULES = ["react/jsx-no-literals", "no-restricted-syntax"];
/** JSX 컴포넌트를 가져와도 되는 패키지 (SEED 가 아닌 것은 UI 가 아닌 틀만) */
const ALLOWED_PACKAGES = [/^react$/, /^react-dom(\/.*)?$/, /^react-router(-dom)?$/, /^@seed-design\//];

const COLOR_PROPS =
  /^(color|background|background-color|border|border-(top|right|bottom|left)(-color)?|border-color|outline(-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color|text-decoration(-color)?|column-rule(-color)?|backgroundColor|borderColor|border(Top|Right|Bottom|Left)Color|outlineColor|boxShadow|textShadow|caretColor|accentColor|textDecorationColor)$/;
const NAMED_COLORS =
  /\b(white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|brown|cyan|magenta|lime|navy|teal|olive|maroon|silver|gold|indigo|violet|beige|coral|salmon|tomato|crimson|ivory|khaki|lavender|plum|tan|aqua|fuchsia)\b/i;
const HEX = /(?<![\w&$-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const COLOR_FN = /\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g;
const LENGTH = /(?<![\w.$-])(-?\d*\.?\d+)(px|rem|em|pt|pc|cm|mm|in|q|vmin|vmax|ch|ex|lh|rlh)(?![\w-])/gi;
const STYLE_NUMBER =
  /\b(width|height|minWidth|maxWidth|minHeight|maxHeight|padding\w*|margin\w*|gap|rowGap|columnGap|top|right|bottom|left|inset\w*|fontSize|letterSpacing|borderRadius|border\w*Radius|border\w*Width|outlineWidth|outlineOffset|flexBasis)\s*:\s*(-?\d*\.?\d+)(?![\w.%'"])/g;
const VAR_REF = /var\(\s*(--[\w-]+)/g;

const allowedLength = (num, unit) => Number(num) === 0 || (Number(num) === 1 && unit.toLowerCase() === "px");

/** 코드에서 @media · @container 조건 줄을 공백으로 */
const hideAtRules = (text) => text.replace(/@(media|container)[^{]*/g, (s) => s.replace(/[^\n]/g, " "));

function sourceFiles() {
  return walkFiles(
    "src",
    (rel) => EXCLUDE.some((x) => rel === x || rel.startsWith(x + "/")) || rel.includes("/node_modules"),
  ).filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith(".d.ts"));
}

// ── ESLint ─────────────────────────────────────────────────────
function runEslint(files) {
  if (!exists(ESLINT_BIN)) return [`${ESLINT_BIN} 없음 — /init 으로 ESLint 설치 먼저`];
  const config = listFiles(".").find((f) => /^eslint\.config\.(js|mjs|cjs|ts|mts)$/.test(f));
  if (!config) return ["eslint.config.js 없음 — /init 이 템플릿에서 복사한다"];
  const tsx = files.filter((f) => f.endsWith(".tsx"));
  if (!tsx.length) return [];

  const errs = [];
  // 1) 설정에서 두 규칙이 켜져 있는가 (끄면 문구 검사가 사라진다)
  const pc = spawnSync(process.execPath, [abs(ESLINT_BIN), "--print-config", tsx[0]], { cwd: process.cwd(), encoding: "utf-8" });
  let rules = null;
  try {
    rules = JSON.parse(pc.stdout).rules || {};
  } catch {
    return [`ESLint 설정을 읽지 못함: ${(pc.stderr || pc.stdout || "").trim().split("\n").slice(0, 3).join(" | ")}`];
  }
  const level = (v) => (Array.isArray(v) ? v[0] : v);
  for (const rule of ESLINT_RULES)
    if (![2, "error"].includes(level(rules[rule]))) errs.push(`${config}: ${rule} 가 error 로 켜져 있지 않음 (${tsx[0]} 기준)`);

  // 2) 실행
  const res = spawnSync(process.execPath, [abs(ESLINT_BIN), "--format", "json", "--no-warn-ignored", ...tsx], {
    cwd: process.cwd(),
    encoding: "utf-8",
    maxBuffer: 64 * 1024 * 1024,
  });
  let report;
  try {
    report = JSON.parse(res.stdout);
  } catch {
    return [...errs, `ESLint 실행 실패: ${(res.stderr || res.stdout || "").trim().split("\n").slice(0, 3).join(" | ")}`];
  }
  for (const f of report) {
    const rel = path.relative(process.cwd(), f.filePath).split(path.sep).join("/");
    for (const m of f.messages)
      if (m.severity === 2) errs.push(`${rel}:${m.line}  ${m.message}${m.ruleId ? ` (${m.ruleId})` : ""}`);
  }
  return errs;
}

// ── 값 검사 ────────────────────────────────────────────────────
function scanValues(file, text, tokens) {
  const color = [];
  const size = [];
  const vars = [];
  const at = (i) => `${file}:${lineAt(text, i)}`;
  const isCss = file.endsWith(".css");
  const body = hideAtRules(text);

  for (const m of body.matchAll(HEX)) color.push(`${at(m.index)}  "${m[0]}" — SEED 색 토큰(var(--seed-color-…))으로`);
  for (const m of body.matchAll(COLOR_FN)) color.push(`${at(m.index)}  "${m[1]}(…)" — SEED 색 토큰으로`);
  // 색 속성의 이름 색 — css: `prop: value` · tsx: `prop: "value"`
  const decl = isCss ? /([\w-]+)\s*:\s*([^;{}]+)/g : /([\w-]+)\s*:\s*["'`]([^"'`]*)["'`]/g;
  for (const m of body.matchAll(decl))
    if (COLOR_PROPS.test(m[1]) && NAMED_COLORS.test(m[2].replace(/var\([^)]*\)/g, "")))
      color.push(`${at(m.index)}  ${m[1]}: ${m[2].trim()} — 이름 색 대신 SEED 색 토큰으로`);

  for (const m of body.matchAll(LENGTH))
    if (!allowedLength(m[1], m[2])) size.push(`${at(m.index)}  "${m[0]}" — SEED 크기 토큰(var(--seed-dimension-…) 등)으로`);
  if (file.endsWith(".tsx"))
    for (const m of body.matchAll(STYLE_NUMBER))
      if (Number(m[2]) !== 0) size.push(`${at(m.index)}  ${m[1]}: ${m[2]} — 숫자는 px 로 그려짐 · SEED 토큰으로`);

  for (const m of body.matchAll(VAR_REF))
    if (tokens && !tokens.has(m[1])) vars.push(`${at(m.index)}  var(${m[1]}) — SEED 토큰 목록에 없음`);
  return { color, size, vars };
}

// ── 부품 검사 ──────────────────────────────────────────────────
function resolveRel(file, spec) {
  return path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
}

function scanParts(file, text, registered, seedNames) {
  const out = [];
  const imports = parseImports(text);
  const byLocal = new Map();
  for (const imp of imports) {
    if (imp.typeOnly) continue;
    for (const n of imp.names) byLocal.set(n.local, { ...n, source: imp.source, line: imp.line });
    if (imp.source.startsWith(".")) {
      const target = resolveRel(file, imp.source);
      if (target === "src/preview" || target.startsWith("src/preview/"))
        out.push(`${file}:${imp.line}  "${imp.source}" — src/preview/(대표 2안) 를 import 하지 않는다`);
      const cm = target.match(/^src\/components\/custom\/([^/]+)/);
      if (cm && !registered.has(cm[1]))
        out.push(`${file}:${imp.line}  Custom "${cm[1]}" 는 custom-registry.json 에 등록되지 않음`);
    }
  }
  if (!file.endsWith(".tsx")) return out;
  const seen = new Set();
  for (const tag of jsxComponents(text)) {
    const imp = byLocal.get(tag.name);
    if (!imp || imp.source.startsWith(".") || seen.has(tag.full)) continue; // 파일 안 · 프로젝트 안 조립 컴포넌트
    seen.add(tag.full);
    if (!ALLOWED_PACKAGES.some((re) => re.test(imp.source)))
      out.push(`${file}:${tag.line}  <${tag.full}> — "${imp.source}" 는 SEED 가 아닌 UI 패키지 (SEED 또는 등록된 Custom 만)`);
    else if (imp.source === "@seed-design/react" && seedNames) {
      const name = imp.imported === "*" ? tag.full.split(".")[1] : imp.imported;
      if (name && name !== "default" && !seedNames.has(name))
        out.push(`${file}:${tag.line}  <${tag.full}> — "${name}" 는 SEED(@seed-design/react) 에 없는 컴포넌트`);
    }
  }
  return out;
}

runGate("lint-tokens", "G4", (r) => {
  if (!isDir("src")) {
    r.wait("src/ 코드", "src/ 없음 — /init · /build 전");
    return;
  }
  const files = sourceFiles();

  r.item(`ESLint — JSX 안 문구 직접 입력 0 (${ESLINT_RULES.join(" · ")})`, runEslint(files));

  const toks = seedTokens();
  const comps = seedComponents();
  const reg = readJson(PATHS.registry);
  r.item("SEED 목록 · Custom 등록부 읽기", [toks.error, comps.error, reg.error].filter(Boolean));
  const registered = new Set(
    (Array.isArray(reg.data?.components) ? reg.data.components : []).map((c) => c?.name).filter(Boolean),
  );

  const color = [];
  const size = [];
  const vars = [];
  const parts = [];
  for (const f of files) {
    const raw = readText(f);
    const text = stripComments(raw, f.endsWith(".css"));
    const v = scanValues(f, text, toks.tokens);
    color.push(...v.color);
    size.push(...v.size);
    vars.push(...v.vars);
    if (!f.endsWith(".css")) parts.push(...scanParts(f, text, registered, comps.names));
  }
  // src/components/ 아래는 custom/{등록 이름}/ 만
  for (const f of walkFiles("src/components")) {
    const m = f.match(/^src\/components\/custom\/([^/]+)\//);
    if (!m) parts.push(`${f} — 부품 코드는 src/components/custom/{등록 이름}/ 에만 둔다`);
    else if (!registered.has(m[1])) parts.push(`${f} — Custom "${m[1]}" 는 custom-registry.json 에 등록되지 않음`);
  }

  r.item(`토큰 밖 색 직접값 0 (파일 ${files.length}개)`, color);
  r.item("토큰 밖 크기 직접값 0", size);
  r.item("var(--…) 참조가 SEED 토큰 목록에 있음", vars);
  r.item(`미등록 부품 0 (등록 Custom ${registered.size}개 · SEED)`, [...new Set(parts)]);
});
