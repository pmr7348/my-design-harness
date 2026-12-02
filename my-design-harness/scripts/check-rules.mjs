#!/usr/bin/env node
/**
 * check-rules (G3) — 방향(direction.md) · SEED 매핑(seed-map.json) · Custom 등록부(custom-registry.json).
 *
 *   node scripts/check-rules.mjs            사용자 선택 뒤 (G3 판정)
 *   node scripts/check-rules.mjs --draft    사용자 선택 전 — direction.md 의 선택 · 선택 이유와 preview-review.md 만 "보류", 나머지는 같은 판정
 *
 * - 앞 단계: design/approvals.json 에 G2 기록 · artifactsHash = 현재 G2 산출물 해시
 * - direction.md: 2안 이상 · 각 안의 코드 경로(실제 폴더) · 선택(표에 있는 안) · 선택 이유
 * - seed-map.json: 계약의 화면×필수 상태를 모두 덮음 · 요소마다 실제 SEED 컴포넌트 또는 등록된 Custom
 *   · 참조 토큰이 SEED 토큰 목록(@seed-design/css 의 --seed-… 변수)에 있음
 *   · SEED 요소의 props 가 설치된 타입 정의에 있음 (lib/seed-props.mjs — 컴포넌트 .d.ts 의 Props + css/recipes 의 variant 값)
 *     없는 prop · 허용 값 밖의 값 → FAIL. 대조할 정보가 없는 것(Custom · 타입에 없는 비-SEED prop · 값 목록 없는 prop)은 "확인 불가"
 * - custom-registry.json: 항목마다 대체 불가 이유 · 명세 · 사용 토큰(1개 이상, SEED 만)
 * - visual-spec.json (guides/ui-detail.md §4): 계약의 모든 화면 · 결정(value)마다 source(prd · ds-spec · custom-spec ·
 *   ui-detail:룰ID(카탈로그에 있는 것) · llm-inferred) · SEED 부품(kind: seed)에 hierarchy/spacing 없음
 * - preview-review.md (ux-auditor preview 모드): 검수한 시안 해시 = 현재 시안 해시(src/preview/ · lib/code-hash.mjs)
 *   · 미해결 Critical/Major 0 — --draft 에서는 보류 (시안 검수는 선택 전에 돈다)
 * - 읽을 파일(screens.json · direction.md · seed-map.json · custom-registry.json · visual-spec.json · preview-review.md)이
 *   아직 없으면 그 항목은 대기(WAIT) — 있는데 틀리면 FAIL
 * - props 의 메모용 키(MEMO_KEYS · _ 로 시작하는 키)는 컴포넌트 prop 이 아니므로 대조하지 않는다 (타입에 같은 이름의 prop 이 있으면 대조)
 * design-rules.md 의 status: confirmed 는 검사하지 않는다 (/approve 가 이 PASS 뒤에 쓴다 — DECISIONS S5-04).
 */
import { runGate } from "./lib/report.mjs";
import path from "node:path";
import { PLUGIN_ROOT, exists, isDir, readJson, readText, tablesWith, cell, isBlank } from "./lib/files.mjs";
import { PATHS, loadScreens, contractCells, directionVariants } from "./lib/project.mjs";
import { checkApproval } from "./lib/approvals.mjs";
import { seedComponents, seedTokens, tokenName } from "./lib/seed.mjs";
import { seedProps, HTML_COMMON } from "./lib/seed-props.mjs";
import { computePreviewHash, shortHash } from "./lib/code-hash.mjs";

const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

/** props 안의 메모용 키 — 설명을 적는 자리라 컴포넌트 prop 이 아니다 (타입에 같은 이름의 prop 이 있으면 대조한다) */
export const MEMO_KEYS = new Set(["note", "notes", "memo", "comment", "comments", "todo"]);
const isMemoKey = (k) => MEMO_KEYS.has(k) || k.startsWith("_");

function checkTokens(list, where, tokens, errs) {
  if (!Array.isArray(list)) return errs.push(`${where}: tokens 가 배열이 아님`);
  for (const t of list) {
    const name = tokenName(t);
    if (!name) errs.push(`${where}: 토큰 "${t}" — --seed-… CSS 변수 이름으로 적기`);
    else if (tokens && !tokens.has(name)) errs.push(`${where}: 토큰 ${name} 은 SEED 토큰 목록에 없음`);
  }
}

const DRAFT = process.argv.includes("--draft");
const VISUAL_SPEC = PATHS.visualSpec;
const PREVIEW_REVIEW = PATHS.previewReview;
const UI_DETAIL = path.join(PLUGIN_ROOT, "guides/ui-detail.md");

/** guides/ui-detail.md §3 룰 카탈로그의 룰 ID (`### A. …`) — 읽을 수 없으면 null (ID 대조 생략) */
function uiDetailRuleIds() {
  const text = readText(UI_DETAIL);
  if (text === null) return null;
  return new Set([...text.matchAll(/^###\s+([A-Z])\.\s/gm)].map((m) => m[1]));
}

/** 결정의 source 값 → 오류 문구 | null */
function badSource(src, ruleIds) {
  if (!nonEmpty(src)) return "source 없음";
  const s = src.trim();
  if (["prd", "ds-spec", "custom-spec", "llm-inferred"].includes(s)) return null;
  const m = s.match(/^ui-detail:([A-Z])$/);
  if (!m) return `source "${s}" — prd · ds-spec · custom-spec · ui-detail:룰ID · llm-inferred`;
  if (ruleIds && !ruleIds.has(m[1])) return `source "${s}" — ui-detail 카탈로그에 없는 룰 ID`;
  return null;
}

/** 객체 트리에서 결정(value 또는 source 를 가진 객체)을 모두 찾아 source 를 검사 */
function checkDecisions(node, at, ruleIds, errs) {
  if (Array.isArray(node)) return node.forEach((v, i) => checkDecisions(v, `${at}[${i}]`, ruleIds, errs));
  if (!node || typeof node !== "object") return;
  if ("value" in node || "source" in node) {
    const e = badSource(node.source, ruleIds);
    if (e) errs.push(`${at}: ${e}`);
  }
  for (const [k, v] of Object.entries(node)) if (k !== "value" && k !== "source") checkDecisions(v, `${at}.${k}`, ruleIds, errs);
}

function checkVisualSpec(r, cells) {
  const labels = [
    "visual-spec.json 이 계약의 모든 화면을 덮음",
    "visual-spec 결정마다 source",
    "visual-spec SEED 부품에 hierarchy · spacing 없음",
  ];
  const vs = readJson(VISUAL_SPEC);
  const missing = [!exists(VISUAL_SPEC) && `${VISUAL_SPEC} 없음 — rules-builder(/rules) 전`, !cells && !exists(PATHS.screens) && `${PATHS.screens} 없음`].filter(Boolean);
  if (missing.length && !(exists(VISUAL_SPEC) && vs.error) && !(!cells && exists(PATHS.screens))) {
    for (const l of labels) r.wait(l, missing.join(" · "));
    return;
  }
  if (vs.error || !cells) {
    r.item(labels[0], [vs.error && `${vs.error} — rules-builder 가 guides/ui-detail.md §4 형식으로 쓴다`, !cells && "screens.json 을 읽을 수 없음"].filter(Boolean));
    r.blocked(labels[1], "visual-spec.json 또는 screens.json 을 읽을 수 없음");
    r.blocked(labels[2], "visual-spec.json 또는 screens.json 을 읽을 수 없음");
    return;
  }
  const screens = vs.data?.screens && typeof vs.data.screens === "object" && !Array.isArray(vs.data.screens) ? vs.data.screens : null;
  const cov = [];
  if (!screens) cov.push("screens 객체 없음");
  else {
    for (const sid of cells.keys()) if (!screens[sid] || typeof screens[sid] !== "object") cov.push(`${sid}: 화면 없음`);
    for (const sid of Object.keys(screens)) if (!cells.has(sid)) cov.push(`${sid}: screens.json 에 없는 화면`);
  }
  r.item(`visual-spec.json 이 계약의 모든 화면을 덮음 (${screens ? Object.keys(screens).length : 0}/${cells.size})`, cov);

  const ruleIds = uiDetailRuleIds();
  const se = [];
  const pe = [];
  for (const [sid, spec] of Object.entries(screens || {})) {
    checkDecisions(spec, sid, ruleIds, se);
    const comps = spec?.components && typeof spec.components === "object" ? spec.components : {};
    for (const [name, c] of Object.entries(comps)) {
      if (c?.kind !== "seed") continue;
      for (const k of ["hierarchy", "spacing"])
        if (c[k] !== undefined) pe.push(`${sid}.components.${name}: SEED 부품에 ${k} — 내부 디테일은 SEED 스펙 (ui-detail §1 · §4)`);
    }
  }
  r.item(labels[1], se);
  r.item(labels[2], pe);
}

function checkPreviewReview(r) {
  const hashLabel = "preview-review.md 가 현재 시안을 검수함 (시안 해시)";
  const label = "preview-review.md 미해결 Critical/Major 0";
  if (DRAFT) {
    r.pending(hashLabel, "시안 검수 전 — ux-auditor /audit preview");
    return r.pending(label, "시안 검수 전 — ux-auditor /audit preview");
  }
  const text = readText(PREVIEW_REVIEW);
  if (text === null) {
    r.wait(hashLabel, `${PREVIEW_REVIEW} 없음 — ux-auditor 시안 검수(/audit preview) 전`);
    return r.wait(label, `${PREVIEW_REVIEW} 없음`);
  }
  const m = text.match(/^\s*[-*]\s*시안 해시\s*[:：]\s*`?(sha256:[0-9a-f]{64})`?/m);
  const now = computePreviewHash().hash;
  if (!m) r.item(hashLabel, "`- 시안 해시: sha256:…` 줄 없음 — ux-auditor 가 preview/index.json 의 previewHash 를 적는다");
  else r.item(hashLabel, m[1] === now ? [] : `검수한 시안 ${shortHash(m[1])} ≠ 현재 ${shortHash(now)} — 시안이 바뀜: capture --preview → /audit preview 다시`);
  const tables = tablesWith(text, "심각도", "상태");
  if (!tables.length) return r.item(label, "| id | … | 심각도 | 근거 태그 | … | 상태 | 지적 표 없음");
  const id = (row) => cell(row, "id") || cell(row, "안.화면") || "(id 없음)";
  return r.item(
    label,
    tables
      .flatMap((t) => t.rows)
      .filter((f) => /critical|major/i.test(cell(f, "심각도")) && cell(f, "상태").trim().toLowerCase() !== "resolved")
      .map((f) => `${id(f)}: ${cell(f, "심각도").trim()} 이 ${cell(f, "상태").trim() || "상태 없음"}`),
  );
}

runGate(DRAFT ? "check-rules --draft" : "check-rules", "G3", (r) => {
  checkApproval(r, "G2");

  // ── direction.md ──
  const dir = readText(PATHS.direction);
  const pickLabel = "direction.md 선택 · 선택 이유";
  if (dir === null) {
    r.wait("direction.md 2안 · 코드 경로", `${PATHS.direction} 없음 — rules-builder(/rules) 전`);
    if (DRAFT) r.pending(pickLabel, "사용자 선택 전");
    else r.wait(pickLabel, `${PATHS.direction} 없음`);
  } else {
    const rows = directionVariants().variants;
    const de = [];
    if (rows.length < 2) de.push(`안이 ${rows.length}개 — 2안 필요`);
    for (const { name, path: p } of rows) {
      if (isBlank(p)) de.push(`${name}안: 코드 경로 비어 있음`);
      else if (!isDir(p)) de.push(`${name}안: 코드 경로 ${p} 가 없음`);
    }
    r.item(`direction.md 2안 · 코드 경로 (${rows.length}안)`, de);

    if (DRAFT) r.pending(pickLabel, "사용자 선택 전");
    else {
      const pe = [];
      const pick = dir.match(/^\s*[-*]\s*선택\s*[:：]\s*(.*)$/m);
      const reason = dir.match(/^\s*[-*]\s*선택 이유\s*[:：]\s*(.*)$/m);
      const choice = pick ? pick[1].replace(/[—–-].*$/, "").trim() : "";
      if (!pick || isBlank(pick[1]) || /미정/.test(pick[1])) pe.push("선택: 비어 있거나 미정 — 사용자 선택을 받아 기입");
      else if (!rows.some((v) => v.name === choice)) pe.push(`선택 "${choice}" 가 표의 안에 없음`);
      if (!reason || isBlank(reason[1])) pe.push("선택 이유: 비어 있음");
      r.item(pickLabel, pe);
    }
  }

  // ── SEED 목록 (설치된 패키지) ──
  const comps = seedComponents();
  const toks = seedTokens();
  r.item(
    "SEED 패키지 목록 읽기",
    [comps.error, toks.error].filter(Boolean),
  );
  const seedNames = comps.names;
  const seedToks = toks.tokens;

  // ── custom-registry.json ──
  const reg = readJson(PATHS.registry);
  const customNames = new Set();
  if (reg.error && !exists(PATHS.registry)) r.wait("custom-registry.json 이유 · 명세 · SEED 토큰", `${reg.error} — rules-builder(/rules) 전`);
  else if (reg.error) r.item("custom-registry.json 이유 · 명세 · SEED 토큰", reg.error);
  else {
    const re = [];
    const list = reg.data?.components;
    if (!Array.isArray(list)) re.push("components 배열 없음");
    else
      for (const [i, c] of list.entries()) {
        const at = nonEmpty(c?.name) ? c.name : `components[${i}]`;
        if (!nonEmpty(c?.name)) re.push(`${at}: name 없음`);
        else if (customNames.has(c.name)) re.push(`${at}: 이름 중복`);
        else customNames.add(c.name);
        if (nonEmpty(c?.name) && seedNames?.has(c.name)) re.push(`${at}: SEED 에 같은 이름의 컴포넌트가 있음`);
        if (!nonEmpty(c?.reason)) re.push(`${at}: SEED 로 대체할 수 없는 이유(reason) 없음`);
        if (!c?.spec || typeof c.spec !== "object" || !Object.keys(c.spec).length) re.push(`${at}: 명세(spec) 없음`);
        if (!Array.isArray(c?.tokens) || !c.tokens.length) re.push(`${at}: 사용 토큰(tokens) 1개 이상`);
        else checkTokens(c.tokens, at, seedToks, re);
      }
    r.item(`custom-registry.json 이유 · 명세 · SEED 토큰 (${customNames.size}개)`, re);
  }

  // ── seed-map.json ──
  const { data: contract, error: cErr } = loadScreens();
  const cells = cErr ? null : contractCells(contract);
  checkSeedMap(r, cells, cErr, seedNames, seedToks, customNames);

  // ── visual-spec.json · preview-review.md ──
  checkVisualSpec(r, cells);
  checkPreviewReview(r);
});

function checkSeedMap(r, cells, cErr, seedNames, seedToks, customNames) {
  const map = readJson(PATHS.seedMap);
  const missing = [!exists(PATHS.seedMap) && `${PATHS.seedMap} 없음 — rules-builder(/rules) 전`, cErr && !exists(PATHS.screens) && `${PATHS.screens} 없음`].filter(Boolean);
  if (missing.length && !(exists(PATHS.seedMap) && map.error) && !(cErr && exists(PATHS.screens))) {
    for (const l of [
      "seed-map.json 이 계약의 화면×필수 상태를 덮음",
      "seed-map 요소 → 실제 SEED 컴포넌트 또는 등록된 Custom",
      "seed-map 토큰이 SEED 토큰 목록에 있음",
      "seed-map props 가 설치된 SEED 타입 정의에 있음",
    ])
      r.wait(l, missing.join(" · "));
    return;
  }
  if (map.error || cErr) {
    r.item("seed-map.json 이 계약의 화면×필수 상태를 덮음", [map.error, cErr].filter(Boolean));
    r.blocked("seed-map 요소 → 실제 SEED 컴포넌트 또는 등록된 Custom", "seed-map.json 또는 screens.json 을 읽을 수 없음");
    r.blocked("seed-map 토큰이 SEED 토큰 목록에 있음", "seed-map.json 또는 screens.json 을 읽을 수 없음");
    return;
  }
  const screens = map.data?.screens && typeof map.data.screens === "object" ? map.data.screens : {};
  const cov = [];
  if (!map.data?.screens) cov.push("screens 객체 없음");
  for (const [sid, states] of cells)
    for (const st of states) {
      const els = screens[sid]?.[st];
      if (!Array.isArray(els)) cov.push(`${sid}.${st}: 매핑 없음`);
      else if (!els.length) cov.push(`${sid}.${st}: 요소가 비어 있음`);
    }
  for (const [sid, states] of Object.entries(screens)) {
    if (!cells.has(sid)) {
      cov.push(`${sid}: screens.json 에 없는 화면`);
      continue;
    }
    for (const st of Object.keys(states || {}))
      if (!cells.get(sid).has(st)) cov.push(`${sid}.${st}: 필수 상태가 아님 (제외 상태·없는 상태는 키를 만들지 않음)`);
  }
  r.item("seed-map.json 이 계약의 화면×필수 상태를 덮음", cov);

  const ce = [];
  const te = [];
  for (const [sid, states] of Object.entries(screens))
    for (const [st, els] of Object.entries(states || {})) {
      if (!Array.isArray(els)) continue;
      for (const [i, el] of els.entries()) {
        const at = `${sid}.${st}.${el?.element || `[${i}]`}`;
        if (!nonEmpty(el?.element)) ce.push(`${at}: element 이름 없음`);
        if (el?.kind === "seed") {
          if (!nonEmpty(el.component)) ce.push(`${at}: component 없음`);
          else if (seedNames && !seedNames.has(el.component))
            ce.push(`${at}: "${el.component}" 는 SEED(@seed-design/react) 에 없는 컴포넌트`);
        } else if (el?.kind === "custom") {
          if (!customNames.has(el.component)) ce.push(`${at}: Custom "${el.component}" 는 custom-registry.json 에 등록되지 않음`);
        } else ce.push(`${at}: kind "${el?.kind}" — seed | custom`);
        if (el?.tokens !== undefined) checkTokens(el.tokens, at, seedToks, te);
      }
    }
  r.item("seed-map 요소 → 실제 SEED 컴포넌트 또는 등록된 Custom", ce);
  r.item("seed-map 토큰이 SEED 토큰 목록에 있음", te);
  checkSeedProps(r, screens, seedNames);
}

function brief(list, n = 8) {
  if (!list.length) return "없음";
  return list.slice(0, n).join(" · ") + (list.length > n ? ` 외 ${list.length - n}개` : "");
}

function show(v) {
  return JSON.stringify(v);
}

/**
 * seed-map 의 props ↔ 설치된 SEED 타입 정의.
 *   prop 이 타입에 있음 · 값 목록(리터럴 유니온)이 있음 → 값이 목록 안이어야 PASS
 *   prop 이 타입에 없음 · 컴포넌트 타입이 닫힘(모든 base 를 읽음) → FAIL
 *   prop 이 타입에 없음 · 열림(React.* · 다른 패키지 base) → SEED 전용 스타일 prop(recipe variant · StyleProps)이면 FAIL, 아니면 확인 불가
 */
function checkSeedProps(r, screens, seedNames) {
  const label = "seed-map props 가 설치된 SEED 타입 정의에 있음";
  const sp = seedProps();
  if (sp.error) return r.blocked(label, sp.error);
  const fe = [];
  const un = [];
  for (const [sid, states] of Object.entries(screens))
    for (const [st, els] of Object.entries(states || {})) {
      if (!Array.isArray(els)) continue;
      for (const [i, el] of els.entries()) {
        const props = el?.props;
        if (!props || typeof props !== "object" || !Object.keys(props).length) continue;
        const at = `${sid}.${st}.${el?.element || `[${i}]`}`;
        const isSeed = el.kind === "seed" && nonEmpty(el.component) && (!seedNames || seedNames.has(el.component));
        const def = isSeed ? sp.propsOf(el.component) : null;
        // 메모용 키(note 등)는 대조 대상이 아니다 — 타입에 같은 이름의 prop 이 있을 때만 대조
        const entries = Object.entries(props).filter(([k]) => !isMemoKey(k) || def?.props.has(k));
        if (!entries.length) continue;
        if (el.kind === "custom") {
          un.push(`${at}: Custom "${el.component}" — SEED 패키지와 대조 제외 (명세는 custom-registry.json)`);
          continue;
        }
        if (!isSeed) continue; // 위 항목에서 FAIL
        if (!def) {
          un.push(`${at}: ${el.component} 의 Props 타입을 찾지 못함 — props ${entries.map(([k]) => k).join(" · ")} 대조 불가`);
          continue;
        }
        for (const [k, v] of entries) {
          if (def.props.has(k)) {
            const allowed = def.props.get(k);
            if (!allowed) un.push(`${at}: ${el.component}.${k}=${show(v)} — 값 목록이 타입에 없음 (prop 은 있음)`);
            else if (typeof v === "object" && v !== null) un.push(`${at}: ${el.component}.${k}=${show(v)} — 객체 값은 대조 불가`);
            else if (![...allowed].some((a) => String(a) === String(v)))
              fe.push(`${at}: ${el.component}.${k}=${show(v)} — 허용 값 아님 (${[...allowed].map(show).join(" | ")})`);
          } else if (!def.open) fe.push(`${at}: ${el.component} 는 prop "${k}" 를 받지 않음 (설치된 타입 정의에 없음)`);
          else if (sp.styleProps.has(k) && !HTML_COMMON.has(k))
            fe.push(`${at}: ${el.component} 는 SEED 스타일 prop "${k}" 를 받지 않음 — 렌더에서 무시됨 (받는 SEED prop: ${brief([...def.props.keys()])})`);
          else un.push(`${at}: ${el.component}.${k} — SEED 타입에 없음 (${def.openFrom.join(" · ")} 에서 올 수 있음)`);
        }
      }
    }
  r.item(label, fe);
  r.unverified("seed-map props 대조", un);
}
