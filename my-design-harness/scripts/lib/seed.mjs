/**
 * scripts/lib/seed.mjs — 설치된 SEED 패키지에서 실제 컴포넌트·토큰 목록을 읽는다.
 *
 * 에이전트가 쓴 seed-inventory.md 가 아니라 node_modules 를 직접 읽는다 (지어낸 부품·토큰 차단).
 *   컴포넌트: @seed-design/react/lib/index.d.ts 의 값 export (상대 경로 `export *` 는 따라간다 · 타입 export 제외)
 *   토큰:     @seed-design/css 안 .css 파일의 CSS 변수 정의 `--seed-…:`
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { abs } from "./files.mjs";

export const SEED_REACT = "node_modules/@seed-design/react";
export const SEED_CSS = "node_modules/@seed-design/css";

function resolveDts(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const c of [base + ".d.ts", path.join(base, "index.d.ts"), base.replace(/\.js$/, ".d.ts")])
    if (existsSync(c)) return c;
  return null;
}

function collectExports(file, names, seen) {
  if (seen.has(file)) return;
  seen.add(file);
  const src = readFileSync(file, "utf-8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

  // export * from './x'  (상대 경로만 — 다른 패키지 전체 재수출은 따라가지 않는다)
  for (const m of src.matchAll(/export\s+\*\s+from\s+['"]([^'"]+)['"]/g)) {
    if (!m[1].startsWith(".")) continue;
    const next = resolveDts(file, m[1]);
    if (next) collectExports(next, names, seen);
  }
  // export * as Ns from '…'
  for (const m of src.matchAll(/export\s+\*\s+as\s+([\w$]+)\s+from/g)) names.add(m[1]);
  // export { A, type B, C as D } [from '…']   ·  export type { … } 는 통째로 제외
  for (const m of src.matchAll(/export\s+(type\s+)?\{([^}]*)\}/g)) {
    if (m[1]) continue;
    for (const part of m[2].split(",")) {
      const p = part.trim();
      if (!p || /^type\s/.test(p)) continue;
      const alias = p.match(/\bas\s+([\w$]+)$/);
      names.add(alias ? alias[1] : p.split(/\s+/)[0]);
    }
  }
  // export declare const|function|class X
  for (const m of src.matchAll(/export\s+declare\s+(?:const|let|var|function|class|namespace)\s+([\w$]+)/g))
    names.add(m[1]);
}

/** → { names: Set, version } | { error } */
export function seedComponents() {
  const entry = abs(`${SEED_REACT}/lib/index.d.ts`);
  if (!existsSync(entry)) return { error: `${SEED_REACT}/lib/index.d.ts 없음 — /init 으로 SEED 설치 먼저` };
  const names = new Set();
  collectExports(entry, names, new Set());
  let version = null;
  try {
    version = JSON.parse(readFileSync(abs(`${SEED_REACT}/package.json`), "utf-8")).version;
  } catch {}
  return { names, version };
}

function cssFiles(dir, out = []) {
  for (const f of readdirSync(dir)) {
    if (f === "node_modules") continue;
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) cssFiles(p, out);
    else if (f.endsWith(".css")) out.push(p);
  }
  return out;
}

/** → { tokens: Set("--seed-…") } | { error } */
export function seedTokens() {
  const dir = abs(SEED_CSS);
  if (!existsSync(dir)) return { error: `${SEED_CSS} 없음 — /init 으로 SEED 설치 먼저` };
  const tokens = new Set();
  for (const f of cssFiles(dir))
    for (const m of readFileSync(f, "utf-8").matchAll(/(--seed-[\w-]+)\s*:/g)) tokens.add(m[1]);
  if (!tokens.size) return { error: `${SEED_CSS} 에서 --seed-… 변수를 찾지 못함` };
  return { tokens };
}

/** "var(--seed-x)" · "--seed-x" → "--seed-x". 그 밖의 형식은 null */
export function tokenName(ref) {
  const m = String(ref ?? "").trim().match(/^(?:var\(\s*)?(--seed-[\w-]+)\s*\)?$/);
  return m ? m[1] : null;
}
