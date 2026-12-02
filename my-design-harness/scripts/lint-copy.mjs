#!/usr/bin/env node
/**
 * lint-copy (G3 문구) — content.json.
 *
 *   node scripts/lint-copy.mjs
 *
 * - 앞 단계: design/approvals.json 에 G2 기록 · artifactsHash = 현재 G2 산출물 해시
 * - 계약의 모든 화면×필수 상태에 문구 1개 이상 · 계약에 없는 화면·상태(제외 상태 포함) 키 없음
 * - 자동 판별 가능한 라이팅 규칙 위반 0:
 *     맞춤법 표 (guides/ux-writing.md §4.1 · §4.2 · §4.3 중 문자열로 가를 수 있는 것)
 *     크롬 문구 끝 마침표 (§4.4 — content.json 문구는 모두 UI 크롬으로 본다. 하십시오체 문장은 제외)
 *     프로젝트 사전의 금지 표기 (design/rules/ux-writing.project.md §2 "쓰지 않는 표기")
 * - content.json · screens.json 이 아직 없으면 대기(WAIT) — 있는데 틀리면 FAIL
 * 검사 대상 문구: screens.{화면}.{상태}.* · common.* (notes 는 제외)
 */
import { runGate } from "./lib/report.mjs";
import { exists, readJson, readText, parseSections, tablesWith, cell, isBlank } from "./lib/files.mjs";
import { PATHS, loadScreens, contractCells } from "./lib/project.mjs";
import { checkApproval } from "./lib/approvals.mjs";

// ── 맞춤법 표 ───────────────────────────────────────────────
const hangulJong = (ch) => {
  const c = ch.charCodeAt(0) - 0xac00;
  return c >= 0 && c < 11172 ? c % 28 : -1; // 0 = 받침 없음 · 4 = ㄴ · 8 = ㄹ
};

const WORD_FIXES = [
  ["아니오", "아니요", "§4.1 대답은 '아니요'"],
  ["몇일", "며칠", "§4.1"],
  ["되요", "돼요", "§4.1 되/돼"],
  ["돼면", "되면", "§4.1 되/돼"],
  ["네비게이션", "내비게이션", "§4.3"],
  ["난센스", null, null],
  ["라이센스", "라이선스", "§4.3"],
  ["리더쉽", "리더십", "§4.3"],
  ["레포트", "리포트", "§4.3"],
  ["매니아", "마니아", "§4.3"],
  ["메세지", "메시지", "§4.3"],
  ["멤버쉽", "멤버십", "§4.3"],
  ["뱃지", "배지", "§4.3"],
  ["비지니스", "비즈니스", "§4.3"],
  ["스케쥴", "스케줄", "§4.3"],
  ["악세사리", "액세서리", "§4.3"],
  ["악세서리", "액세서리", "§4.3"],
  ["워크샵", "워크숍", "§4.3"],
  ["컨셉", "콘셉트", "§4.3"],
  ["컨텐츠", "콘텐츠", "§4.3"],
  ["컨텐트", "콘텐츠", "§4.3"],
  ["타겟", "타깃", "§4.3"],
  ["판넬", "패널", "§4.3"],
  ["화이팅", "파이팅", "§4.3"],
].filter(([, fix]) => fix);

/** 문구 하나 → 위반 설명 배열 */
function spelling(text) {
  const out = [];
  for (const [bad, fix, ref] of WORD_FIXES) if (text.includes(bad)) out.push(`"${bad}" → "${fix}" (${ref})`);
  // -ㄹ께요 → -ㄹ게요 (ㄹ받침 음절 뒤 '께')
  for (const m of text.matchAll(/([가-힣])께/g))
    if (hangulJong(m[1]) === 8) out.push(`"${m[0]}" → "${m[1]}게" (§4.1 종결어미 '-게요')`);
  // -율/-률: 받침 없음·ㄴ받침 뒤 '율', 그 밖 '률'
  for (const m of text.matchAll(/([가-힣])(율|률)/g)) {
    const j = hangulJong(m[1]);
    const want = j === 0 || j === 4 ? "율" : "률";
    if (m[2] !== want) out.push(`"${m[0]}" → "${m[1]}${want}" (§4.1 율/률)`);
  }
  // 숫자 뒤 '연도' · 띄어 쓴 '년도'
  for (const m of text.matchAll(/\d+\s*연도/g)) out.push(`"${m[0]}" → 숫자 뒤는 '년도' (§4.1)`);
  for (const m of text.matchAll(/(^|\s)년도/g)) out.push(`"${m[0].trim()}" → 단독은 '연도' (§4.1)`);
  // 띄어쓰기
  for (const m of text.matchAll(/[가-힣]야(합니다|해요|하는|할)/g)) out.push(`"${m[0]}" → '-야 하다' 띄움 (§4.2)`);
  for (const m of text.matchAll(/[가-힣]\s+수록/g)) out.push(`"${m[0]}" → '-ㄹ수록' 붙임 (§4.2)`);
  for (const m of text.matchAll(/\S\s+(까지|부터)(?![가-힣])/g)) out.push(`"${m[0]}" → 조사는 붙임 (§4.2)`);
  for (const m of text.matchAll(/\d\s+(회|개|명|건|번째|년|월|일|시간|분|초)(?![가-힣])/g))
    out.push(`"${m[0]}" → 숫자 뒤 단위는 붙임 (§4.2)`);
  return out;
}

/** 크롬 문구 끝 마침표 — 날짜(…12.) · 말줄임(... …) · 하십시오체 문장(…니다. …시오.)은 제외 */
function trailingPeriod(text) {
  const t = text.trim();
  if (!t.endsWith(".")) return false;
  if (/\.\.\.$/.test(t) || /\d\.$/.test(t)) return false;
  if (/(니다|시오)\.$/.test(t)) return false;
  return true;
}

/** 프로젝트 용어 사전 → { banned: [표기], preferred: [확정 용어] } */
function projectDictionary() {
  const text = readText(PATHS.writingRules);
  if (text === null) return { error: `${PATHS.writingRules} 없음 — 템플릿을 복사해 두세요` };
  const sec = parseSections(text).find((s) => s.title.includes("용어 사전"));
  const rows = sec ? tablesWith(sec.body.join("\n"), "쓰지 않는 표기").flatMap((t) => t.rows) : [];
  const words = (v) =>
    String(v ?? "")
      .split(/[,，·/]/)
      .map((s) => s.replace(/[`"'()]/g, "").trim())
      .filter((s) => !isBlank(s));
  return {
    banned: rows.flatMap((row) => words(cell(row, "쓰지 않는 표기"))),
    preferred: rows.flatMap((row) => words(cell(row, "확정 용어"))),
  };
}

/** content.json 의 문구 → [{ key, text }] */
function strings(content) {
  const out = [];
  const walk = (node, key) => {
    if (typeof node === "string") out.push({ key, text: node });
    else if (node && typeof node === "object")
      for (const [k, v] of Object.entries(node)) walk(v, key ? `${key}.${k}` : k);
  };
  walk(content.screens, "screens");
  walk(content.common, "common");
  return out;
}

runGate("lint-copy", "G3", (r) => {
  checkApproval(r, "G2");

  const { data: content, error } = readJson(PATHS.content);
  const { data: contract, error: cErr } = loadScreens();
  const LABELS = ["맞춤법 표 위반 0", "크롬 문구 마침표 0", "프로젝트 사전 금지 표기 0"];
  const missing = [
    !exists(PATHS.content) && `${PATHS.content} 없음 — ux-writer(/write-copy) 전`,
    !exists(PATHS.screens) && `${PATHS.screens} 없음 — G2(/structure) 전`,
  ].filter(Boolean);
  const broken = [exists(PATHS.content) && error, exists(PATHS.screens) && cErr].filter(Boolean);
  if (missing.length && !broken.length) {
    r.wait("content.json 이 계약의 화면×필수 상태를 덮음", missing.join(" · "));
    for (const l of LABELS) r.wait(l, missing.join(" · "));
    return;
  }
  if (error || cErr) {
    r.item("content.json 이 계약의 화면×필수 상태를 덮음", [error, cErr].filter(Boolean));
    for (const l of LABELS) r.blocked(l, "content.json 또는 screens.json 을 읽을 수 없음");
    return;
  }

  // ── 화면×상태 ──
  const cells = contractCells(contract);
  const screens = content?.screens && typeof content.screens === "object" ? content.screens : {};
  const cov = content?.screens ? [] : ["screens 객체 없음"];
  let total = 0;
  let filled = 0;
  for (const [sid, states] of cells)
    for (const st of states) {
      total++;
      const node = screens[sid]?.[st];
      const has = node && typeof node === "object" && Object.values(node).some((v) => typeof v === "string" && v.trim());
      if (has) filled++;
      else cov.push(`${sid}.${st}: 문구 없음`);
    }
  for (const [sid, states] of Object.entries(screens)) {
    if (!cells.has(sid)) {
      cov.push(`${sid}: screens.json 에 없는 화면`);
      continue;
    }
    for (const st of Object.keys(states || {}))
      if (!cells.get(sid).has(st)) cov.push(`${sid}.${st}: 필수 상태가 아님 (제외 상태·없는 상태는 키를 만들지 않음)`);
  }
  r.item(`content.json 이 계약의 화면×필수 상태를 덮음 (${filled}/${total}칸)`, cov);

  const all = strings(content);
  const dict = projectDictionary();
  // 프로젝트 확정 용어는 core 맞춤법 표보다 우선 (adapter 우선) — 확정 용어 안의 글자는 가리고 검사
  const mask = (text, words = dict.preferred || []) =>
    words.reduce((t, w) => t.split(w).join("□".repeat(w.length)), text);

  r.item(
    "맞춤법 표 위반 0",
    all.flatMap(({ key, text }) => spelling(mask(text)).map((m) => `${key}: ${m}`)),
  );
  r.item(
    "크롬 문구 마침표 0",
    all.filter(({ text }) => trailingPeriod(text)).map(({ key, text }) => `${key}: "${text}" — 끝 마침표 빼기 (§4.4)`),
  );
  if (dict.error) r.item("프로젝트 사전 금지 표기 0", dict.error);
  else
    r.item(
      `프로젝트 사전 금지 표기 0 (금지 ${dict.banned.length}개)`,
      all.flatMap(({ key, text }) =>
        // 금지 표기를 품은 확정 용어만 가린다 (예: 확정 "소모임" 안의 금지 "모임")
        dict.banned
          .filter((b) => mask(text, dict.preferred.filter((p) => p.includes(b))).includes(b))
          .map((b) => `${key}: "${b}" — 프로젝트 사전에서 쓰지 않는 표기`),
      ),
    );
});
