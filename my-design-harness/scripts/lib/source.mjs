/**
 * scripts/lib/source.mjs — 앱 소스(ts · tsx · css)를 의존성 없이 읽는 최소 도구.
 *   주석 지우기(줄 번호 유지) · 문자열 위치 · import 목록 · 객체 리터럴의 키(scenarios.ts)
 * 완전한 파서가 아니다. 게이트가 보는 모양(하네스가 정한 형식)만 읽는다.
 */

/**
 * 주석을 공백으로 바꾼다 (줄바꿈은 남겨 줄 번호 유지). 문자열 · 템플릿 안의 // /* 는 그대로.
 * css=true 면 /* *\/ 만 주석으로 본다.
 */
export function stripComments(src, css = false) {
  let out = "";
  let i = 0;
  const blank = (s) => s.replace(/[^\n]/g, " ");
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "*") {
      const end = src.indexOf("*/", i + 2);
      const j = end < 0 ? src.length : end + 2;
      out += blank(src.slice(i, j));
      i = j;
    } else if (!css && c === "/" && n === "/") {
      const end = src.indexOf("\n", i);
      const j = end < 0 ? src.length : end;
      out += blank(src.slice(i, j));
      i = j;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) {
        if (src[j] === "\\") j++;
        else if (c !== "`" && src[j] === "\n") break;
        j++;
      }
      out += src.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** 문자열 안 위치 → 1부터 시작하는 줄 번호 */
export const lineAt = (text, index) => text.slice(0, index).split("\n").length;

/**
 * import 문 → [{ source, names: [{ local, imported }], typeOnly, line }]
 * imported: 이름 import 는 원래 이름 · default 는 "default" · `* as X` 는 "*"
 */
export function parseImports(src) {
  const out = [];
  const re = /\bimport\s+(type\s+)?([\s\S]*?)\s*\bfrom\s*["']([^"']+)["']/g;
  for (const m of src.matchAll(re)) {
    const typeOnly = Boolean(m[1]);
    const clause = m[2].trim();
    const names = [];
    const ns = clause.match(/\*\s+as\s+([\w$]+)/);
    if (ns) names.push({ local: ns[1], imported: "*" });
    const named = clause.match(/\{([\s\S]*)\}/);
    if (named)
      for (const part of named[1].split(",")) {
        const p = part.trim();
        if (!p || /^type\s/.test(p)) continue;
        const [imported, local] = p.split(/\s+as\s+/).map((s) => s.trim());
        names.push({ local: local || imported, imported });
      }
    const def = clause.replace(/\{[\s\S]*\}/, "").replace(/\*\s+as\s+[\w$]+/, "").replace(/,/g, " ").trim();
    if (def && /^[\w$]+$/.test(def)) names.push({ local: def, imported: "default" });
    out.push({ source: m[3], names, typeOnly, line: lineAt(src, m.index) });
  }
  return out;
}

/** 대문자로 시작하는 JSX 태그 → [{ name(첫 토큰), full, line }]  (<Dialog.Root> → Dialog) */
export function jsxComponents(src) {
  const out = [];
  for (const m of src.matchAll(/<([A-Z][\w$]*)((?:\.[\w$]+)*)(?=[\s/>])/g))
    out.push({ name: m[1], full: m[1] + m[2], line: lineAt(src, m.index) });
  return out;
}

/**
 * `export const {name}` 로 시작하는 객체 리터럴의 두 단계 키
 * → { found, keys: Map(바깥 키 → Map(안쪽 키 → 값 요약 { array, empty })) }
 * 키는 식별자 · "문자열" · '문자열' 모두 읽는다. 값이 배열 리터럴이면 비었는지도 본다.
 */
export function objectKeys(src, name) {
  const text = stripComments(src);
  const m = text.match(new RegExp(`export\\s+const\\s+${name}\\b[^=]*=\\s*\\{`));
  if (!m) return { found: false, keys: new Map() };
  const KEY = /^\s*(?:"([^"]*)"|'([^']*)'|([A-Za-z_$][\w$]*))\s*:/;
  const keys = new Map();
  const openers = []; // 열린 괄호 스택 — openers.length = 깊이 (바깥 객체 안 = 1)
  let outer = null;
  let atEntry = false; // 객체 항목이 시작될 자리 ({ 또는 , 바로 뒤)
  let i = m.index + m[0].length - 1; // 바깥 {

  while (i < text.length) {
    const c = text[i];
    const depth = openers.length;
    if (atEntry && (depth === 1 || (depth === 2 && openers[1] === "{" && outer !== null))) {
      atEntry = false;
      const km = text.slice(i).match(KEY);
      if (km) {
        const key = km[1] ?? km[2] ?? km[3];
        i += km[0].length;
        if (depth === 1) {
          outer = key;
          if (!keys.has(key)) keys.set(key, new Map());
        } else {
          const arr = text.slice(i).match(/^\s*\[\s*(\])?/);
          keys.get(outer).set(key, { array: Boolean(arr), empty: Boolean(arr?.[1]) });
        }
        continue;
      }
    }
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      i = j + 1;
      continue;
    }
    if ("{[(".includes(c)) {
      openers.push(c);
      if (c === "{" && openers.length <= 2) atEntry = true;
    } else if ("}])".includes(c)) {
      openers.pop();
      if (!openers.length) break;
    } else if (c === "," && (depth === 1 || depth === 2)) atEntry = true;
    i++;
  }
  return { found: true, keys };
}
