#!/usr/bin/env node
/**
 * lint-code-copy (G4 문구) — 앱 코드(src/, preview · mocks 제외)에 직접 쓴 화면 문구가 없는지.
 *
 *   node scripts/lint-code-copy.mjs
 *
 * ESLint(react/jsx-no-literals)가 못 보는 자리까지 본다 — 삼항 · ?? 결과 문자열, 템플릿 문자열,
 * 컴포넌트 props 로 넘기는 포맷 함수, JSX 텍스트 속 기호.
 * - 화면에 보일 문구로 보는 것 (JSX 텍스트 · 문자열 · 템플릿 문자열 안):
 *     한글 · 통화 기호(₩ € £ ¥ · $숫자) · 백분율(숫자% · ${…}%) · 값 없음 표시(- — – 만 있는 문자열)
 * - 보지 않는 것: 주석 · import/export 경로 · 객체 키 · className · data-* · id · key 같은 속성값 ·
 *   console.* · Error(…) 메시지 · 스타일 자리의 백분율(width: "100%" · calc() · gradient() …)
 * - 예외 목록: design/rules/copy-exceptions.md 의 표 (| 파일 | 문구 | 이유 |). 파일이 없으면 예외 없음
 *     파일 칸이 비었거나 * 면 모든 파일 · 폴더면 그 아래 전체. 문구는 보고에 찍힌 그대로(앞뒤 공백 무시)
 * 검사 대상: src/ 아래 .ts · .tsx (src/preview/ · src/mocks/ · *.d.ts · *.test.* · *.spec.* 제외)
 */
import { runGate } from "./lib/report.mjs";
import { cell, isDir, readText, tablesWith, walkFiles } from "./lib/files.mjs";
import { lineAt, stripComments } from "./lib/source.mjs";

const EXCLUDE = ["src/preview", "src/mocks"];
const EXCEPTIONS = "design/rules/copy-exceptions.md";

/** 화면 문구가 아닌 속성 (값이 문구로 보여도 검사하지 않는다) */
const SKIP_ATTRS = /^(className|class|id|key|data-[\w-]+|testId|htmlFor|href|src|to|type|name|role|rel|target|method|action|as|path|lang)$/;
/** 스타일 · 도형 자리 — 백분율 · 값 없음 표시를 검사하지 않는다 */
const STYLE_KEYS =
  /^(style|width|height|minWidth|maxWidth|minHeight|maxHeight|min-width|max-width|min-height|max-height|top|right|bottom|left|inset\w*|margin\w*|padding\w*|gap|rowGap|columnGap|flex\w*|transform\w*|translate|background\w*|backgroundImage|backgroundPosition|backgroundSize|borderRadius|radius|size|offset|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|d|points|viewBox|strokeDasharray|strokeDashoffset|fontSize|lineHeight|letterSpacing|opacity|gridTemplate\w*|objectPosition|clipPath|mask\w*|stopColor|stop|fx|fy)$/;
const CSS_VALUE = /\b(calc|min|max|clamp|var|linear-gradient|radial-gradient|conic-gradient|translate[XYZ3d]*|rotate|scale|matrix|polygon|circle|ellipse|inset)\(/;

const KINDS = [
  ["한글", (s) => /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(s)],
  ["통화 기호", (s) => /[₩€£¥]|\$\d/.test(s)],
  ["백분율", (s, style) => !style && /(\d|\$\{[^}]*\}|\{\})\s*%/.test(s)],
  ["값 없음 표시", (s, style) => !style && /^\s*[-—–]{1,2}\s*$/.test(s)],
];

function sourceFiles() {
  return walkFiles(
    "src",
    (rel) => EXCLUDE.some((x) => rel === x || rel.startsWith(x + "/")) || rel.includes("/node_modules"),
  ).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts") && !/\.(test|spec)\.tsx?$/.test(f));
}

/**
 * 주석을 지운 소스 → 문자열 · 템플릿 리터럴 [{ start, end, text(원문 그대로, 따옴표 제외) }]
 * 템플릿의 ${…} 안 코드도 다시 훑어 그 안의 문자열을 모은다.
 */
function literals(src) {
  const out = [];
  const scan = (i, stopAtBrace) => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < src.length && src[j] !== c && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
        out.push({ start: i, end: j + 1, text: src.slice(i + 1, j) });
        i = j + 1;
      } else if (c === "`") {
        let j = i + 1;
        while (j < src.length && src[j] !== "`") {
          if (src[j] === "\\") j += 2;
          else if (src[j] === "$" && src[j + 1] === "{") j = scan(j + 2, true);
          else j++;
        }
        out.push({ start: i, end: j + 1, text: src.slice(i + 1, j), template: true });
        i = j + 1;
      } else {
        if (c === "{") depth++;
        else if (c === "}") {
          if (stopAtBrace && depth === 0) return i + 1;
          depth--;
        }
        i++;
      }
    }
    return i;
  };
  scan(0, false);
  return out.sort((a, b) => a.start - b.start);
}

/** 리터럴 앞뒤 코드로 자리를 가른다 → { skip, style } */
function context(code, lit) {
  const before = code.slice(Math.max(0, lit.start - 200), lit.start);
  const after = code.slice(lit.end, lit.end + 20);
  if (/\b(from|import|require|import\s*\()\s*\(?\s*$/.test(before) || /^\s*import\s*$/.test(before.split("\n").pop()))
    return { skip: true };
  if (/\bexport\s+(\*|\{[^}]*\})\s*from\s*$/.test(before)) return { skip: true };
  if (/\bconsole\.\w+\([^()]*$/.test(before) || /\b(new\s+)?\w*Error\(\s*$/.test(before)) return { skip: true };
  // 객체 키 ("key": …)
  if (/^\s*:/.test(after) && /[{,]\s*$/.test(before)) return { skip: true };
  // JSX 속성 name="…" · name={"…"} · name={`…`}
  const attr = before.match(/([\w-]+)\s*=\s*\{?\s*$/);
  if (attr && !/[=!<>]=\s*\{?\s*$/.test(before)) {
    if (SKIP_ATTRS.test(attr[1])) return { skip: true };
    if (STYLE_KEYS.test(attr[1])) return { style: true };
  }
  // 객체 값 key: "…"
  const key = before.match(/(?:^|[{,\n])\s*["']?([\w-]+)["']?\s*:\s*$/);
  if (key) {
    if (SKIP_ATTRS.test(key[1])) return { skip: true };
    if (STYLE_KEYS.test(key[1])) return { style: true };
  }
  return { style: CSS_VALUE.test(lit.text) };
}

/** JSX 텍스트 — 태그 사이 · {…} 사이 글자 (문자열은 이미 지운 코드에서) */
function jsxTexts(blanked) {
  const out = [];
  for (const m of blanked.matchAll(/(?<![=\-])>([^<>{}]+)(?=[<{])|\}([^<>{}]+)(?=<)/g)) {
    const text = m[1] ?? m[2];
    if (!text.trim() || /[;=]|&&|\|\|/.test(text)) continue; // 코드 조각(식 · 문장)은 JSX 텍스트가 아님
    // `}` 뒤 글자는 JSX 안일 때만 (코드 블록 끝 뒤 식은 빼기 위해 기호로 시작하는 짧은 텍스트만)
    if (m[2] !== undefined && !/^\s*[%₩€£¥가-힣]/.test(text)) continue;
    const start = m.index + 1;
    out.push({ start, text: m[2] !== undefined ? `{}${text}` : text });
  }
  return out;
}

/** 예외 표 → { rules: [{ file, text }], error } */
function loadExceptions() {
  const text = readText(EXCEPTIONS);
  if (text === null) return { rules: [], missing: true };
  const unquote = (v) => String(v ?? "").trim().replace(/^`(.*)`$/, "$1").trim();
  const rules = tablesWith(text, "파일", "문구")
    .flatMap((t) => t.rows)
    .map((row) => ({ file: unquote(cell(row, "파일")), text: unquote(cell(row, "문구")) }))
    .filter((r) => r.text !== "");
  return { rules };
}

const excepted = (rules, file, text) =>
  rules.some(
    (r) =>
      r.text === text.trim() &&
      (r.file === "" || r.file === "*" || r.file === file || file.startsWith(r.file.replace(/\/?$/, "/"))),
  );

function scanFile(file, raw) {
  const code = stripComments(raw);
  const found = [];
  const lits = literals(code);
  // 문자열 · 템플릿을 공백으로 지운 코드 (JSX 텍스트 찾기용)
  let blanked = code;
  for (const l of lits) blanked = blanked.slice(0, l.start) + code.slice(l.start, l.end).replace(/[^\n]/g, " ") + blanked.slice(l.end);

  for (const lit of lits) {
    const ctx = context(code, lit);
    if (ctx.skip) continue;
    const kinds = KINDS.filter(([, test]) => test(lit.text, ctx.style)).map(([k]) => k);
    if (kinds.length) found.push({ line: lineAt(code, lit.start), text: lit.text, kinds, quote: lit.template ? "`" : '"' });
  }
  for (const jt of jsxTexts(blanked)) {
    const kinds = KINDS.filter(([, test]) => test(jt.text, false)).map(([k]) => k);
    if (kinds.length) found.push({ line: lineAt(code, jt.start), text: jt.text.trim(), kinds, quote: "" });
  }
  return found.sort((a, b) => a.line - b.line);
}

runGate("lint-code-copy", "G4", (r) => {
  if (!isDir("src")) {
    r.wait("src/ 코드", "src/ 없음 — /init · /build 전");
    return;
  }
  const files = sourceFiles();
  const ex = loadExceptions();
  const hits = [];
  let skipped = 0;
  for (const f of files)
    for (const h of scanFile(f, readText(f))) {
      if (excepted(ex.rules, f, h.text)) {
        skipped++;
        continue;
      }
      hits.push(`${f}:${h.line}  ${h.quote}${h.text}${h.quote} — ${h.kinds.join(" · ")} (content.json 키로 · 예외면 ${EXCEPTIONS} 에 등록)`);
    }
  const exNote = ex.missing ? "예외 파일 없음" : `예외 ${ex.rules.length}개 · 적용 ${skipped}곳`;
  r.item(`코드 직접 문구 0 (파일 ${files.length}개 · ${exNote})`, hits);
});
