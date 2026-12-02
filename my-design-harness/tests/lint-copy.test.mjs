import { test } from "node:test";
import { project, assertPass, assertFail, assertWait } from "./helpers.mjs";

const SCRIPT = "lint-copy.mjs";
const CONTENT = "design/03-rules/content.json";

/** G2 승인 뒤 content.json 에 결함 하나 */
function withContent(mutate) {
  const p = project();
  p.approve("G2");
  if (mutate) p.editJson(CONTENT, mutate);
  return p.run(SCRIPT);
}

test("G3 문구 PASS — 모든 화면×필수 상태 · 규칙 위반 0 (말줄임 · 하십시오체 · notes 마침표는 예외)", () => {
  assertPass(withContent());
});

test("G3 문구 WAIT — G2 승인 기록 없음", () => {
  assertWait(project().run(SCRIPT), /G2 승인 기록 없음/);
});

test("G3 문구 FAIL — G2 승인 뒤 flows.md 가 바뀜", () => {
  const p = project();
  p.approve("G2");
  p.edit("design/02-structure/flows.md", (t) => t.replace("체육관 카드를 누른다", "카드를 누른다"));
  assertFail(p.run(SCRIPT), /승인 뒤 G2 산출물이 바뀜/);
});

test("G3 문구 FAIL — 필수 상태 문구 누락", () => {
  assertFail(
    withContent((d) => {
      delete d.screens["gym-detail"].loading;
    }),
    /gym-detail\.loading: 문구 없음/,
  );
});

test("G3 문구 FAIL — 제외한 상태에 문구 키", () => {
  assertFail(
    withContent((d) => {
      d.screens["gym-detail"].empty = { title: "빈 시간이 없어요" };
    }),
    /gym-detail\.empty: 필수 상태가 아님/,
  );
});

test("G3 문구 FAIL — 맞춤법 (-ㄹ께요)", () => {
  assertFail(
    withContent((d) => {
      d.common["toast.booked"] = "예약을 도와드릴께요";
    }),
    /"릴께" → "릴게"/,
  );
});

test("G3 문구 FAIL — 외래어 표기 (컨텐츠)", () => {
  assertFail(
    withContent((d) => {
      d.screens["gym-list"].default.title = "오늘의 컨텐츠";
    }),
    /"컨텐츠" → "콘텐츠"/,
  );
});

test("G3 문구 FAIL — 율/률", () => {
  assertFail(
    withContent((d) => {
      d.screens["gym-list"].default["gym-card.cta"] = "예약률 보기 · 전환률";
    }),
    /"환률" → "환율"/,
  );
});

test("G3 문구 FAIL — 크롬 문구 끝 마침표", () => {
  assertFail(
    withContent((d) => {
      d.screens["gym-list"].empty.title = "오늘은 빈 체육관이 없어요.";
    }),
    /screens\.gym-list\.empty\.title: "오늘은 빈 체육관이 없어요\." — 끝 마침표 빼기/,
  );
});

test("G3 문구 FAIL — 프로젝트 사전의 금지 표기", () => {
  assertFail(
    withContent((d) => {
      d.screens["gym-detail"].default.title = "헬스장 상세";
    }),
    /"헬스장" — 프로젝트 사전에서 쓰지 않는 표기/,
  );
});

test("G3 문구 FAIL — 프로젝트 라이팅 규칙 파일 없음", () => {
  const p = project();
  p.approve("G2");
  p.remove("design/rules/ux-writing.project.md");
  assertFail(p.run(SCRIPT), /ux-writing\.project\.md 없음/);
});
