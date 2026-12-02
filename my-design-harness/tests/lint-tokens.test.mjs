import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { project, assertPass, assertFail, eslintKit } from "./helpers.mjs";

const SCRIPT = "lint-tokens.mjs";
const LIST = "src/screens/gym-list/GymList.tsx";
const DETAIL = "src/screens/gym-detail/GymDetail.tsx";
const CARD_CSS = "src/components/custom/GymCard/GymCard.css";
const NO_ESLINT = eslintKit() ? false : "ESLint 묶음을 설치할 수 없음 (오프라인)";

/** ESLint 까지 깔린 정답 프로젝트 */
function linted() {
  const p = project();
  assert.ok(p.linkEslint());
  return p;
}

test("G4 lint PASS — 문구는 t() · 값은 SEED 토큰 · 부품은 SEED/등록 Custom (0 · 1px · % · @media · mocks 는 예외)", { skip: NO_ESLINT }, () => {
  assertPass(linted().run(SCRIPT));
});

test("G4 lint FAIL — JSX 텍스트 직접 입력", { skip: NO_ESLINT }, () => {
  const p = linted();
  p.edit(DETAIL, (t) => t.replace('{t("screens.gym-detail.default.book")}', "예약하기"));
  assertFail(p.run(SCRIPT), /GymDetail\.tsx:\d+ .*"예약하기".*react\/jsx-no-literals/);
});

test("G4 lint FAIL — {\"문자열\"} 직접 입력", { skip: NO_ESLINT }, () => {
  const p = linted();
  p.edit(DETAIL, (t) => t.replace('{t("screens.gym-detail.default.book")}', '{"예약하기"}'));
  assertFail(p.run(SCRIPT), /react\/jsx-no-literals/);
});

test("G4 lint FAIL — aria-label 문구 직접 입력", { skip: NO_ESLINT }, () => {
  const p = linted();
  p.edit(LIST, (t) => t.replace('aria-label={t("screens.gym-list.loading.title")}', 'aria-label="불러오는 중"'));
  assertFail(p.run(SCRIPT), /GymList\.tsx:\d+ .*content\.json 키로만.*no-restricted-syntax/);
});

test("G4 lint FAIL — 설정에서 jsx-no-literals 를 끔", { skip: NO_ESLINT }, () => {
  const p = linted();
  p.edit("eslint.config.js", (t) => t.replace('"react/jsx-no-literals": ["error"', '"react/jsx-no-literals": ["off"'));
  assertFail(p.run(SCRIPT), /react\/jsx-no-literals 가 error 로 켜져 있지 않음/);
});

test("G4 lint FAIL — ESLint 미설치", () => {
  assertFail(project().run(SCRIPT), /node_modules\/eslint\/bin\/eslint\.js 없음/);
});

test("G4 lint FAIL — css 에 #hex 색", () => {
  const p = project();
  p.edit(CARD_CSS, (t) => t.replace("border: 1px solid var(--seed-color-fg-neutral);", "border: 1px solid #ff6600;"));
  assertFail(p.run(SCRIPT), /GymCard\.css:4 {2}"#ff6600" — SEED 색 토큰/);
});

test("G4 lint FAIL — tsx style 에 rgb() · 이름 색", () => {
  const p = project();
  p.edit(DETAIL, (t) => t.replace('color: "var(--seed-color-fg-neutral)"', 'color: "white", background: "rgb(0, 0, 0)"'));
  const res = p.run(SCRIPT);
  assertFail(res, /color: white — 이름 색 대신 SEED 색 토큰/);
  assert.match(res.out, /"rgb\(…\)" — SEED 색 토큰/);
});

test("G4 lint FAIL — css 에 px 크기", () => {
  const p = project();
  p.edit(CARD_CSS, (t) => t.replace("padding: var(--seed-dimension-x4);", "padding: 16px;"));
  assertFail(p.run(SCRIPT), /GymCard\.css:2 {2}"16px" — SEED 크기 토큰/);
});

test("G4 lint FAIL — tsx style 에 숫자 크기 (px 로 그려짐)", () => {
  const p = project();
  p.edit(DETAIL, (t) => t.replace("gap: 0", "gap: 12"));
  assertFail(p.run(SCRIPT), /gap: 12 — 숫자는 px 로 그려짐/);
});

test("G4 lint FAIL — tsx 문자열에 rem 크기", () => {
  const p = project();
  p.edit(LIST, (t) => t.replace('padding: "var(--seed-dimension-x4)"', 'padding: "1.5rem"'));
  assertFail(p.run(SCRIPT), /"1\.5rem" — SEED 크기 토큰/);
});

test("G4 lint FAIL — SEED 에 없는 변수 var(--my-gap)", () => {
  const p = project();
  p.edit(CARD_CSS, (t) => t.replace("var(--seed-dimension-x4)", "var(--my-gap)"));
  assertFail(p.run(SCRIPT), /var\(--my-gap\) — SEED 토큰 목록에 없음/);
});

test("G4 lint FAIL — 등록 안 된 Custom 폴더 · import", () => {
  const p = project();
  p.write("src/components/custom/TimeChips.tsx", "export const TimeChips = () => null;\n");
  p.editJson("design/03-rules/custom-registry.json", (d) => {
    d.components[0].name = "GymTile";
  });
  const res = p.run(SCRIPT);
  assertFail(res, /Custom "GymCard" 는 custom-registry\.json 에 등록되지 않음/);
  assert.match(res.out, /src\/components\/custom\/TimeChips\.tsx — 부품 코드는 src\/components\/custom\/\{등록 이름\}\//);
});

test("G4 lint FAIL — src/components 바로 아래 부품 (등록부 우회)", () => {
  const p = project();
  p.write("src/components/Fancy.tsx", "export const Fancy = () => null;\n");
  assertFail(p.run(SCRIPT), /src\/components\/Fancy\.tsx — 부품 코드는 src\/components\/custom/);
});

test("G4 lint FAIL — SEED 에 없는 컴포넌트", () => {
  const p = project();
  p.edit(DETAIL, (t) => t.replace("import { ActionButton, AppBar }", "import { ActionButton, AppBar, FancyButton }").replace("<ActionButton>", "<FancyButton>").replace("</ActionButton>", "</FancyButton>"));
  assertFail(p.run(SCRIPT), /<FancyButton> — "FancyButton" 는 SEED\(@seed-design\/react\) 에 없는 컴포넌트/);
});

test("G4 lint FAIL — SEED 밖 UI 패키지 컴포넌트", () => {
  const p = project();
  p.edit(DETAIL, (t) => `import { Button } from "@mui/material";\n` + t.replace("<ActionButton>", "<Button>").replace("</ActionButton>", "</Button>"));
  assertFail(p.run(SCRIPT), /<Button> — "@mui\/material" 는 SEED 가 아닌 UI 패키지/);
});

test("G4 lint FAIL — src/preview import", () => {
  const p = project();
  p.edit("src/App.tsx", (t) => `import PreviewA from "./preview/a/Preview";\n` + t.replace("<GymList />;", "<GymList />; void PreviewA;"));
  assertFail(p.run(SCRIPT), /"\.\/preview\/a\/Preview" — src\/preview\/\(대표 2안\) 를 import 하지 않는다/);
});

test("G4 lint — 주석 속 직접값 · src/preview · src/mocks 는 검사하지 않음", () => {
  const p = project();
  p.edit(CARD_CSS, (t) => "/* 예전 값: #ffffff · 16px */\n" + t);
  p.write("src/preview/a/style.css", ".x { color: #000; padding: 8px; }\n");
  const res = p.run(SCRIPT);
  // ESLint 는 없어서 FAIL 이지만, 값 항목은 통과해야 한다
  assert.match(res.out, /✓ 토큰 밖 색 직접값 0/);
  assert.match(res.out, /✓ 토큰 밖 크기 직접값 0/);
  assert.ok(existsSync(path.join(p.dir, "src/mocks/scenarios.ts")));
});
