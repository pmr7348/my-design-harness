import { test } from "node:test";
import assert from "node:assert/strict";
import { project } from "./helpers.mjs";

const SCRIPT = "check-phase.mjs";

test("status — G0·G1·G2 스크립트 통과, G2 승인 없음 → 👤 구조 승인 대기", () => {
  const res = project().run(SCRIPT);
  assert.equal(res.code, 2, res.out);
  assert.match(res.out, /✓ G0 P0 PRD 점검/);
  assert.match(res.out, /✓ G1 P1 경쟁사·레퍼런스/);
  assert.match(res.out, /⏳ G2 P2 화면 구조\n\s+✓ check-contract — \d+\/\d+ 통과 — PASS\n\s+⏳ 👤 G2 승인 기록/);
  assert.match(res.out, /· G3 P3 방향·규칙 — 앞 게이트 대기/);
  assert.match(res.out, /현재 위치: P2 화면 구조 — 👤 사용자 승인 대기\n다음: \/approve G2/);
});

test("status — PRD 가 없으면 P0 에서 대기 (⏳ · exit 2)", () => {
  const p = project();
  p.remove("PRD.md");
  const res = p.run(SCRIPT);
  assert.equal(res.code, 2, res.out);
  assert.match(res.out, /⏳ G0 P0 PRD 점검\n\s+⏳ check-prd — 0\/1 통과 · 대기 1 — WAIT\n\s+⏳ PRD\.md 있음 — PRD\.md 없음/);
  assert.match(res.out, /현재 위치: P0 PRD 점검 — G0 대기 \(선행 산출물 없음\)\n다음: \/prd-check/);
});

test("status — PRD 섹션이 비면 P0 에서 실패 (✗ · exit 1)", () => {
  const p = project();
  p.edit("PRD.md", (t) => t.replace(/## 5\. 제외 항목[\s\S]*?(?=## 6)/, ""));
  const res = p.run(SCRIPT);
  assert.equal(res.code, 1, res.out);
  assert.match(res.out, /✗ G0 P0 PRD 점검\n\s+✗ check-prd — .*FAIL\n\s+✗ 제외 항목: 섹션 없음/);
  assert.match(res.out, /현재 위치: P0 PRD 점검 — G0 미통과\n다음: \/prd-check/);
});

test("status — G2 승인 뒤 선택 미정 → P3 에서 check-rules 미통과", () => {
  const p = project();
  p.approve("G2");
  p.edit("design/03-rules/direction.md", (t) => t.replace(/- 선택: .*/, "- 선택: 미정"));
  const res = p.run(SCRIPT);
  assert.match(res.out, /✓ G2 P2 화면 구조/);
  assert.match(res.out, /✗ check-rules — .*FAIL\n\s+✗ direction\.md 선택 · 선택 이유\n\s+- 선택: 비어 있거나 미정/);
  assert.match(res.out, /현재 위치: P3 방향·규칙 — G3 미통과\n다음: \/rules · \/audit preview · \/write-copy/);
});

test("status — G3 스크립트 통과 · 승인 전 → 👤 방향 승인 대기", () => {
  const p = project();
  p.approve("G2");
  const res = p.run(SCRIPT);
  assert.match(res.out, /✓ lint-copy — .*PASS/);
  assert.match(res.out, /현재 위치: P3 방향·규칙 — 👤 사용자 승인 대기\n다음: \/approve G3/);
});

test("status — G3 승인 · draft 그대로면 승인 미충족", () => {
  const p = project();
  p.approve("G2");
  p.approve("G3");
  const res = p.run(SCRIPT);
  assert.match(res.out, /status: draft — \/approve G3 가 confirmed 로 확정/);
  assert.match(res.out, /다음: \/approve G3/);
});

test("status — G3 승인 뒤 P4 (타입 검사 도구 없음 → /build)", () => {
  const p = project();
  p.approveThroughG3();
  const res = p.run(SCRIPT);
  assert.match(res.out, /✓ G3 P3 방향·규칙/);
  assert.match(res.out, /✗ G4 P4 프로토타입\n\s+✗ 타입 검사 \(tsc -b\)\n\s+node_modules\/typescript\/bin\/tsc 없음/);
  assert.match(res.out, /현재 위치: P4 프로토타입 — G4 미통과\n다음: \/build/);
});

test("status — design/ 없으면 /init 안내", () => {
  const p = project();
  p.remove("design");
  const res = p.run(SCRIPT);
  assert.equal(res.code, 1);
  assert.match(res.out, /다음: \/init/);
});
