import { test } from "node:test";
import assert from "node:assert/strict";
import { project, assertPass, assertFail, assertWait } from "./helpers.mjs";

const SCRIPT = "check-prd.mjs";
const EMPTY_SUCCESS = (t) =>
  t.replace("- 사용자 관점: 앱을 연 뒤 3분 안에 예약을 끝낸다", "- 사용자 관점: {이 흐름을 몇 분 안에 끝낸다 등}");

test("G0 PASS — 필수 섹션이 모두 채워진 PRD", () => {
  assertPass(project().run(SCRIPT));
});

test("G0 FAIL — 섹션 없음(제외 항목) · 가정 로그 없음", () => {
  const p = project();
  p.edit("PRD.md", (t) => t.replace(/## 5\. 제외 항목[\s\S]*?(?=## 6)/, ""));
  assertFail(p.run(SCRIPT), /✗ 제외 항목: 섹션 없음/);
});

test("G0 FAIL — 템플릿 그대로인 빈 섹션(성공 기준) · 가정 로그 없음", () => {
  const p = project();
  p.edit("PRD.md", EMPTY_SUCCESS);
  assertFail(p.run(SCRIPT), /✗ 성공 기준: 비어 있음/);
});

test("G0 FAIL — 가정 로그 행의 근거 칸이 비어 있음", () => {
  const p = project();
  p.edit("PRD.md", EMPTY_SUCCESS);
  p.edit("design/00-prd/prd-check.md", (t) => t + "| 성공 기준 | 5분 안에 예약 |  | 2026-09-27 |\n");
  assertFail(p.run(SCRIPT), /✗ 성공 기준: 비어 있음/);
});

test("G0 PASS — 빈 섹션이 가정 로그로 덮임", () => {
  const p = project();
  p.edit("PRD.md", EMPTY_SUCCESS);
  p.edit("design/00-prd/prd-check.md", (t) => t + "| 성공 기준 | 5분 안에 예약 | llm-inferred | 2026-09-27 |\n");
  assertPass(p.run(SCRIPT));
});

test("G0 FAIL — PRD.md 없음", () => {
  const p = project();
  p.remove("PRD.md");
  assertWait(p.run(SCRIPT), /PRD\.md 없음/);
});

test("G0 PASS — 빈 항목 없음 · prd-check.md 가 \"빈 항목 없음\" 으로 있음", () => {
  const p = project();
  assert.match(p.read("design/00-prd/prd-check.md"), /빈 항목 없음/);
  assertPass(p.run(SCRIPT));
});

test("G0 FAIL — 빈 항목이 없어도 prd-check.md 가 없으면 만들라고 짚음", () => {
  const p = project();
  p.remove("design/00-prd/prd-check.md");
  assertFail(p.run(SCRIPT), /✗ design\/00-prd\/prd-check\.md 있음\n\s+- 없음 — 빈 항목이 없어도 "빈 항목 없음" 으로 만드세요/);
});

test("G0 FAIL — 빈 섹션이 있고 prd-check.md 가 없으면 빠진 항목을 짚음", () => {
  const p = project();
  p.edit("PRD.md", EMPTY_SUCCESS);
  p.remove("design/00-prd/prd-check.md");
  assertFail(p.run(SCRIPT), /없음 — 빠진 항목\(성공 기준\)을 가정 로그에 남기세요/);
});
