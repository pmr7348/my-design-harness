import { test } from "node:test";
import assert from "node:assert/strict";
import { utimesSync } from "node:fs";
import path from "node:path";
import { project, assertPass, assertFail } from "./helpers.mjs";

const SCRIPT = "check-audit-output.mjs";
const FILES = {
  precheck: "design/02-structure/ux-precheck.md",
  preview: "design/05-review/preview-review.md",
  final: "design/05-review/review.json",
};
const SINCE = "2026-09-28T14:00:00+09:00";
const BEFORE = new Date("2026-09-28T13:30:00+09:00");
const AFTER = new Date("2026-09-28T14:10:00+09:00");

/** 판정 파일 수정 시각을 정해 두고 실행 */
function runAt(mode, when, mutate) {
  const p = project();
  mutate?.(p);
  if (p.exists(FILES[mode])) utimesSync(path.join(p.dir, FILES[mode]), when, when);
  return { p, res: p.run(SCRIPT, ["--mode", mode, "--since", SINCE]) };
}

for (const mode of Object.keys(FILES)) {
  test(`audit ${mode} PASS — 판정 파일을 이번 실행에서 씀`, () => {
    const { p, res } = runAt(mode, AFTER);
    assertPass(res);
    assert.match(res.out, /검수 판정 PASS/);
    const rec = JSON.parse(p.read(`design/gate-results/check-audit-output-${mode}.json`));
    assert.equal(rec.verdict, "PASS");
  });

  test(`audit ${mode} FAIL — 판정 파일 없음 (보고만 하고 끝남)`, () => {
    const { res } = runAt(mode, AFTER, (p) => p.remove(FILES[mode]));
    assertFail(res, /판정 파일을 쓰지 않고 끝남/);
  });

  test(`audit ${mode} FAIL — 앞 회차 파일이 남아 있을 뿐 이번에 갱신 안 됨`, () => {
    const { res } = runAt(mode, BEFORE);
    assertFail(res, /이번 실행에서 쓰지 않음/);
  });
}

test("audit preview PASS — 검수 판정이 FAIL 이어도 파일을 썼으면 완료", () => {
  const { res } = runAt("preview", AFTER, (p) =>
    p.edit(FILES.preview, (t) => t.replace("- 판정: PASS — 미해결 Critical/Major 0", "- 판정: FAIL")),
  );
  assertPass(res);
  assert.match(res.out, /검수 판정 FAIL/);
});

test("audit final FAIL — verdict 없음", () => {
  const { res } = runAt("final", AFTER, (p) => p.editJson(FILES.final, (d) => void delete d.verdict));
  assertFail(res, /verdict "" — PASS · FAIL 이어야 함/);
});

test("audit FAIL — 인자 없음 · 잘못된 모드", () => {
  const p = project();
  assertFail(p.run(SCRIPT, []), /--mode 없음/);
  assertFail(p.run(SCRIPT, ["--mode", "draft", "--since", SINCE]), /--mode "draft"/);
  assertFail(p.run(SCRIPT, ["--mode", "final", "--since", "어제"]), /ISO 시각이 아님/);
});
