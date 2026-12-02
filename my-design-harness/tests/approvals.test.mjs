import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { project, assertFail } from "./helpers.mjs";

const G2 = ["design/02-structure/screens.json", "design/02-structure/flows.md", "design/02-structure/ux-precheck.md"];

test("artifactsHash — 경로 + \\n + 내용 + \\n 을 순서대로 이은 SHA-256", () => {
  const p = project();
  const h = createHash("sha256");
  for (const f of G2) {
    h.update(f + "\n");
    h.update(readFileSync(path.join(p.dir, f)));
    h.update("\n");
  }
  const res = p.run("lib/approvals.mjs", ["hash", "G2"]);
  assert.equal(res.code, 0, res.out);
  assert.equal(res.out.trim(), "sha256:" + h.digest("hex"));
});

test("artifactsHash — 산출물이 바뀌면 해시가 바뀐다", () => {
  const p = project();
  const before = p.run("lib/approvals.mjs", ["hash", "G2"]).out.trim();
  p.edit("design/02-structure/ux-precheck.md", (t) => t + " ");
  assert.notEqual(p.run("lib/approvals.mjs", ["hash", "G2"]).out.trim(), before);
});

test("artifactsHash — 산출물이 없으면 exit 1 · 빠진 파일 안내", () => {
  const p = project();
  p.remove("design/03-rules/content.json");
  const res = p.run("lib/approvals.mjs", ["hash", "g3"]);
  assert.equal(res.code, 1);
  assert.match(res.out, /design\/03-rules\/content\.json/);
});

test("artifactsHash — 알 수 없는 게이트는 exit 1", () => {
  assert.equal(project().run("lib/approvals.mjs", ["hash", "G4"]).code, 1);
});

/** G3 승인까지 마친 프로젝트 — check-coverage 가 G3 승인 뒤 변경을 판정한다 */
function approvedG3() {
  const p = project();
  p.approveThroughG3();
  return p;
}
const COVERAGE = "check-coverage.mjs";

test("record — approvals.json 에 artifactsHash · 파일별 해시 · content.json 키별 해시를 더한다", () => {
  const p = project();
  p.approveThroughG3();
  const g3 = JSON.parse(p.read("design/approvals.json")).approvals.find((a) => a.gate === "G3");
  assert.equal(g3.artifactsHash, p.run("lib/approvals.mjs", ["hash", "G3"]).out.trim());
  assert.deepEqual(Object.keys(g3.files), [
    "design/03-rules/direction.md",
    "design/03-rules/design-rules.md",
    "design/03-rules/seed-map.json",
    "design/03-rules/custom-registry.json",
    "design/03-rules/visual-spec.json",
    "design/03-rules/content.json",
  ]);
  assert.match(g3.contentKeys["screens/gym-detail/default/book"], /^[0-9a-f]{16}$/);
  assert.match(g3.approvedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  assert.equal(g3.note, "test");
});

test("record — approvals.json 이 깨져 있으면 쓰지 않고 exit 1", () => {
  const p = project();
  p.write("design/approvals.json", "{ broken");
  const res = p.run("lib/approvals.mjs", ["record", "G2"]);
  assert.equal(res.code, 1, res.out);
  assert.equal(p.read("design/approvals.json"), "{ broken");
});

test("재승인 FAIL — content.json 키 추가만 · 바뀐 파일은 content.json 하나", () => {
  const p = approvedG3();
  p.editJson("design/03-rules/content.json", (d) => {
    d.common["toast.cancelled"] = "예약을 취소했어요";
  });
  const res = p.run(COVERAGE);
  assertFail(res, /바뀐 파일: design\/03-rules\/content\.json — 키 추가만 1개 \(common\/toast\.cancelled\)/);
  assert.equal((res.out.match(/바뀐 파일:/g) || []).length, 1, res.out);
});

test("재승인 FAIL — content.json 기존 값 변경 · seed-map.json 내용 변경을 함께 보여 준다", () => {
  const p = approvedG3();
  p.editJson("design/03-rules/content.json", (d) => {
    d.screens["gym-detail"].default.book = "바로 예약하기";
    d.common["toast.cancelled"] = "예약을 취소했어요";
  });
  p.edit("design/03-rules/seed-map.json", (t) => t + "\n");
  const res = p.run(COVERAGE);
  assertFail(res, /바뀐 파일: design\/03-rules\/content\.json — 기존 값 변경 1개 \(screens\/gym-detail\/default\/book\) · 키 추가 1개 \(common\/toast\.cancelled\)/);
  assertFail(res, /바뀐 파일: design\/03-rules\/seed-map\.json — 내용 변경/);
  assert.doesNotMatch(res.out, /direction\.md —/);
});

test("재승인 FAIL — content.json 형식만 바뀜 (키 · 값 같음)", () => {
  const p = approvedG3();
  p.editJson("design/03-rules/content.json", () => undefined);
  assertFail(p.run(COVERAGE), /content\.json — 형식만 변경/);
});

test("재승인 FAIL — 예전 승인 기록(파일별 해시 없음)은 바뀐 파일을 알 수 없다고 적는다", () => {
  const p = project();
  p.approveLegacy("G2");
  p.edit("design/03-rules/design-rules.md", (t) => t.replace("status: draft", "status: confirmed"));
  p.approveLegacy("G3");
  p.edit("design/03-rules/seed-map.json", (t) => t + "\n");
  assertFail(p.run(COVERAGE), /바뀐 파일: 알 수 없음 — 이 승인 기록에 파일별 해시\(files\)가 없음/);
});

test("재승인 — /status(check-phase) 도 바뀐 파일과 변경 종류를 보여 준다", () => {
  const p = project();
  p.approve("G2");
  p.edit("design/02-structure/flows.md", (t) => t + "\n");
  const res = p.run("check-phase.mjs");
  assert.match(res.out, /승인 뒤 G2 산출물이 바뀜 — 다시 \/approve G2/, res.out);
  assert.match(res.out, /바뀐 파일: design\/02-structure\/flows\.md — 내용 변경/, res.out);
});
