/**
 * scripts/lib/files.mjs — 파일 읽기 · 마크다운 표/섹션 파싱.
 *
 * 경로는 모두 프로젝트 루트(= 실행 위치, process.cwd()) 기준 `/` 구분 상대 경로로 받는다.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** 플러그인 루트 (scripts/lib/ 의 두 단계 위) — guides · template 을 읽을 때 */
export const PLUGIN_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

export const abs = (rel) => path.resolve(process.cwd(), rel);
export const exists = (rel) => existsSync(abs(rel));
export const isDir = (rel) => exists(rel) && statSync(abs(rel)).isDirectory();

/** 텍스트 (BOM 제거 · 줄바꿈 \n 통일). 없으면 null */
export function readText(rel) {
  if (!exists(rel)) return null;
  return readFileSync(abs(rel), "utf-8").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

/** JSON → { data } | { error }. 없으면 { error: "파일 없음" } */
export function readJson(rel) {
  const text = readText(rel);
  if (text === null) return { error: `${rel} 없음` };
  try {
    return { data: JSON.parse(text) };
  } catch (e) {
    return { error: `${rel} JSON 형식 오류: ${e.message}` };
  }
}

export function listFiles(relDir) {
  if (!isDir(relDir)) return [];
  return readdirSync(abs(relDir)).filter((f) => statSync(path.join(abs(relDir), f)).isFile());
}

/**
 * 폴더 아래 모든 파일 → 프로젝트 루트 기준 `/` 구분 경로 (정렬). skip(rel) 이 true 인 폴더·파일은 뺀다.
 */
export function walkFiles(relDir, skip = () => false) {
  const out = [];
  const walk = (rel) => {
    for (const e of readdirSync(abs(rel), { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (skip(r)) continue;
      if (e.isDirectory()) walk(r);
      else if (e.isFile()) out.push(r);
    }
  };
  if (isDir(relDir)) walk(relDir.replace(/\/+$/, ""));
  return out.sort();
}

// ── 폴더 복사 ───────────────────────────────────────────────
// fs.cpSync(recursive) 는 Windows 의 한글 경로에서 Node 가 크래시해 직접 복사한다. 경로는 절대 경로.

/** 폴더 재귀 복사 (덮어씀) */
export function copyDir(from, to) {
  mkdirSync(to, { recursive: true });
  for (const e of readdirSync(from, { withFileTypes: true })) {
    const s = path.join(from, e.name);
    const d = path.join(to, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else copyFileSync(s, d);
  }
}

/**
 * 폴더 재귀 복사 — 대상에 이미 있는 파일은 덮지 않고 건너뛴다.
 * → { copied: [상대 경로], skipped: [상대 경로] }  (상대 경로는 to 기준 · `/` 구분 · prefix 를 앞에 붙임)
 */
export function copyMissing(from, to, prefix = "") {
  const res = { copied: [], skipped: [] };
  const walk = (s, d, rel) => {
    mkdirSync(d, { recursive: true });
    for (const e of readdirSync(s, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(s, e.name), path.join(d, e.name), r);
      else if (existsSync(path.join(d, e.name))) res.skipped.push(r);
      else {
        copyFileSync(path.join(s, e.name), path.join(d, e.name));
        res.copied.push(r);
      }
    }
  };
  walk(from, to, prefix);
  return res;
}

// ── 마크다운 ────────────────────────────────────────────────

const isTableLine = (l) => /^\s*\|.*\|\s*$/.test(l);
const isSeparator = (l) => /^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/.test(l);

export function splitRow(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

/**
 * 문서 안의 모든 표 → [{ header: [..], rows: [{ 머리: 값 }], line }]
 * 머리줄 바로 다음이 구분줄(|---|)인 것만 표로 본다.
 */
export function parseTables(text) {
  const lines = text.split("\n");
  const tables = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (!isTableLine(lines[i]) || !isSeparator(lines[i + 1])) continue;
    const header = splitRow(lines[i]);
    const rows = [];
    let j = i + 2;
    for (; j < lines.length && isTableLine(lines[j]); j++) {
      const cells = splitRow(lines[j]);
      const row = {};
      header.forEach((h, k) => (row[h] = cells[k] ?? ""));
      rows.push(row);
    }
    tables.push({ header, rows, line: i + 1 });
    i = j - 1;
  }
  return tables;
}

/** 머리에 names 가 모두 들어 있는 표들 (머리 비교는 공백·대소문자 무시) */
export function tablesWith(text, ...names) {
  const norm = (s) => s.replace(/\s+/g, "").toLowerCase();
  return parseTables(text).filter((t) =>
    names.every((n) => t.header.some((h) => norm(h) === norm(n))),
  );
}

/** 표 행에서 머리 이름으로 값 꺼내기 (공백·대소문자 무시) */
export function cell(row, name) {
  const norm = (s) => s.replace(/\s+/g, "").toLowerCase();
  const key = Object.keys(row).find((k) => norm(k) === norm(name));
  return key === undefined ? "" : row[key];
}

/** 빈칸으로 볼 값: 공백 · `{…}` 자리표시 · `-` */
export function isBlank(v) {
  const s = String(v ?? "").replace(/\{[^}]*\}/g, "").replace(/`/g, "").trim();
  return s === "" || s === "-" || s === "—";
}

/**
 * ## / ### 제목 기준 섹션 → [{ title, level, body(줄 배열) }]
 * 제목 앞 번호("1. ")는 뺀다.
 */
export function parseSections(text) {
  const sections = [];
  let cur = null;
  for (const line of text.split("\n")) {
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (m) {
      cur = { level: m[1].length, title: m[2].replace(/^\d+\.\s*/, "").trim(), body: [] };
      sections.push(cur);
    } else if (cur) {
      cur.body.push(line);
    }
  }
  return sections;
}
