import { test } from "node:test";
import { renameSync } from "node:fs";
import path from "node:path";
import { project, assertPass, assertFail } from "./helpers.mjs";

const SCRIPT = "check-research.mjs";
const RAW = "design/01-research/raw";

test("G1 PASS — 이미지 5장 · 경쟁 앱 3개 · 근거 앱이 모두 raw 에 있음", () => {
  assertPass(project().run(SCRIPT));
});

test("G1 FAIL — raw 이미지 2장", () => {
  const p = project();
  for (const f of ["003-karrot-home.png", "004-karrot-detail.png", "005-yanolja-booking.png"]) p.remove(`${RAW}/${f}`);
  assertFail(p.run(SCRIPT), /✗ raw 이미지 3장 이상 \(2장\)/);
});

test("G1 FAIL — 파일명 규칙 위반", () => {
  const p = project();
  renameSync(path.join(p.dir, RAW, "005-yanolja-booking.png"), path.join(p.dir, RAW, "5-Yanolja_booking.png"));
  assertFail(p.run(SCRIPT), /5-Yanolja_booking\.png — 규칙/);
});

test("G1 FAIL — 번호 중복", () => {
  const p = project();
  renameSync(path.join(p.dir, RAW, "005-yanolja-booking.png"), path.join(p.dir, RAW, "004-yanolja-booking.png"));
  assertFail(p.run(SCRIPT), /번호 004 중복/);
});

test("G1 FAIL — 비교표 경쟁 앱 2개", () => {
  const p = project();
  p.edit("design/01-research/competitors.md", (t) => t.replace(/^\| yanolja .*\n/m, ""));
  assertFail(p.run(SCRIPT), /✗ competitors\.md 경쟁 앱 3개 이상 \(2개\)/);
});

test("G1 FAIL — 없는 근거 앱 (raw 에 없는 앱을 근거로 댐)", () => {
  const p = project();
  p.edit("design/01-research/analysis.md", (t) => t.replace("| ux-01 | UX | 목록에서 바로 상세로 | toss, karrot |", "| ux-01 | UX | 목록에서 바로 상세로 | toss, baemin |"));
  assertFail(p.run(SCRIPT), /ux-01: 근거 앱 "baemin" 가 raw 파일명에 없음/);
});

test("G1 FAIL — 근거 앱 칸 빈칸", () => {
  const p = project();
  p.edit("design/01-research/analysis.md", (t) => t.replace("| cmp-01 | 컴포넌트 | 시간 칩 | yanolja |", "| cmp-01 | 컴포넌트 | 시간 칩 |  |"));
  assertFail(p.run(SCRIPT), /cmp-01: 근거 앱 칸 비어 있음/);
});

test("G1 FAIL — raw/README.md 없음", () => {
  const p = project();
  p.remove(`${RAW}/README.md`);
  assertFail(p.run(SCRIPT), /✗ raw\/README\.md 표 ↔ 실제 파일\n\s+- design\/01-research\/raw\/README\.md 없음/);
});

test("G1 FAIL — README 표에 있는데 raw 에 파일 없음 · raw 파일이 README 표에 없음", () => {
  const p = project();
  renameSync(path.join(p.dir, RAW, "005-yanolja-booking.png"), path.join(p.dir, RAW, "005-yanolja-checkout.png"));
  const res = p.run(SCRIPT);
  assertFail(res, /005-yanolja-booking\.png: README 표에 있는데 raw\/ 에 파일 없음/);
  assertFail(res, /005-yanolja-checkout\.png: raw\/ 에 있는데 README 표에 없음/);
});

test("G1 FAIL — README 설명(앱 · 화면)이 실제 파일명과 다름", () => {
  const p = project();
  p.edit(`${RAW}/README.md`, (t) => t.replace("| 003-karrot-home.png | karrot | home |", "| 003-karrot-home.png | daangn | list |"));
  const res = p.run(SCRIPT);
  assertFail(res, /003-karrot-home\.png: 앱 칸 "daangn" ≠ 파일명 앱 "karrot"/);
  assertFail(res, /003-karrot-home\.png: 화면 칸 "list" ≠ 파일명 화면 "home"/);
});

test("G1 PASS — README 파일 칸에 경로 · 백틱이 있어도 파일명으로 대조", () => {
  const p = project();
  p.edit(`${RAW}/README.md`, (t) => t.replace("| 001-toss-home.png |", "| `raw/001-toss-home.png` |"));
  assertPass(p.run(SCRIPT));
});
