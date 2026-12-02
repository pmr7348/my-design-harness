#!/usr/bin/env node
/**
 * check-phase (/status) — 게이트를 G0 부터 순서대로 돌려 지금 어느 단계에 있는지 보여 준다.
 * 산출물은 쓰지 않는다. 쓰는 것은 결과 파일뿐 (design/gate-results/ — 돌린 게이트 스크립트마다 + check-phase.json).
 *
 *   node scripts/check-phase.mjs
 *
 * 게이트마다 (앞 게이트가 통과해야 다음을 돌린다 — 처음 막힌 곳이 현재 위치):
 *   G0 check-prd
 *   G1 check-research
 *   G2 check-contract → 👤 G2 승인 기록 (artifactsHash = 현재)
 *   G3 check-rules → lint-copy → 👤 G3 승인 기록 (artifactsHash = 현재) · design-rules.md status: confirmed
 *   G4 타입 검사(프로젝트 tsc -b) → lint-tokens → lint-code-copy → check-coverage → 캡처 최신 (index.json 코드 해시 = 현재)
 *   G5 check-review → 👤 G5 승인 기록 (artifactsHash = 현재)
 * 빌드(vite build)는 dist/ 를 쓰므로 여기서 돌리지 않는다 — prototype-builder 가 G4 에서 돌린다.
 * 게이트 스크립트의 판정은 출력이 아니라 그 스크립트가 남긴 결과 파일(design/gate-results/{이름}.json)로 읽는다.
 * 표시: ✓ 통과 · ✗ 실패(내용 오류) · ⏳ 대기(선행 산출물 · 사람 승인이 아직 없음)
 * exit: 모든 게이트 통과(완료) 0 · 멈춘 곳이 실패 1 · 멈춘 곳이 대기 2
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abs, exists, isDir, readJson } from "./lib/files.mjs";
import { PATHS, rulesStatus } from "./lib/project.mjs";
import { describeChanges, gateHash, latestApproval } from "./lib/approvals.mjs";
import { computeCodeHash, shortHash } from "./lib/code-hash.mjs";
import { EXIT, localIso, resultFile, writeResult } from "./lib/report.mjs";

const SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const TSC = "node_modules/typescript/bin/tsc";
const STATE_BY_EXIT = { [EXIT.PASS]: "pass", [EXIT.WAIT]: "wait" };

/** 게이트 스크립트 실행 → { state: pass|fail|wait, label, details } — 판정은 스크립트가 남긴 결과 파일로 */
function script(name) {
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, `${name}.mjs`)], { cwd: process.cwd(), encoding: "utf-8" });
  const { data: res } = readJson(resultFile(name));
  if (!res || res.script !== name) {
    const first = (r.stderr || r.stdout || "").trim().split("\n")[0] || "출력 없음";
    return { state: "fail", label: `${name} — 결과 파일 없음 (exit ${r.status})`, details: [first] };
  }
  const extra = `${res.waiting.length ? ` · 대기 ${res.waiting.length}` : ""}${res.unverified ? ` · 확인 불가 ${res.unverified}건` : ""}`;
  const details = [
    ...res.failed.flatMap((f) => [`✗ ${f.label}`, ...f.errors.map((e) => `  - ${e}`)]),
    ...res.waiting.map((w) => `⏳ ${w.label} — ${w.reason}`),
  ];
  return {
    state: STATE_BY_EXIT[res.exitCode] ?? "fail",
    label: `${name} — ${res.passed}/${res.total} 통과${extra} — ${res.verdict}`,
    details,
  };
}

/** 사람 승인 기록 확인 — 아직 승인 전이면 대기 · 승인 뒤 산출물이 바뀌었으면 실패 */
function approval(gate, extra) {
  const { record, error, wait } = latestApproval(gate);
  const label = `👤 ${gate} 승인 기록`;
  if (error) return { state: wait ? "wait" : "fail", label, details: [error], human: true };
  const cur = gateHash(gate);
  if (cur.missing) return { state: "fail", label, details: [`${gate} 산출물 없음: ${cur.missing.join(", ")}`], human: true };
  if (record.artifactsHash !== cur.hash)
    return { state: "fail", label, details: [`승인 뒤 ${gate} 산출물이 바뀜 — 다시 /approve ${gate}`, ...describeChanges(gate, record)], human: true };
  const more = extra ? extra() : [];
  return { state: more.length ? "wait" : "pass", label: `${label} (${record.approvedAt ?? "시각 없음"})`, details: more, human: true };
}

function typecheck() {
  const label = "타입 검사 (tsc -b)";
  if (!exists(TSC)) return { state: "fail", label, details: [`${TSC} 없음 — /init 먼저`] };
  const r = spawnSync(process.execPath, [abs(TSC), "-b"], { cwd: process.cwd(), encoding: "utf-8" });
  const out = `${r.stdout || ""}${r.stderr || ""}`.trim().split("\n").filter(Boolean);
  return {
    state: r.status === 0 ? "pass" : "fail",
    label,
    details: r.status === 0 ? [] : out.slice(0, 8).concat(out.length > 8 ? [`… 외 ${out.length - 8}줄`] : []),
  };
}

function captureFresh() {
  const label = "캡처 최신 (captures/index.json 코드 해시 = 현재)";
  const { data, error } = readJson(PATHS.capturesIndex);
  if (error) return { state: exists(PATHS.capturesIndex) ? "fail" : "wait", label, details: [`${error} — capture 를 돌린다`] };
  const cur = computeCodeHash().hash;
  return data.codeHash === cur
    ? { state: "pass", label: `${label} ${shortHash(cur)}`, details: [] }
    : { state: "fail", label, details: [`캡처 ${shortHash(data.codeHash)} ≠ 현재 ${shortHash(cur)} — 코드를 고친 뒤 다시 캡처`] };
}

const GATES = [
  { gate: "G0", phase: "P0 PRD 점검", steps: [() => script("check-prd")], next: "/prd-check" },
  { gate: "G1", phase: "P1 경쟁사·레퍼런스", steps: [() => script("check-research")], next: "/collect · /analyze" },
  {
    gate: "G2",
    phase: "P2 화면 구조",
    steps: [() => script("check-contract"), () => approval("G2")],
    next: "/structure · /audit",
    human: "/approve G2 — 👤 구조 승인",
  },
  {
    gate: "G3",
    phase: "P3 방향·규칙",
    steps: [
      () => script("check-rules"),
      () => script("lint-copy"),
      () =>
        approval("G3", () =>
          rulesStatus() === "confirmed" ? [] : [`${PATHS.designRules} status: ${rulesStatus() ?? "없음"} — /approve G3 가 confirmed 로 확정`],
        ),
    ],
    next: "/rules · /audit preview · /write-copy",
    human: "/approve G3 — 👤 방향 승인 (2안 선택 · 규칙 확정)",
  },
  {
    gate: "G4",
    phase: "P4 프로토타입",
    steps: [typecheck, () => script("lint-tokens"), () => script("lint-code-copy"), () => script("check-coverage"), captureFresh],
    next: "/build",
  },
  {
    gate: "G5",
    phase: "P5 UX 검수",
    steps: [() => script("check-review"), () => approval("G5")],
    next: "/audit",
    human: "/approve G5 — 👤 최종 승인",
  },
];

if (!isDir("design")) {
  console.log("check-phase (/status)\n  design/ 없음 — /init 먼저\n현재 위치: 초기화 전\n다음: /init");
  process.exit(1);
}

const MARK = { pass: "✓", fail: "✗", wait: "⏳" };
const lines = ["check-phase (/status)"];
let stop = null;
let passedGates = 0;
for (const g of GATES) {
  if (stop) {
    lines.push(`  · ${g.gate} ${g.phase} — 앞 게이트 대기`);
    continue;
  }
  const results = [];
  for (const step of g.steps) {
    const res = step();
    results.push(res);
    if (res.state !== "pass") break;
  }
  const stopped = results.find((x) => x.state !== "pass");
  if (!stopped) {
    passedGates++;
    lines.push(`  ✓ ${g.gate} ${g.phase}`);
    for (const x of results) lines.push(`      ✓ ${x.label}`);
    continue;
  }
  lines.push(`  ${MARK[stopped.state]} ${g.gate} ${g.phase}`);
  for (const x of results) {
    lines.push(`      ${MARK[x.state]} ${x.label}`);
    if (x.state !== "pass") for (const d of x.details) lines.push(`          ${d}`);
  }
  stop = { g, step: stopped, human: stopped.human && results.slice(0, -1).every((x) => x.state === "pass") };
}

const verdict = !stop ? "PASS" : stop.step.state === "wait" ? "WAIT" : "FAIL";
if (!stop) {
  lines.push("현재 위치: 완료 — 모든 게이트 통과 · 최종 승인 기록됨");
  lines.push("다음: design/05-review/retro.md 회고");
} else {
  const { g, human, step } = stop;
  const where = human ? "👤 사용자 승인 대기" : step.state === "wait" ? `${g.gate} 대기 (선행 산출물 없음)` : `${g.gate} 미통과`;
  lines.push(`현재 위치: ${g.phase} — ${where}`);
  lines.push(`다음: ${human ? g.human : g.next}`);
}
const stopLabel = stop && `${stop.g.gate} ${stop.step.label}`;
const rel = writeResult({
  script: "check-phase",
  gate: "status",
  verdict,
  exitCode: EXIT[verdict],
  passed: passedGates,
  total: GATES.length,
  failed: verdict === "FAIL" ? [{ label: stopLabel, errors: stop.step.details }] : [],
  waiting: verdict === "WAIT" ? [{ label: stopLabel, reason: stop.step.details.join(" · ") }] : [],
  held: [],
  unverified: 0,
  at: localIso(),
});
if (rel) lines.push(`결과 파일: ${rel}`);
console.log(lines.join("\n"));
process.exit(EXIT[verdict]);
