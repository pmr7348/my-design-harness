import { test } from "node:test";
import assert from "node:assert/strict";
import { project, assertPass, assertFail, assertWait } from "./helpers.mjs";

const SCRIPT = "check-review.mjs";
const REVIEW = "design/05-review/review.json";
const INDEX = "design/04-build/captures/index.json";

/** G3 승인 · 캡처 · 그 캡처로 검수까지 마친 프로젝트 (결함 하나를 넣어 쓴다) */
function reviewed(mutate) {
  const p = project();
  p.reviewed();
  if (mutate) p.editJson(REVIEW, mutate);
  return p;
}

test("G5 PASS — 캡처 해시 = 현재 해시 · 7칸 검수 · 모두 4점 이상 · 태그 정상 · 미해결 Major 0", () => {
  assertPass(reviewed().run(SCRIPT));
});

test("G5 FAIL — 캡처 뒤 코드가 바뀜 (옛 캡처로 한 검수)", () => {
  const p = reviewed();
  p.edit("src/screens/gym-detail/GymDetail.tsx", (t) => t + "\n");
  assertFail(p.run(SCRIPT), /캡처 sha256:.* ≠ 현재 sha256:.* — 캡처 뒤 코드가 바뀜/);
});

test("G5 FAIL — 캡처 뒤 content.json 이 바뀜 (화면에 영향)", () => {
  const p = reviewed();
  p.editJson("design/03-rules/content.json", (d) => {
    d.notes["x"] = "메모";
  });
  const res = p.run(SCRIPT);
  assertFail(res, /캡처 뒤 코드가 바뀜/);
  assert.match(res.out, /승인 뒤 G3 산출물이 바뀜/);
});

test("G5 — src/preview 만 바뀌면 코드 해시는 그대로", () => {
  const p = reviewed();
  p.write("src/preview/a/Preview.tsx", "export default () => null;\n");
  assertPass(p.run(SCRIPT));
});

test("G5 FAIL — 검수가 다른 캡처 해시 기준", () => {
  assertFail(
    reviewed((d) => {
      d.captureHash = "sha256:" + "0".repeat(64);
    }).run(SCRIPT),
    /검수 sha256:0000.* ≠ 캡처 .* — 지금 캡처로 다시 검수/,
  );
});

test("G5 WAIT — 캡처 목록 없음", () => {
  const p = reviewed();
  p.remove(INDEX);
  assertWait(p.run(SCRIPT), /captures\/index\.json 없음/);
});

test("G5 FAIL — 캡처 파일이 없음", () => {
  const p = reviewed();
  p.remove("design/04-build/captures/gym-list--empty.png");
  assertFail(p.run(SCRIPT), /gym-list\.empty: 캡처 파일 .* 없음/);
});

test("G5 FAIL — 캡처가 필수 상태를 빠뜨림", () => {
  const p = reviewed();
  p.editJson(INDEX, (d) => {
    d.captures = d.captures.filter((c) => c.state !== "loading");
  });
  const res = p.run(SCRIPT);
  assertFail(res, /gym-list\.loading: 캡처 없음/);
  assert.match(res.out, /gym-detail\.loading: 캡처 없음/);
});

test("G5 FAIL — 검수 안 된 화면×상태", () => {
  assertFail(
    reviewed((d) => {
      d.reviewed = d.reviewed.filter((k) => k !== "gym-detail.error");
    }).run(SCRIPT),
    /gym-detail\.error: 검수 안 됨/,
  );
});

test("G5 FAIL — 차원 점수 4점 미만", () => {
  assertFail(
    reviewed((d) => {
      d.scores.density.score = 3;
    }).run(SCRIPT),
    /밀도\(density\): 3점 — 4점 이상 필요/,
  );
});

test("G5 FAIL — 차원 점수 누락", () => {
  assertFail(
    reviewed((d) => {
      delete d.scores.writing;
    }).run(SCRIPT),
    /라이팅\(writing\): 점수 없음/,
  );
});

test("G5 FAIL — 점수에 근거 없음", () => {
  assertFail(
    reviewed((d) => {
      d.scores.hierarchy.evidence = [];
    }).run(SCRIPT),
    /위계\(hierarchy\): 근거\(evidence\) 없음/,
  );
});

test("G5 FAIL — 지적에 근거 태그 없음", () => {
  assertFail(
    reviewed((d) => {
      d.findings[2].tags = [];
    }).run(SCRIPT),
    /rv-03: 근거 태그 없음/,
  );
});

test("G5 FAIL — 형식에 없는 근거 태그", () => {
  assertFail(
    reviewed((d) => {
      d.findings[2].tags = ["느낌상"];
    }).run(SCRIPT),
    /rv-03: 태그 "느낌상"/,
  );
});

test("G5 PASS — ui-detail 룰 ID 태그 (guides/ui-detail.md §6)", () => {
  assertPass(
    reviewed((d) => {
      d.findings[2].tags = ["ui-detail:G"];
    }).run(SCRIPT),
  );
});

test("G5 PASS — law 태그는 guides/ux-laws.md 의 태그 이름", () => {
  assertPass(
    reviewed((d) => {
      d.findings[2].tags = ["law:폰레스토프", "law:피크엔드", "ui-detail:F"];
    }).run(SCRIPT),
  );
});

test("G5 FAIL — ux-laws.md 에 없는 법칙 이름 (띄어쓰기 · 지어낸 이름)", () => {
  const res = reviewed((d) => {
    d.findings[2].tags = ["law:힉스의 법칙"];
    d.findings[1].tags = ["law:느낌의법칙"];
  }).run(SCRIPT);
  assertFail(res, /rv-03: law:힉스의 법칙 — guides\/ux-laws\.md 에 없는 법칙 태그/);
  assert.match(res.out, /rv-02: law:느낌의법칙 — guides\/ux-laws\.md 에 없는 법칙 태그/);
});

test("G5 FAIL — ui-detail 태그는 룰 ID 한 글자", () => {
  assertFail(
    reviewed((d) => {
      d.findings[2].tags = ["ui-detail:줄바꿈"];
    }).run(SCRIPT),
    /rv-03: 태그 "ui-detail:줄바꿈"/,
  );
});

test("G5 FAIL — raw 에 없는 앱을 ref 로 댐", () => {
  assertFail(
    reviewed((d) => {
      d.findings[2].tags = ["ref:baemin"];
    }).run(SCRIPT),
    /rv-03: ref:baemin — raw 파일명에 없는 앱/,
  );
});

test("G5 FAIL — llm-inferred 단독 지적이 Major", () => {
  const res = reviewed((d) => {
    d.findings[1].severity = "Major";
    d.findings[1].status = "resolved";
  }).run(SCRIPT);
  assertFail(res, /rv-02: llm-inferred 단독인데 Major/);
});

test("G5 FAIL — 미해결 Major", () => {
  assertFail(
    reviewed((d) => {
      d.findings[0].status = "open";
      d.verdict = "FAIL";
    }).run(SCRIPT),
    /rv-01: 미해결 Major \(gym-list\.error\)/,
  );
});

test("G5 FAIL — 미해결 Critical 인데 verdict PASS", () => {
  const res = reviewed((d) => {
    d.findings[2].severity = "Critical";
  }).run(SCRIPT);
  assertFail(res, /rv-03: 미해결 Critical/);
  assert.match(res.out, /verdict PASS 인데 기준으로는 FAIL/);
});

test("G5 WAIT — review.json 없음", () => {
  const p = reviewed();
  p.remove(REVIEW);
  assertWait(p.run(SCRIPT), /review\.json 없음 — ux-auditor/);
});

test("G5 WAIT — G3 승인 기록 없음", () => {
  const p = project();
  const hash = p.captured();
  p.editJson("design/05-review/review.json", (d) => {
    d.captureHash = hash;
  });
  assertWait(p.run(SCRIPT), /G3 승인 기록 없음/);
});
