import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { project, assertPass, assertFail, ROOT } from "./helpers.mjs";

const SCRIPT = "lint-code-copy.mjs";
const DETAIL = "src/screens/gym-detail/GymDetail.tsx";
const EXCEPTIONS = "design/rules/copy-exceptions.md";

/** 목 데이터 · 주석 · import · className · 테스트 id · console 만 있는 화면 (직접 문구 없음) */
const CLEAN = `import { ActionButton } from "@seed-design/react";
import { t } from "../../lib/content";
import "./가격표.css";
// 예전 문구: "예약하기" · ₩12,000 · 50% · -
/* 값이 없으면 "-" 를 보였다 */
export function GymDetail({ price }: { price?: number }) {
  if (price === undefined) console.warn(\`가격 없음: \${price}\`);
  const style = { width: "100%", background: \`linear-gradient(90deg, var(--a) 0%, var(--b) 100%)\` };
  return (
    <section className="가격-영역" data-testid="가격" style={style}>
      {/* 가격 — content.json 키로 */}
      <div style={{ width: \`\${price}%\` }} />
      <ActionButton>{t("screens.gym-detail.default.book")}</ActionButton>
    </section>
  );
}
`;

/** 직접 문구가 든 화면 — 한글 JSX 텍스트 · 통화 · 백분율 · 값 없음 표시 */
const HARDCODED = `import { ActionButton } from "@seed-design/react";
import { t } from "../../lib/content";

export function GymDetail({ price, rate }: { price?: number; rate: number }) {
  return (
    <section>
      <p>{price ? \`₩\${price.toLocaleString()}\` : "-"}</p>
      <p>{rate}%</p>
      <ActionButton aria-label="예약">예약하기</ActionButton>
      <span>{t("screens.gym-detail.default.book")}</span>
    </section>
  );
}
`;

test("G4 코드 문구 PASS — 정답 프로젝트 (예외 파일 없음 = 예외 없음)", () => {
  const res = project().run(SCRIPT);
  assertPass(res);
  assert.match(res.out, /예외 파일 없음/);
});

test("G4 코드 문구 PASS — 목 데이터 · 주석 · import · className · 테스트 id · 스타일 백분율만", () => {
  const p = project();
  p.write(DETAIL, CLEAN);
  p.write("src/mocks/gyms.ts", `export const gyms = [{ name: "강남 체육관", price: "₩12,000", rate: "50%", note: "-" }];\n`);
  assertPass(p.run(SCRIPT));
});

test("G4 코드 문구 FAIL — JSX 텍스트 · 속성 · 통화 · 백분율 · 값 없음 표시를 짚는다", () => {
  const p = project();
  p.write(DETAIL, HARDCODED);
  const res = p.run(SCRIPT);
  assertFail(res, /GymDetail\.tsx:7 {2}`₩\$\{price\.toLocaleString\(\)\}` — 통화 기호/);
  assert.match(res.out, /GymDetail\.tsx:7 {2}"-" — 값 없음 표시/);
  assert.match(res.out, /GymDetail\.tsx:8 {2}\{\}% — 백분율/);
  assert.match(res.out, /GymDetail\.tsx:9 {2}"예약" — 한글/);
  assert.match(res.out, /GymDetail\.tsx:9 {2}예약하기 — 한글/);
});

test("G4 코드 문구 PASS — 예외 목록에 있는 문구 (모든 파일 · 파일 지정)", () => {
  const p = project();
  p.write(DETAIL, HARDCODED);
  p.write(
    EXCEPTIONS,
    [
      "| 파일 | 문구 | 이유 |",
      "|---|---|---|",
      "| | `-` | 값 없음 표시 — 콘텐츠 키 대기 |",
      "| * | `₩${price.toLocaleString()}` | 통화 형식 |",
      "| src/screens/gym-detail/ | `{}%` | 백분율 형식 |",
      `| ${DETAIL} | 예약 | 접근성 라벨 |`,
      `| ${DETAIL} | 예약하기 | 시범 |`,
    ].join("\n"),
  );
  const res = p.run(SCRIPT);
  assertPass(res);
  assert.match(res.out, /예외 5개 · 적용 5곳/);
});

test("G4 코드 문구 FAIL — 다른 파일로 지정된 예외는 적용하지 않음", () => {
  const p = project();
  p.write(DETAIL, `export const Price = () => <p>무료</p>;\n`);
  p.write(EXCEPTIONS, "| 파일 | 문구 | 이유 |\n|---|---|---|\n| src/screens/gym-list/ | 무료 | 목록만 |\n");
  assertFail(p.run(SCRIPT), /GymDetail\.tsx:1 {2}무료 — 한글/);
});

test("템플릿 예외 파일 — 빈 표 · 쓰는 법 한 줄", () => {
  const text = readFileSync(path.join(ROOT, "template", EXCEPTIONS), "utf-8");
  assert.match(text, /\| 파일 \| 문구 \| 이유 \|\n\|---\|---\|---\|\n?$/);
  assert.match(text, /> 쓰는 법:/);
});
