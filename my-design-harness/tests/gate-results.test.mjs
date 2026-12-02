/**
 * 게이트 판정 3가지 (PASS 0 · FAIL 1 · WAIT 2) 와 결과 파일 (design/gate-results/).
 * WAIT = 선행 산출물이 아직 없음 (만들 차례가 아님) · FAIL = 있는데 내용이 틀림 — 둘이 섞이면 FAIL.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { project, assertPass, assertFail, assertWait } from "./helpers.mjs";

const RESULTS = "design/gate-results";
const result = (p, name) => JSON.parse(p.read(`${RESULTS}/${name}.json`));
const log = (p) =>
  p
    .read(`${RESULTS}/log.jsonl`)
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));

// ── 선행 산출물 없음 → WAIT ──

test("WAIT — lint-copy: content.json 을 만들기 전 (retro 6: P3 에서 ux-writer 전에 돈 경우)", () => {
  const p = project();
  p.approve("G2");
  p.remove("design/03-rules/content.json");
  const res = p.run("lint-copy.mjs");
  assertWait(res, /content\.json 없음 — ux-writer\(\/write-copy\) 전/);
  const r = result(p, "lint-copy");
  assert.equal(r.verdict, "WAIT");
  assert.equal(r.exitCode, 2);
  assert.deepEqual(r.failed, []);
  assert.equal(r.waiting.length, 4);
  assert.equal(r.passed + r.waiting.length, r.total);
});

test("WAIT — check-contract: ux-precheck.md 를 만들기 전 (retro 6: P2 에서 ux-auditor 전에 돈 경우)", () => {
  const p = project();
  p.remove("design/02-structure/ux-precheck.md");
  assertWait(p.run("check-contract.mjs"), /ux-precheck\.md 없음/);
  assert.deepEqual(
    result(p, "check-contract").waiting.map((w) => w.label),
    ["ux-precheck.md 지적 근거 태그 누락 0", "ux-precheck.md 미해결 Critical 0"],
  );
});

test("WAIT — check-research: analysis.md 를 만들기 전 (/collect 뒤 /analyze 전)", () => {
  const p = project();
  p.remove("design/01-research/analysis.md");
  p.remove("design/01-research/competitors.md");
  assertWait(p.run("check-research.mjs"), /analysis\.md 없음 — \/analyze 전/);
});

test("WAIT — lint-tokens · lint-code-copy: src/ 를 만들기 전", () => {
  const p = project();
  p.remove("src");
  assertWait(p.run("lint-tokens.mjs"), /src\/ 없음/);
  assertWait(p.run("lint-code-copy.mjs"), /src\/ 없음/);
});

// ── 내용 오류 → FAIL ──

test("FAIL — 파일은 있는데 내용이 틀림 (content.json 필수 상태 문구 누락)", () => {
  const p = project();
  p.approve("G2");
  p.editJson("design/03-rules/content.json", (d) => {
    delete d.screens["gym-detail"].loading;
  });
  assertFail(p.run("lint-copy.mjs"), /gym-detail\.loading: 문구 없음/);
  const r = result(p, "lint-copy");
  assert.equal(r.verdict, "FAIL");
  assert.equal(r.exitCode, 1);
  assert.deepEqual(r.waiting, []);
});

test("FAIL — 파일은 있는데 JSON 이 깨짐 (없음이 아니므로 WAIT 아님)", () => {
  const p = project();
  p.approve("G2");
  p.write("design/03-rules/content.json", "{ 깨진 json");
  assertFail(p.run("lint-copy.mjs"), /content\.json JSON 형식 오류/);
});

test("FAIL — 대기와 내용 오류가 섞이면 FAIL 이 먼저 (G2 승인 전 + 문구 누락)", () => {
  const p = project();
  p.editJson("design/03-rules/content.json", (d) => {
    delete d.screens["gym-detail"].loading;
  });
  const res = p.run("lint-copy.mjs");
  assertFail(res, /gym-detail\.loading: 문구 없음/);
  assert.match(res.out, /⏳ G2 승인 기록 .* — 대기: G2 승인 기록 없음/);
  assert.match(res.out, /통과 · 대기 2 — FAIL/);
  const r = result(p, "lint-copy");
  assert.equal(r.verdict, "FAIL");
  assert.equal(r.waiting.length, 2);
  assert.equal(r.failed[0].errors[0], "gym-detail.loading: 문구 없음");
});

test("FAIL — 승인 뒤 산출물이 바뀜은 대기가 아니라 실패", () => {
  const p = project();
  p.approve("G2");
  p.edit("design/02-structure/flows.md", (t) => t.replace("체육관 카드를 누른다", "카드를 누른다"));
  assertFail(p.run("lint-copy.mjs"), /승인 뒤 G2 산출물이 바뀜/);
});

// ── 결과 파일 ──

test("결과 파일 — 실행마다 {스크립트}.json (마지막 결과) + log.jsonl (쌓임)", () => {
  const p = project();
  const res = p.run("check-prd.mjs");
  assertPass(res);
  assert.match(res.out, /결과 파일: design\/gate-results\/check-prd\.json/);
  const r = result(p, "check-prd");
  assert.equal(r.script, "check-prd");
  assert.equal(r.gate, "G0");
  assert.equal(r.verdict, "PASS");
  assert.equal(r.exitCode, 0);
  assert.equal(r.passed, r.total);
  assert.deepEqual(r.failed, []);
  assert.deepEqual(r.waiting, []);
  assert.match(r.at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);

  p.remove("PRD.md");
  assertWait(p.run("check-prd.mjs"), /PRD\.md 없음/);
  assert.equal(result(p, "check-prd").verdict, "WAIT");
  assert.deepEqual(
    log(p).map((l) => `${l.script} ${l.verdict}`),
    ["check-prd PASS", "check-prd WAIT"],
  );
});

test("결과 파일 — exit code 와 verdict 가 항상 같음 (파이프로 exit code 가 가려져도 파일로 판정)", () => {
  const p = project();
  p.approve("G2");
  for (const [script, name] of [
    ["check-contract.mjs", "check-contract"],
    ["check-rules.mjs", "check-rules"],
    ["lint-copy.mjs", "lint-copy"],
    ["check-coverage.mjs", "check-coverage"],
  ]) {
    const res = p.run(script);
    assert.equal(result(p, name).exitCode, res.code, `${name}:\n${res.out}`);
  }
});

test("결과 파일 — --draft 는 따로 (check-rules--draft.json) · 보류 항목은 held", () => {
  const p = project();
  p.approve("G2");
  p.run("check-rules.mjs", ["--draft"]);
  const r = result(p, "check-rules--draft");
  assert.equal(r.script, "check-rules --draft");
  assert.equal(r.verdict, "PASS");
  assert.equal(r.held.length, 3);
  assert.ok(!p.exists(`${RESULTS}/check-rules.json`));
});

test("check-phase — 게이트 판정을 결과 파일에서 읽고 자기 결과도 남김 (대기 ⏳ · exit 2)", () => {
  const p = project();
  p.approve("G2");
  p.remove("design/03-rules/content.json");
  const res = p.run("check-phase.mjs");
  assert.equal(res.code, 2, res.out);
  assert.match(res.out, /⏳ G3 P3 방향·규칙\n\s+✓ check-rules — .*PASS\n\s+⏳ lint-copy — \d+\/\d+ 통과 · 대기 4 — WAIT\n\s+⏳ content\.json/);
  assert.match(res.out, /현재 위치: P3 방향·규칙 — G3 대기 \(선행 산출물 없음\)/);
  for (const name of ["check-prd", "check-research", "check-contract", "check-rules", "lint-copy", "check-phase"])
    assert.ok(p.exists(`${RESULTS}/${name}.json`), name);
  const r = result(p, "check-phase");
  assert.equal(r.verdict, "WAIT");
  assert.equal(r.passed, 3);
  assert.equal(r.total, 6);
});

// ── check-rules props 대조: 메모용 키 제외 ──

test("check-rules — props 의 메모용 키(note · _로 시작)는 대조하지 않음", () => {
  const p = project();
  p.approve("G2");
  p.editJson("design/03-rules/seed-map.json", (d) => {
    d.screens["gym-detail"].default[1].props = { variant: "brandSolid", note: "주 행동 — 화면 하단 고정", _why: "PRD 3.2" };
    d.screens["gym-list"].default[1].props = { note: "Custom 카드 — 설명만" };
  });
  const res = p.run("check-rules.mjs");
  assertPass(res);
  assert.doesNotMatch(res.out, /확인 불가/);
  assert.doesNotMatch(res.out, /note|_why/);
});

test("check-rules — 메모용 키 말고 다른 prop 이 있으면 그대로 대조", () => {
  const p = project();
  p.approve("G2");
  p.editJson("design/03-rules/seed-map.json", (d) => {
    d.screens["gym-detail"].default[1].props = { variant: "brandSolid", note: "설명", textStyle: "t3Medium" };
  });
  assertFail(p.run("check-rules.mjs"), /ActionButton 는 SEED 스타일 prop "textStyle" 를 받지 않음/);
});
