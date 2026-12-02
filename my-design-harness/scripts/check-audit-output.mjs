#!/usr/bin/env node
/**
 * check-audit-output — /audit 가 ux-auditor 를 돌린 뒤, 그 모드의 판정 파일이 있고 이번 실행에서 갱신됐는지.
 * 에이전트가 판정을 보고만 하고 파일을 쓰지 않은 채 끝나는 것을 막는다 (Yielda retro 3번).
 *
 *   node scripts/check-audit-output.mjs --mode precheck|preview|final --since {에이전트 배정 직전 시각 · date -Iseconds}
 *
 * - 판정 파일: precheck → design/02-structure/ux-precheck.md · preview → design/05-review/preview-review.md
 *              final → design/05-review/review.json
 * - 파일이 없으면 FAIL (대기가 아니다 — 에이전트가 방금 끝났으니 없으면 미완료다)
 * - 수정 시각 < --since 면 FAIL (앞 회차 파일이 남아 있을 뿐 이번 실행에서 쓰지 않음)
 * - 판정 줄을 읽을 수 있어야 한다: md 는 `- 판정: PASS …` · `- 판정: FAIL …` 줄, json 은 verdict PASS | FAIL
 * - 이 스크립트의 PASS 는 "판정 파일을 이번에 썼다"는 뜻이다. 검수 판정(PASS · FAIL)은 항목 이름에 따로 적는다.
 * - 결과 파일: design/gate-results/check-audit-output-{mode}.json
 */
import { statSync } from "node:fs";
import { createReport, localIso } from "./lib/report.mjs";
import { abs, exists, readJson, readText } from "./lib/files.mjs";
import { PATHS } from "./lib/project.mjs";

const MODES = {
  precheck: { file: PATHS.precheck, phase: "P2" },
  preview: { file: PATHS.previewReview, phase: "P3" },
  final: { file: PATHS.review, phase: "P5" },
};

function parseArgs(argv) {
  const out = { errors: [] };
  for (let i = 0; i < argv.length; i++) {
    const [k, v] = [argv[i], argv[i + 1]];
    if (!["--mode", "--since"].includes(k)) {
      out.errors.push(`알 수 없는 인자 "${k}"`);
      continue;
    }
    if (v === undefined || v.startsWith("--")) {
      out.errors.push(`${k} 값 없음`);
      continue;
    }
    i++;
    out[k.slice(2)] = v;
  }
  if (!out.mode) out.errors.push("--mode 없음 — precheck · preview · final");
  else if (!MODES[out.mode]) out.errors.push(`--mode "${out.mode}" — precheck · preview · final 중 하나`);
  if (!out.since) out.errors.push("--since 없음 — 에이전트 배정 직전 시각 (date -Iseconds)");
  else if (Number.isNaN(Date.parse(out.since))) out.errors.push(`--since "${out.since}" — ISO 시각이 아님 (예: 2026-09-28T14:05:00+09:00)`);
  return out;
}

/** 판정 파일 → { verdict } | { error } */
function readVerdict(mode, file) {
  if (mode === "final") {
    const j = readJson(file);
    if (j.error) return { error: j.error };
    return ["PASS", "FAIL"].includes(j.data?.verdict) ? { verdict: j.data.verdict } : { error: `verdict "${j.data?.verdict ?? ""}" — PASS · FAIL 이어야 함` };
  }
  const m = /^- 판정:\s*(PASS|FAIL)\b/m.exec(readText(file) ?? "");
  return m ? { verdict: m[1] } : { error: "`- 판정: PASS …` · `- 판정: FAIL …` 줄 없음" };
}

const args = parseArgs(process.argv.slice(2));
const mode = MODES[args.mode] ? args.mode : null;
const r = createReport(mode ? `check-audit-output-${mode}` : "check-audit-output", mode ? `${MODES[mode].phase} audit ${mode}` : "audit");

try {
  if (r.item("인자 (--mode · --since)", args.errors)) {
    const { file } = MODES[mode];
    if (!r.item(`판정 파일 ${file}`, exists(file) ? [] : [`없음 — ux-auditor 가 판정 파일을 쓰지 않고 끝남 (검수 미완료)`])) {
      r.blocked("이번 실행에서 갱신", "판정 파일 없음");
      r.blocked("판정 줄", "판정 파일 없음");
    } else {
      const mtime = statSync(abs(file)).mtimeMs;
      const since = Date.parse(args.since);
      r.item(
        `이번 실행에서 갱신 (수정 ${localIso(new Date(mtime))} ≥ 배정 ${args.since})`,
        mtime >= since ? [] : [`수정 시각이 배정 시각보다 이름 — 앞 회차 파일이 남아 있을 뿐 이번 실행에서 쓰지 않음 (검수 미완료)`],
      );
      const v = readVerdict(mode, file);
      r.item(`판정 줄${v.verdict ? ` (검수 판정 ${v.verdict})` : ""}`, v.error ? [v.error] : []);
    }
  }
} catch (e) {
  r.item("스크립트 실행", `오류: ${e.message}`);
}
r.finish();
