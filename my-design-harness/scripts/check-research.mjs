#!/usr/bin/env node
/**
 * check-research (G1) — 레퍼런스 수집 · 경쟁 비교 · 패턴 근거.
 *
 *   node scripts/check-research.mjs
 *
 * - raw 이미지 3장 이상 · 모든 파일명이 `{번호 3자리}-{앱}-{화면}.{png|jpg|jpeg|webp}` · 번호 중복 없음
 * - raw/README.md 수집 기록 표(| 파일 | 앱 | 화면 | …) ↔ 실제 파일: 이미지마다 한 행 · 행의 파일이 raw/ 에 있음 · 앱 · 화면 칸 = 파일명 토큰
 * - competitors.md 비교표(| 앱 | …)에 경쟁 앱 3개 이상
 * - analysis.md 패턴 표: 패턴 1개 이상 · 패턴마다 근거 앱 칸 채움 · 그 앱이 raw 파일명에 실제로 있음
 * raw/ · competitors.md · analysis.md 가 아직 없으면 그 항목은 대기(WAIT) — 있는데 틀리면 FAIL
 * (이미지마다 관찰 기록이 있는지는 에이전트 판정 — 여기서 보지 않는다)
 */
import { runGate } from "./lib/report.mjs";
import { exists, isDir, readText, tablesWith, cell, isBlank } from "./lib/files.mjs";
import { PATHS, rawImages, patternRows } from "./lib/project.mjs";

const README = `${PATHS.raw}/README.md`;
const token = (v) => String(v ?? "").replace(/`/g, "").trim().toLowerCase();

/** README 표의 행마다 파일이 실제로 있고 앱 · 화면 칸이 파일명과 같은지, raw 이미지가 모두 표에 있는지 */
function readmeErrors(images, bad) {
  const text = readText(README);
  if (text === null) return [`${README} 없음 — reference-collector 수집 기록 (파일 | 앱 | 화면 | … 표)`];
  const rows = tablesWith(text, "파일", "앱", "화면").flatMap((t) => t.rows);
  if (!rows.length) return [`${README}: | 파일 | 앱 | 화면 | … | 표 없음`];
  const onDisk = new Map([...images.map((i) => [i.file, i]), ...bad.map((f) => [f, null])]);
  const listed = new Set();
  const errors = [];
  for (const row of rows) {
    const raw = cell(row, "파일");
    if (isBlank(raw)) {
      errors.push("파일 칸이 빈 행");
      continue;
    }
    const file = raw.replace(/`/g, "").trim().split("/").pop();
    if (listed.has(file)) errors.push(`${file}: README 표에 두 번 있음`);
    listed.add(file);
    if (!onDisk.has(file)) {
      errors.push(`${file}: README 표에 있는데 raw/ 에 파일 없음`);
      continue;
    }
    const img = onDisk.get(file);
    if (!img) continue; // 파일명 규칙 위반은 앞 항목에서 짚는다
    if (token(cell(row, "앱")) !== img.app) errors.push(`${file}: 앱 칸 "${cell(row, "앱")}" ≠ 파일명 앱 "${img.app}"`);
    if (token(cell(row, "화면")) !== img.screen)
      errors.push(`${file}: 화면 칸 "${cell(row, "화면")}" ≠ 파일명 화면 "${img.screen}"`);
  }
  for (const f of onDisk.keys()) if (!listed.has(f)) errors.push(`${f}: raw/ 에 있는데 README 표에 없음`);
  return errors;
}

runGate("check-research", "G1", (r) => {
  // ── raw ──
  const { images, bad } = isDir(PATHS.raw) ? rawImages() : { images: [], bad: [] };
  if (!isDir(PATHS.raw)) {
    r.wait("raw 이미지 3장 이상", `${PATHS.raw}/ 없음 — /collect 전`);
    r.wait("파일명 규칙 (번호-앱-화면)", `${PATHS.raw}/ 없음`);
  } else
    r.item(
      `raw 이미지 3장 이상 (${images.length + bad.length}장)`,
      images.length + bad.length < 3 ? [`${images.length + bad.length}장 — 최소 3장`] : [],
    );

  const nameErrors = bad.map((f) => `${f} — 규칙 {번호 3자리}-{앱}-{화면}.{png|jpg|jpeg|webp} (소문자 영문·숫자, 앱은 한 토큰)`);
  const byNum = new Map();
  for (const i of images) byNum.set(i.num, [...(byNum.get(i.num) || []), i.file]);
  for (const [num, files] of byNum) if (files.length > 1) nameErrors.push(`번호 ${num} 중복: ${files.join(", ")}`);
  if (isDir(PATHS.raw)) r.item("파일명 규칙 (번호-앱-화면)", nameErrors);

  // ── raw/README.md 설명 ↔ 실제 캡처 파일 ──
  if (isDir(PATHS.raw)) r.item("raw/README.md 표 ↔ 실제 파일", readmeErrors(images, bad));

  const apps = new Set(images.map((i) => i.app));

  // ── competitors.md ──
  const comp = readText(PATHS.competitors);
  if (comp === null) r.wait("competitors.md 경쟁 앱 3개 이상", `${PATHS.competitors} 없음 — /analyze 전`);
  else {
    const tables = tablesWith(comp, "앱");
    const compApps = new Set(
      tables.flatMap((t) => t.rows).map((row) => cell(row, "앱").replace(/`/g, "").trim()).filter((a) => !isBlank(a)),
    );
    r.item(
      `competitors.md 경쟁 앱 3개 이상 (${compApps.size}개)`,
      !tables.length ? ["| 앱 | … | 비교표 없음"] : compApps.size < 3 ? [`${compApps.size}개 — 최소 3개`] : [],
    );
  }

  // ── analysis.md ──
  const { rows, error } = patternRows();
  if (error && !exists(PATHS.analysis)) {
    r.wait("analysis.md 패턴 표", `${error} — /analyze 전`);
    r.wait("패턴 근거 앱이 raw 파일명에 있음", `${PATHS.analysis} 없음`);
    return;
  }
  if (error) {
    r.item("analysis.md 패턴 표", error);
    r.blocked("패턴 근거 앱이 raw 파일명에 있음", "패턴 표 없음");
    return;
  }
  r.item(`analysis.md 패턴 1개 이상 (${rows.length}개)`, rows.length ? [] : ["패턴 행 없음"]);

  const evErrors = [];
  for (const p of rows) {
    if (!p.apps.length) evErrors.push(`${p.id}: 근거 앱 칸 비어 있음`);
    for (const a of p.apps)
      if (!apps.has(a)) evErrors.push(`${p.id}: 근거 앱 "${a}" 가 raw 파일명에 없음 (있는 앱: ${[...apps].join(", ") || "없음"})`);
  }
  r.item("패턴 근거 앱이 raw 파일명에 있음", evErrors);
});
