/**
 * scripts/lib/seed-props.mjs — 설치된 SEED 패키지의 타입 정의에서 컴포넌트가 받는 props · 값을 읽는다.
 *
 * 출처 (설치된 node_modules 만 읽는다):
 *   1. @seed-design/react/lib 의 `declare const X: …<XProps …>` → XProps 인터페이스/타입 (extends · & · Omit · Pick 을 따라간다)
 *   2. 그 안의 `…VariantProps` 는 @seed-design/css/recipes/*.d.ts 의 `…Variant` 인터페이스 — prop 과 허용 값(리터럴 유니온)
 * React.* · 다른 패키지(@seed-design/react-field 등)의 타입은 따라가지 않고 "열림"으로 둔다 (그 안의 prop 은 알 수 없다).
 *
 *   const sp = seedProps();            // { error } | { propsOf, styleProps }
 *   sp.propsOf("ActionButton")         // null | { props: Map<name, Set|null>, open, openFrom: [] }
 *     - props 값: 허용 값 Set (리터럴만으로 된 유니온) · null (값 목록을 알 수 없음)
 *   sp.styleProps                      // SEED 전용 스타일 prop 이름 (recipe variant 키 ∪ StyleProps 키)
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { abs } from "./files.mjs";
import { SEED_REACT, SEED_CSS } from "./seed.mjs";

// ── 텍스트 도구 ──

const OPEN = "({[<";
const CLOSE = ")}]>";

/** 괄호 깊이 0 에서 sep 로 나눈다 (문자열 · `=>` 고려) */
function splitTop(s, sep) {
  const out = [];
  let depth = 0;
  let quote = null;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      cur += ch;
      if (ch === quote && s[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (OPEN.includes(ch)) depth++;
    else if (CLOSE.includes(ch) && !(ch === ">" && s[i - 1] === "=")) depth--;
    else if (depth === 0 && s.startsWith(sep, i)) {
      out.push(cur);
      cur = "";
      i += sep.length - 1;
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** s[i] 가 여는 괄호일 때 짝이 되는 닫는 괄호 위치 */
function matchEnd(s, i) {
  const open = s[i];
  const close = CLOSE[OPEN.indexOf(open)];
  let depth = 0;
  let quote = null;
  for (let j = i; j < s.length; j++) {
    const ch = s[j];
    if (quote) {
      if (ch === quote && s[j - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === open) depth++;
    else if (ch === close && !(ch === ">" && s[j - 1] === "=")) {
      depth--;
      if (depth === 0) return j;
    }
  }
  return -1;
}

/** 바깥 괄호 한 겹 벗기기 */
function unwrap(t) {
  t = t.trim();
  while (t.startsWith("(") && matchEnd(t, 0) === t.length - 1) t = t.slice(1, -1).trim();
  return t;
}

const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// ── 파일 파싱 (캐시) ──

const parsed = new Map();

/** .d.ts → { imports: Map<local, {from, name}>, nsImports: Set<local>, decls: Map<name, {kind, text, ext}> } */
function parseFile(file) {
  if (parsed.has(file)) return parsed.get(file);
  const src = stripComments(readFileSync(file, "utf-8"));
  const imports = new Map();
  const nsImports = new Set();
  for (const m of src.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g))
    for (const part of m[1].split(",")) {
      const p = part.trim().replace(/^type\s+/, "");
      if (!p) continue;
      const [name, local] = p.split(/\s+as\s+/).map((x) => x.trim());
      imports.set(local || name, { from: m[2], name });
    }
  for (const m of src.matchAll(/import\s+(?:type\s+)?\*\s+as\s+([\w$]+)\s+from\s*['"]([^'"]+)['"]/g)) {
    nsImports.add(m[1]);
    imports.set(m[1], { from: m[2], name: "*" });
  }
  // re-export `export { A as B } from './x'` → B 를 import 처럼 따라간다
  for (const m of src.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g))
    for (const part of m[1].split(",")) {
      const p = part.trim().replace(/^type\s+/, "");
      if (!p) continue;
      const [name, local] = p.split(/\s+as\s+/).map((x) => x.trim());
      if (!imports.has(local || name)) imports.set(local || name, { from: m[2], name });
    }

  const decls = new Map();
  for (const m of src.matchAll(/(?:export\s+)?(?:declare\s+)?interface\s+([\w$]+)\s*(<[^{]*?>)?\s*(?:extends\s+([^{]*))?\{/g)) {
    const start = m.index + m[0].length - 1;
    const end = matchEnd(src, start);
    if (end < 0) continue;
    decls.set(m[1], { kind: "interface", ext: m[3] ? splitTop(m[3], ",") : [], text: src.slice(start, end + 1) });
  }
  for (const m of src.matchAll(/(?:export\s+)?(?:declare\s+)?type\s+([\w$]+)\s*(<[^=]*?>)?\s*=/g)) {
    // 식의 끝: 깊이 0 의 `;`
    let depth = 0;
    let j = m.index + m[0].length;
    for (; j < src.length; j++) {
      const ch = src[j];
      if (OPEN.includes(ch)) depth++;
      else if (CLOSE.includes(ch) && !(ch === ">" && src[j - 1] === "=")) depth--;
      else if (ch === ";" && depth === 0) break;
    }
    if (!decls.has(m[1])) decls.set(m[1], { kind: "type", text: src.slice(m.index + m[0].length, j).trim(), generic: !!m[2] });
  }
  const out = { imports, nsImports, decls, src };
  parsed.set(file, out);
  return out;
}

/** 모듈 지정자 → .d.ts 경로 | null (다른 패키지는 따라가지 않는다) */
function resolveModule(fromFile, spec) {
  if (spec.startsWith(".")) {
    const base = path.resolve(path.dirname(fromFile), spec);
    for (const c of [base + ".d.ts", path.join(base, "index.d.ts"), base.replace(/\.js$/, ".d.ts")]) if (existsSync(c)) return c;
    return null;
  }
  const css = spec.match(/^@seed-design\/css\/(.+)$/);
  if (css) {
    const base = abs(`${SEED_CSS}/${css[1]}`);
    for (const c of [base + ".d.ts", path.join(base, "index.d.ts")]) if (existsSync(c)) return c;
  }
  return null;
}

// ── 타입 평가 ──

const emptySet = () => ({ props: new Map(), open: false, openFrom: [] });

function merge(into, from) {
  for (const [k, v] of from.props) {
    if (!into.props.has(k)) into.props.set(k, v);
    else {
      const a = into.props.get(k);
      into.props.set(k, a && v ? new Set([...a, ...v]) : null);
    }
  }
  if (from.open) into.open = true;
  into.openFrom.push(...from.openFrom);
  return into;
}

const openSet = (why) => ({ props: new Map(), open: true, openFrom: [why] });

/** 값 타입 → 허용 값 Set | null */
function literalValues(t) {
  const vals = new Set();
  for (let part of splitTop(unwrap(t), "|")) {
    part = unwrap(part);
    let m;
    if ((m = part.match(/^Extract\s*<([\s\S]*)>$/))) {
      // Extract<CSS.Property.X, "a" | "b"> → 두 번째 인자의 리터럴
      const args = splitTop(m[1], ",");
      const inner = args.length === 2 ? literalValues(args[1]) : null;
      if (!inner) return null;
      for (const v of inner) vals.add(v);
    } else if ((m = part.match(/^"([^"]*)"$|^'([^']*)'$/))) vals.add(m[1] ?? m[2]);
    else if (/^-?\d+(\.\d+)?$/.test(part)) vals.add(Number(part));
    else if (part === "true" || part === "false") vals.add(part === "true");
    else if (part === "boolean") vals.add(true).add(false);
    else if (part === "undefined" || part === "null") continue;
    else return null;
  }
  return vals.size ? vals : null;
}

/** `{ a?: T; b: U }` → PropSet */
function objectMembers(body) {
  const set = emptySet();
  for (const mem of splitTop(body.slice(1, -1), ";").flatMap((x) => splitTop(x, ","))) {
    if (mem.startsWith("[")) {
      // [K in keyof X]?: never 은 금지 prop — 건너뛴다. 인덱스 시그니처 [key: string] 는 열림
      if (/\bin\b/.test(mem.slice(0, mem.indexOf("]")))) continue;
      set.open = true;
      set.openFrom.push("인덱스 시그니처");
      continue;
    }
    const m = mem.match(/^(?:readonly\s+)?(?:"([^"]+)"|'([^']+)'|([\w$]+))\s*\??\s*(\(|<|:)([\s\S]*)$/);
    if (!m) continue;
    const name = m[1] ?? m[2] ?? m[3];
    if (m[4] !== ":") set.props.set(name, null); // 메서드
    else if (m[5].trim() !== "never") set.props.set(name, literalValues(m[5]));
  }
  return set;
}

const keyList = (t) => {
  const v = literalValues(t);
  return v ? [...v].map(String) : null;
};

function evalType(t, file, depth = 0) {
  t = unwrap(t);
  if (depth > 30) return openSet("깊이 초과");
  if (!t) return emptySet();
  const inter = splitTop(t, "&");
  if (inter.length > 1) return inter.reduce((acc, p) => merge(acc, evalType(p, file, depth + 1)), emptySet());
  const uni = splitTop(t, "|");
  if (uni.length > 1) return uni.reduce((acc, p) => merge(acc, evalType(p, file, depth + 1)), emptySet());
  if (t.startsWith("{")) return objectMembers(t);
  // 조건부 타입 (T extends U ? X : Y) — 판단하지 않는다
  if (/\?/.test(t) && /\bextends\b/.test(t)) return openSet(t.slice(0, 40));

  const g = t.match(/^([\w$.]+)\s*(?:<([\s\S]*)>)?$/);
  if (!g) return openSet(t.slice(0, 40));
  const [, name, args] = g;
  const argv = args ? splitTop(args, ",") : [];

  if (/^(Omit|DistributiveOmit)$/.test(name) && argv.length === 2) {
    const base = evalType(argv[0], file, depth + 1);
    for (const k of keyList(argv[1]) || []) base.props.delete(k);
    return base;
  }
  if (name === "Pick" && argv.length === 2) {
    const base = evalType(argv[0], file, depth + 1);
    const keys = keyList(argv[1]);
    if (!keys) return base;
    const out = emptySet();
    for (const k of keys) out.props.set(k, base.props.has(k) ? base.props.get(k) : null);
    return out;
  }
  if (/^(Partial|Required|Readonly)$/.test(name) && argv.length === 1) return evalType(argv[0], file, depth + 1);
  if (/^(ResponsiveValue)$/.test(name)) return openSet(name);

  return resolveName(name, file, depth + 1);
}

function resolveName(name, file, depth) {
  const f = parseFile(file);
  const [head, ...rest] = name.split(".");
  if (rest.length) {
    // 네임스페이스 import (React.X · Field.LabelProps) — 다른 패키지면 열림
    const imp = f.imports.get(head);
    const target = imp && resolveModule(file, imp.from);
    if (target && imp.name === "*") return resolveName(rest.join("."), target, depth + 1);
    return openSet(name);
  }
  const d = f.decls.get(name);
  if (d) {
    if (d.kind === "interface") {
      const set = objectMembers(d.text);
      for (const e of d.ext) merge(set, evalType(e, file, depth + 1));
      return set;
    }
    if (d.generic) return openSet(name);
    return evalType(d.text, file, depth + 1);
  }
  const imp = f.imports.get(name);
  if (imp) {
    const target = resolveModule(file, imp.from);
    if (target) return resolveName(imp.name, target, depth + 1);
  }
  return openSet(name);
}

// ── 공개 API ──

function dtsFiles(dir, out = []) {
  for (const f of readdirSync(dir)) {
    if (f === "node_modules") continue;
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) dtsFiles(p, out);
    else if (f.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

/** → { propsOf(name), styleProps: Set } | { error } */
export function seedProps() {
  const lib = abs(`${SEED_REACT}/lib`);
  if (!existsSync(lib)) return { error: `${SEED_REACT}/lib 없음` };
  const files = dtsFiles(lib);

  // 컴포넌트 선언 → Props 타입 이름
  const declOf = new Map();
  for (const file of files) {
    const src = parseFile(file).src;
    for (const m of src.matchAll(/declare\s+(?:const|function)\s+([\w$]+)\s*[:(<]([^;]*)/g)) {
      const prop = m[2].match(/\b([\w$]+Props)\b/);
      if (prop && !declOf.has(m[1])) declOf.set(m[1], { file, props: prop[1] });
    }
  }

  // SEED 전용 스타일 prop 이름: recipe variant 키 + StyleProps 키
  const styleProps = new Set();
  const recipes = abs(`${SEED_CSS}/recipes`);
  if (existsSync(recipes))
    for (const f of readdirSync(recipes).filter((x) => x.endsWith(".d.ts")))
      for (const [n, d] of parseFile(path.join(recipes, f)).decls)
        if (d.kind === "interface" && /Variant$/.test(n)) for (const k of objectMembers(d.text).props.keys()) styleProps.add(k);
  const styled = path.join(lib, "utils/styled.d.ts");
  if (existsSync(styled)) for (const k of resolveName("StyleProps", styled, 0).props.keys()) styleProps.add(k);

  const cache = new Map();
  return {
    styleProps,
    propsOf(name) {
      if (cache.has(name)) return cache.get(name);
      const d = declOf.get(name);
      const res = d ? resolveName(d.props, d.file, 0) : null;
      cache.set(name, res);
      return res;
    },
  };
}

/**
 * 모든 요소가 받는 HTML · React 공통 속성 — 열린 컴포넌트(React.*HTMLAttributes 등을 받는)에서
 * SEED 스타일 prop 이름과 겹쳐도 FAIL 로 보지 않는다.
 */
export const HTML_COMMON = new Set([
  "id", "className", "style", "title", "role", "tabIndex", "hidden", "color", "lang", "dir", "slot", "translate",
  "width", "height", "size", "type", "name", "value", "disabled", "checked", "placeholder", "href", "src", "alt",
  "children", "key", "ref", "as", "asChild",
]);
