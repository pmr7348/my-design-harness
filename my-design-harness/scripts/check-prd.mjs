#!/usr/bin/env node
/**
 * check-prd (G0) — PRD 필수 섹션 · 가정 로그.
 *
 *   node scripts/check-prd.mjs [PRD 경로 (기본 PRD.md)]
 *
 * 필수 섹션: 목표 · 대상 사용자 · 핵심 과업 · 범위 · 제외 항목 · 성공 기준
 * PRD 가 아직 없으면 대기(WAIT). design/00-prd/prd-check.md 는 빈 항목이 없어도 항상 있어야 한다 ("빈 항목 없음" — P1 이 이 파일로 P0 완료를 본다).
 * 섹션이 없거나 비었으면 그 파일의 가정 로그에 그 항목 행(가정 · 근거 채움)이 있어야 통과.
 *
 * "비었다" 판정: 템플릿(template/PRD.md)과 똑같은 줄 · `{…}` 자리표시 · 빈 목록 기호 · 빈 표 행 · 인용(>)
 * · "라벨:" 뒤가 빈 줄만 있으면 빈 섹션이다.
 */
import path from "node:path";
import { runGate } from "./lib/report.mjs";
import { PLUGIN_ROOT, readText, parseSections, tablesWith, cell, isBlank, splitRow } from "./lib/files.mjs";
import { PATHS } from "./lib/project.mjs";
import { readFileSync, existsSync } from "node:fs";

const REQUIRED = ["목표", "대상 사용자", "핵심 과업", "범위", "제외 항목", "성공 기준"];

const norm = (s) => s.replace(/\s+/g, "");
const titleMatches = (title, name) => norm(title).startsWith(norm(name));

function templateLines() {
  const p = path.join(PLUGIN_ROOT, "template", "PRD.md");
  if (!existsSync(p)) return new Set();
  return new Set(
    readFileSync(p, "utf-8").replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean),
  );
}

function isContentLine(line, tmpl) {
  const l = line.trim();
  if (!l || l.startsWith(">") || tmpl.has(l)) return false;
  if (/^\|(\s*:?-{2,}:?\s*\|)+$/.test(l)) return false; // 표 구분줄
  if (/^\|.*\|$/.test(l)) return splitRow(l).some((c) => !isBlank(c));
  if (/^(-{3,}|\*{3,})$/.test(l)) return false; // 가로줄
  const body = l
    .replace(/^([-*+]|\d+\.)\s*/, "")
    .replace(/\{[^}]*\}/g, "")
    .replace(/^[^:：]{1,20}[:：]/, "")
    .trim();
  return body !== "";
}

runGate("check-prd", "G0", (r) => {
  const prdPath = process.argv[2] || PATHS.prd;
  const text = readText(prdPath);
  if (text === null) return r.wait(`${prdPath} 있음`, `${prdPath} 없음 — /init 으로 틀을 받거나 PRD 를 두세요`);
  r.item(`${prdPath} 있음`);

  const tmpl = templateLines();
  const sections = parseSections(text).filter((s) => s.level >= 2);

  // 섹션별 상태: ok | missing | empty
  const status = {};
  for (const name of REQUIRED) {
    const sec = sections.find((s) => titleMatches(s.title, name));
    status[name] = !sec ? "missing" : sec.body.some((l) => isContentLine(l, tmpl)) ? "ok" : "empty";
  }

  // 가정 로그 — 빈 항목이 없어도 파일은 있어야 한다
  const logText = readText(PATHS.prdCheck);
  const gaps = REQUIRED.filter((n) => status[n] !== "ok");
  r.item(
    `${PATHS.prdCheck} 있음`,
    logText === null
      ? [
          gaps.length
            ? `없음 — 빠진 항목(${gaps.join(" · ")})을 가정 로그에 남기세요`
            : `없음 — 빈 항목이 없어도 "빈 항목 없음" 으로 만드세요 (/prd-check 형식)`,
        ]
      : [],
  );
  const logRows = logText ? tablesWith(logText, "항목", "가정").flatMap((t) => t.rows) : [];
  const covered = (name) =>
    logRows.some(
      (row) =>
        titleMatches(cell(row, "항목").replace(/^\d+\.\s*/, ""), name) &&
        !isBlank(cell(row, "가정")) &&
        !isBlank(cell(row, "근거")),
    );

  for (const name of REQUIRED) {
    const st = status[name];
    if (st === "ok") {
      r.item(`${name}: 채워짐`);
      continue;
    }
    const why = st === "missing" ? "섹션 없음" : "비어 있음";
    r.item(
      `${name}: ${why} → 가정 로그`,
      covered(name)
        ? []
        : [
            logText === null
              ? `${why} · ${PATHS.prdCheck} 없음 — 가정 로그에 "${name}" 행(가정 · 근거)을 남기세요`
              : `${why} · ${PATHS.prdCheck} 가정 로그에 "${name}" 행(가정 · 근거 채움)이 없음`,
          ],
    );
  }
});
