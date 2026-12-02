#!/usr/bin/env node
/**
 * check-contract (G2) — 화면 계약(screens.json) · 시나리오(flows.md) · 사전 점검(ux-precheck.md).
 *
 *   node scripts/check-contract.mjs
 *
 * 필드 규칙은 agents/structure-builder.md §3 표 그대로. 추가로
 * - flows.md 의 상태 칸은 그 화면의 필수 상태 id 만 (DECISIONS S5-02b)
 * - PRD.md 범위 표에 화면 행이 있으면 prdScope 가 그 목록과 같아야 한다
 * - 읽을 파일(screens.json · flows.md · analysis.md · ux-precheck.md)이 아직 없으면 그 항목은 대기(WAIT) — 있는데 틀리면 FAIL
 * - 화면의 viewport(선택 · 없으면 mobile)는 design/config.json 화면 크기 목록에 있는 이름
 * - 필수 상태의 overlays(선택 · 겹침 화면): id kebab · 상태 안에서 중복 없음 · kind sheet|dialog|toast|popover
 *   · open.steps 1개 이상(줄마다 { click } 또는 { fill, value }) · open.waitFor — 조작 대상은 data-testid 값(kebab)
 *   제외한 상태에는 overlays 금지 · overlays 가 없는 옛 계약은 그대로 통과
 */
import { runGate } from "./lib/report.mjs";
import { exists, readText, parseSections, tablesWith, cell, isBlank } from "./lib/files.mjs";
import { PATHS, loadScreens, patternRows, contractCells, viewports, viewportName, OVERLAY_KINDS } from "./lib/project.mjs";

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

/** PRD.md 범위 섹션 표의 화면 칸 (채워진 것만) */
function prdScreens() {
  const text = readText(PATHS.prd);
  if (text === null) return [];
  const sec = parseSections(text).find((s) => s.level >= 2 && s.title.replace(/\s+/g, "").startsWith("범위"));
  if (!sec) return [];
  return tablesWith(sec.body.join("\n"), "화면")
    .flatMap((t) => t.rows)
    .map((row) => cell(row, "화면").trim())
    .filter((v) => !isBlank(v));
}

/** 필수 상태의 겹침 화면 목록 (선택 항목) */
function checkOverlays(where, overlays, errs) {
  if (!Array.isArray(overlays)) return errs.push(`${where}: overlays 가 배열이 아님`);
  const seen = new Set();
  for (const [i, o] of overlays.entries()) {
    if (!o || !nonEmpty(o.id)) {
      errs.push(`${where}.overlays[${i}]: id 없음`);
      continue;
    }
    const at = `${where}.${o.id}`;
    if (!KEBAB.test(o.id)) errs.push(`${at}: 겹침 화면 id 는 소문자 kebab-case`);
    if (seen.has(o.id)) errs.push(`${at}: 겹침 화면 id 중복`);
    seen.add(o.id);
    if (!OVERLAY_KINDS.includes(o.kind)) errs.push(`${at}: kind "${o.kind}" — ${OVERLAY_KINDS.join(" | ")}`);
    const open = o.open;
    if (!open || typeof open !== "object") {
      errs.push(`${at}: open 없음 — { steps: [{ click: testid } | { fill: testid, value }], waitFor: testid }`);
      continue;
    }
    if (!Array.isArray(open.steps) || !open.steps.length) errs.push(`${at}: open.steps 가 비었음 — 여는 조작 1개 이상`);
    else
      for (const [j, st] of open.steps.entries()) {
        const kinds = ["click", "fill"].filter((k) => st?.[k] !== undefined);
        if (kinds.length !== 1) errs.push(`${at}: open.steps[${j}] 는 click 또는 fill 하나`);
        else if (!KEBAB.test(String(st[kinds[0]]))) errs.push(`${at}: open.steps[${j}].${kinds[0]} "${st[kinds[0]]}" — data-testid 값 (소문자 kebab-case)`);
        else if (kinds[0] === "fill" && typeof st.value !== "string") errs.push(`${at}: open.steps[${j}] fill 에 value(문자열) 없음`);
      }
    if (!KEBAB.test(String(open.waitFor ?? ""))) errs.push(`${at}: open.waitFor "${open.waitFor ?? ""}" — 떠야 할 요소의 data-testid 값 (소문자 kebab-case)`);
  }
}

function checkStates(screen, errs) {
  const at = screen.id;
  if (!Array.isArray(screen.states)) return errs.push(`${at}: states 가 배열이 아님`);
  const seen = new Map();
  for (const [i, s] of screen.states.entries()) {
    if (!s || !nonEmpty(s.id)) {
      errs.push(`${at}.states[${i}]: id 없음`);
      continue;
    }
    const where = `${at}.${s.id}`;
    if (seen.has(s.id)) {
      const both = seen.get(s.id) !== s.required;
      errs.push(
        both
          ? `${where}: 필수(required: true)와 제외(required: false)에 동시에 들어 있음 — 한 상태 id 는 한 번만`
          : `${where}: 상태 id 중복`,
      );
    }
    seen.set(s.id, s.required);
    if (typeof s.required !== "boolean") {
      errs.push(`${where}: required 가 true/false 가 아님`);
      continue;
    }
    if (!s.required) {
      if (!nonEmpty(s.reason)) errs.push(`${where}: 제외한 상태에 reason 없음`);
      if (s.primaryAction !== undefined) errs.push(`${where}: 제외한 상태에 primaryAction 이 있음`);
      if (s.overlays !== undefined) errs.push(`${where}: 제외한 상태에 overlays 가 있음`);
      continue;
    }
    if (s.overlays !== undefined) checkOverlays(where, s.overlays, errs);
    const pa = s.primaryAction;
    if (!pa || typeof pa !== "object") {
      errs.push(`${where}: 필수 상태에 primaryAction 없음`);
      continue;
    }
    const actions = pa.actions;
    if (!Array.isArray(actions) || actions.some((a) => !nonEmpty(a))) {
      errs.push(`${where}: primaryAction.actions 가 행동 id 배열이 아님`);
      continue;
    }
    if (pa.policy === "single") {
      if (actions.length !== 1) errs.push(`${where}: single 은 행동 id 정확히 하나 (지금 ${actions.length}개)`);
    } else if (pa.policy === "collection") {
      if (actions.length < 1) errs.push(`${where}: collection 은 행동 id 1개 이상`);
    } else if (pa.policy === "none") {
      if (actions.length) errs.push(`${where}: none 은 actions 빈 배열`);
      if (!nonEmpty(pa.reason)) errs.push(`${where}: none 은 reason 필수`);
    } else {
      errs.push(`${where}: policy "${pa.policy}" — single | collection | none`);
    }
  }
  const def = screen.states.find((s) => s && s.id === "default");
  if (!def) errs.push(`${at}: default 상태 없음`);
  else if (def.required !== true) errs.push(`${at}.default: required: true 여야 함`);
}

runGate("check-contract", "G2", (r) => {
  // ── screens.json 형식 ──
  const { data, error } = loadScreens();
  const WAIT_LABELS = ["PRD 범위 일치", "화면 필드", "화면 크기", "상태 · 주 행동 정책", "레퍼런스 매칭", "flows.md 참조"];
  if (error && !exists(PATHS.screens)) {
    r.wait("screens.json 형식", `${error} — structure-builder(/structure) 전`);
    for (const l of WAIT_LABELS) r.wait(l, "screens.json 없음");
  } else if (error) {
    r.item("screens.json 형식", error);
    for (const l of WAIT_LABELS) r.blocked(l, "screens.json 을 읽을 수 없음");
  } else {
    const fmt = [];
    if (!Array.isArray(data.prdScope) || !data.prdScope.length || data.prdScope.some((p) => !nonEmpty(p)))
      fmt.push("prdScope 가 비어 있지 않은 문자열 배열이 아님");
    if (!data.screens.length) fmt.push("screens 가 비어 있음");
    const ids = new Map();
    for (const [i, s] of data.screens.entries()) {
      if (!s || !nonEmpty(s.id)) fmt.push(`screens[${i}]: id 없음`);
      else if (!KEBAB.test(s.id)) fmt.push(`${s.id}: id 는 소문자 kebab-case`);
      else if (ids.has(s.id)) fmt.push(`${s.id}: 화면 id 중복`);
      if (s?.id) ids.set(s.id, true);
    }
    r.item("screens.json 형식", fmt);

    // ── PRD 범위 ──
    const scope = Array.isArray(data.prdScope) ? data.prdScope : [];
    const sc = [];
    for (const p of scope) if (!data.screens.some((s) => s?.prdRef === p)) sc.push(`prdScope "${p}" 에 해당하는 화면 없음`);
    for (const s of data.screens) if (s?.id && !scope.includes(s.prdRef)) sc.push(`${s.id}: prdRef "${s.prdRef ?? ""}" 가 prdScope 에 없음`);
    const prd = prdScreens();
    if (prd.length) {
      for (const p of prd) if (!scope.includes(p)) sc.push(`PRD 범위 표의 "${p}" 가 prdScope 에 없음`);
      for (const p of scope) if (!prd.includes(p)) sc.push(`prdScope "${p}" 가 PRD 범위 표에 없음`);
    }
    r.item(`PRD 범위 일치 (화면 ${data.screens.length}개 · 범위 ${scope.length}개)`, sc);

    // ── 화면 필드 ──
    const fe = [];
    for (const s of data.screens) {
      if (!s?.id) continue;
      if (!nonEmpty(s.purpose)) fe.push(`${s.id}: purpose 비어 있음`);
      if (!Number.isInteger(s.pyramidTarget) || s.pyramidTarget < 3 || s.pyramidTarget > 6)
        fe.push(`${s.id}: pyramidTarget ${JSON.stringify(s.pyramidTarget)} — 3 이상 6 이하 정수`);
      if (s.primaryAction !== undefined) fe.push(`${s.id}: 화면 단위 primaryAction 금지 (주 행동은 상태 단위)`);
    }
    r.item("화면 필드 (목적 · 피라미드 3단계 이상 · 화면 단위 주 행동 없음)", fe);

    // ── 화면 크기 ──
    const vp = viewports();
    const names = Object.keys(vp.viewports);
    const ve = [...vp.errors];
    for (const s of data.screens) {
      if (!s?.id) continue;
      const name = viewportName(s);
      if (typeof name !== "string" || !name.trim()) ve.push(`${s.id}: viewport ${JSON.stringify(name)} — config 의 화면 크기 이름`);
      else if (!names.includes(name))
        ve.push(
          `${s.id}: viewport "${name}"${s.viewport === undefined ? " (없어서 기본값)" : ""} 는 ${PATHS.config} 에 없음 (있는 이름: ${names.join(", ") || "없음"})`,
        );
    }
    r.item(`화면 크기 (viewport 가 config 의 이름 · ${names.join(", ")})`, ve);

    // ── 상태 ──
    const se = [];
    for (const s of data.screens) if (s?.id) checkStates(s, se);
    r.item("상태 · 주 행동 정책 (default 필수 · single/collection/none · 제외 사유)", se);

    // ── 레퍼런스 매칭 ──
    const pr = patternRows();
    if (pr.error && !exists(PATHS.analysis)) r.wait("레퍼런스 매칭이 analysis.md 실제 패턴", `${pr.error} — G1(/analyze) 전`);
    else if (pr.error) r.item("레퍼런스 매칭이 analysis.md 실제 패턴", pr.error);
    else {
      const known = new Set(pr.rows.map((p) => p.id));
      const re = [];
      for (const s of data.screens) {
        if (!s?.id) continue;
        if (!Array.isArray(s.referenceMatch) || !s.referenceMatch.length) re.push(`${s.id}: referenceMatch 1개 이상`);
        else for (const id of s.referenceMatch) if (!known.has(id)) re.push(`${s.id}: "${id}" 는 analysis.md 패턴 표에 없음`);
      }
      r.item("레퍼런스 매칭이 analysis.md 실제 패턴", re);
    }

    // ── flows.md ──
    const flows = readText(PATHS.flows);
    if (flows === null) r.wait("flows.md 참조 (화면 id · 필수 상태 id)", `${PATHS.flows} 없음 — structure-builder(/structure) 전`);
    else {
      const cells = contractCells(data);
      const rows = tablesWith(flows, "화면 id").flatMap((t) => t.rows);
      const fl = rows.length ? [] : ["| 단계 | 화면 id | 상태 | … | 시나리오 표 없음"];
      for (const row of rows) {
        const sid = cell(row, "화면 id").replace(/`/g, "").trim();
        const st = cell(row, "상태").replace(/`/g, "").trim();
        const next = cell(row, "다음 화면 id").replace(/`/g, "").trim();
        if (!cells.has(sid)) {
          fl.push(`화면 id "${sid}" 는 screens.json 에 없음`);
          continue;
        }
        if (!cells.get(sid).has(st))
          fl.push(`${sid} 의 상태 "${st}" 는 필수 상태가 아님 (필수: ${[...cells.get(sid)].join(", ")})`);
        if (!isBlank(next) && !cells.has(next)) fl.push(`다음 화면 id "${next}" 는 screens.json 에 없음`);
      }
      r.item("flows.md 참조 (화면 id · 필수 상태 id)", fl);
    }
  }

  // ── ux-precheck.md ──
  const pc = readText(PATHS.precheck);
  if (pc === null) {
    r.wait("ux-precheck.md 지적 근거 태그 누락 0", `${PATHS.precheck} 없음 — ux-auditor 사전 점검(/audit) 전`);
    r.wait("ux-precheck.md 미해결 Critical 0", "ux-precheck.md 없음");
    return;
  }
  const tables = tablesWith(pc, "심각도", "근거 태그");
  if (!tables.length) {
    r.item("ux-precheck.md 지적 근거 태그 누락 0", "| id | … | 심각도 | 근거 태그 | … | 지적 표 없음");
    r.blocked("ux-precheck.md 미해결 Critical 0", "지적 표 없음");
    return;
  }
  const findings = tables.flatMap((t) => t.rows);
  const label = (row) => cell(row, "id") || cell(row, "화면.상태") || "(id 없음)";
  r.item(
    `ux-precheck.md 지적 근거 태그 누락 0 (지적 ${findings.length}개)`,
    findings.filter((f) => isBlank(cell(f, "근거 태그"))).map((f) => `${label(f)}: 근거 태그 비어 있음`),
  );
  r.item(
    "ux-precheck.md 미해결 Critical 0",
    findings
      .filter((f) => /critical/i.test(cell(f, "심각도")) && cell(f, "상태").trim().toLowerCase() !== "resolved")
      .map((f) => `${label(f)}: Critical 이 ${cell(f, "상태") || "상태 없음"}`),
  );
});
