#!/usr/bin/env node
/**
 * check-review (G5) — UX 검수(review.json)가 최신 캡처 기준이고 통과 기준을 채웠는지. GATES.md G5 표 그대로.
 *
 *   node scripts/check-review.mjs
 *
 * - 앞 단계: design/approvals.json 의 G3 기록 · artifactsHash = 현재 G3 산출물 해시 (검수 기준인 인계 묶음이 그대로인가)
 * - 캡처: captures/index.json 형식 · 가리키는 파일이 모두 있음 · 계약의 화면×필수 상태를 모두 찍음
 * - 캡처 해시 = 현재 코드 해시 (lib/code-hash.mjs) — 옛 캡처로 한 검수 차단
 * - review.json 의 captureHash = index.json 의 코드 해시 (그 캡처로 검수했는가)
 * - 모든 화면×필수 상태가 검수됨 (reviewed = 계약 칸)
 * - 겹침 화면(screens.json 필수 상태의 overlays · 선택): 캡처(index.json 의 overlay 줄)와 검수(reviewed 의 "screen.state.overlay")가
 *   계약의 겹침 화면과 같음 — 위 두 칸 항목에 함께 센다. 겹침 화면이 없는 옛 계약은 전과 같다
 *   지적 · 점수 근거의 at 에도 겹침 화면 키를 쓸 수 있다
 * - 모든 차원(위계 · 가독성 · 밀도 · 일관성 · 사용성 · 라이팅) 4점 이상 · 점수마다 근거(at · where · observation) 1개 이상
 * - 지적마다 근거 태그 (형식: pyramid-N · usability:항목 · law:법칙 · writing:원칙N · ui-detail:룰ID · ref:앱 · prd · llm-inferred)
 *   · law:법칙 은 guides/ux-laws.md §2 법칙 제목(`#### … · `law:태그``)에 있는 태그만 (가이드를 읽을 수 없으면 이름 대조 생략)
 *   · ref:앱 은 raw 파일명에 있는 앱만 (raw 이미지가 있을 때)
 * - llm-inferred 단독 지적은 Critical/Major 불가
 * - 읽을 파일(captures/index.json · review.json · screens.json)이 아직 없으면 그 항목은 대기(WAIT) — 있는데 틀리면 FAIL
 * - 미해결(open) Critical/Major 0 · verdict 가 이 판정과 일치
 */
import { runGate } from "./lib/report.mjs";
import path from "node:path";
import { exists, isDir, readJson, readText, PLUGIN_ROOT } from "./lib/files.mjs";
import { PATHS, loadScreens, contractCells, contractKeys, compareKeys, contractOverlays, overlayKey, rawImages } from "./lib/project.mjs";
import { checkApproval } from "./lib/approvals.mjs";
import { computeCodeHash, shortHash } from "./lib/code-hash.mjs";

export const DIMENSIONS = ["hierarchy", "readability", "density", "consistency", "usability", "writing"];
const DIM_KO = { hierarchy: "위계", readability: "가독성", density: "밀도", consistency: "일관성", usability: "사용성", writing: "라이팅" };
const SEVERITIES = ["Critical", "Major", "Minor"];
const PASS_SCORE = 4;
const TAG = /^(pyramid-[1-5]|usability:\S.*|law:\S.*|writing:원칙\d+|ui-detail:[A-Z]|ref:[a-z0-9]+|prd|llm-inferred)$/;

const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

/** guides/ux-laws.md §2 법칙 제목의 태그 (`#### … · `law:태그``) — 읽을 수 없으면 null (이름 대조 생략) */
function uxLawTags(file = path.join(PLUGIN_ROOT, "guides/ux-laws.md")) {
  const text = readText(file);
  if (text === null) return null;
  const tags = new Set([...text.matchAll(/^####\s.*`law:([^`\s]+)`\s*$/gm)].map((m) => m[1]));
  return tags.size ? tags : null;
}

runGate("check-review", "G5", (r) => {
  checkApproval(r, "G3");

  const { data: contract, error: cErr } = loadScreens();
  const cells = cErr ? null : contractCells(contract);
  const cellKeys = cells ? contractKeys(cells) : [];
  const overlayKeys = cells ? contractOverlays(contract).map((o) => o.key) : [];
  const keys = new Set([...cellKeys, ...overlayKeys]); // 지적 · 근거 at 으로 쓸 수 있는 키
  const total = cellKeys.length;
  const oTotal = overlayKeys.length;
  const isOverlayKey = new Set(overlayKeys);
  /** "(n/N칸[ · 겹침 화면 a/b])" */
  const count = (missing) => {
    const om = missing.filter((k) => isOverlayKey.has(k)).length;
    return `(${total - (missing.length - om)}/${total}칸${oTotal ? ` · 겹침 화면 ${oTotal - om}/${oTotal}` : ""})`;
  };
  const tag = (k) => (isOverlayKey.has(k) ? " (겹침 화면)" : "");

  // ── 캡처 ──
  const idx = readJson(PATHS.capturesIndex);
  const ie = [];
  const shots = Array.isArray(idx.data?.captures) ? idx.data.captures : null;
  const idxMissing = !exists(PATHS.capturesIndex);
  if (idx.error && !idxMissing) ie.push(idx.error);
  else if (!idxMissing) {
    if (!nonEmpty(idx.data.codeHash)) ie.push("codeHash 없음");
    if (!shots) ie.push("captures 배열 없음");
    else
      for (const [i, c] of shots.entries()) {
        const at = c?.screen && c?.state ? (c.overlay ? overlayKey(c.screen, c.state, c.overlay) : `${c.screen}.${c.state}`) : `captures[${i}]`;
        if (!nonEmpty(c?.file)) ie.push(`${at}: file 없음`);
        else if (!exists(c.file)) ie.push(`${at}: 캡처 파일 ${c.file} 없음`);
      }
  }
  if (idxMissing) r.wait("captures/index.json 형식 · 캡처 파일", `${idx.error} — prototype-builder 가 capture 를 돌리기 전`);
  else r.item(`captures/index.json 형식 · 캡처 파일 (${shots?.length ?? 0}장)`, ie);

  const current = computeCodeHash().hash;
  if (idxMissing) r.wait("캡처 해시 = 현재 코드 해시", "captures/index.json 없음");
  else if (idx.error || !nonEmpty(idx.data.codeHash)) r.blocked("캡처 해시 = 현재 코드 해시", "index.json 의 codeHash 를 읽을 수 없음");
  else
    r.item(
      `캡처 해시 = 현재 코드 해시 (${shortHash(current)})`,
      idx.data.codeHash === current
        ? []
        : [`캡처 ${shortHash(idx.data.codeHash)} ≠ 현재 ${shortHash(current)} — 캡처 뒤 코드가 바뀜. prototype-builder 로 다시 캡처 후 재검수`],
    );

  if (!cells && !exists(PATHS.screens)) r.wait("캡처가 계약의 화면×필수 상태를 모두 덮음", cErr);
  else if (!cells) r.item("캡처가 계약의 화면×필수 상태를 모두 덮음", cErr);
  else if (idxMissing) r.wait("캡처가 계약의 화면×필수 상태를 모두 덮음", "captures/index.json 없음");
  else if (!shots) r.blocked("캡처가 계약의 화면×필수 상태를 모두 덮음", "index.json 을 읽을 수 없음");
  else {
    const shotKey = (c) => (c?.overlay !== undefined ? overlayKey(c?.screen, c?.state, c.overlay) : `${c?.screen}.${c?.state}`);
    const { missing, extra, dup } = compareKeys([...cellKeys, ...overlayKeys], shots.map(shotKey));
    r.item(`캡처가 계약의 화면×필수 상태를 모두 덮음 ${count(missing)}`, [
      ...missing.map((k) => `${k}: 캡처 없음${tag(k)}${isOverlayKey.has(k) ? " — routes.json overlays 에 옮기고 다시 capture" : ""}`),
      ...extra.map((k) => `${k}: 계약의 필수 상태${k.split(".").length > 2 ? "의 겹침 화면" : ""}이 아님`),
      ...dup.map((k) => `${k}: 두 번 찍힘`),
    ]);
  }

  // ── review.json ──
  const rv = readJson(PATHS.review);
  const LABELS = [
    "review.json 의 captureHash = 캡처 해시",
    "모든 화면×필수 상태가 검수됨 (reviewed)",
    `모든 차원 ${PASS_SCORE}점 이상 · 점수마다 근거`,
    "지적마다 근거 태그",
    "llm-inferred 단독 지적은 Critical/Major 아님",
    "미해결 Critical/Major 0 · verdict 일치",
  ];
  if (rv.error && !exists(PATHS.review)) {
    r.wait("review.json", `${rv.error} — ux-auditor(/audit) final 모드 전`);
    for (const l of LABELS) r.wait(l, "review.json 없음");
    return;
  }
  if (rv.error) {
    r.item("review.json", rv.error);
    for (const l of LABELS) r.blocked(l, "review.json 을 읽을 수 없음");
    return;
  }
  const review = rv.data;

  r.item(
    LABELS[0],
    !nonEmpty(review.captureHash)
      ? ["captureHash 없음"]
      : idx.data?.codeHash && review.captureHash !== idx.data.codeHash
        ? [`검수 ${shortHash(review.captureHash)} ≠ 캡처 ${shortHash(idx.data.codeHash)} — 지금 캡처로 다시 검수`]
        : [],
  );

  if (!cells && !exists(PATHS.screens)) r.wait(LABELS[1], cErr);
  else if (!cells) r.blocked(LABELS[1], cErr);
  else if (!Array.isArray(review.reviewed)) r.item(LABELS[1], "reviewed 배열 없음");
  else {
    const { missing, extra, dup } = compareKeys([...cellKeys, ...overlayKeys], review.reviewed);
    r.item(`${LABELS[1]} ${count(missing)}`, [
      ...missing.map((k) => `${k}: 검수 안 됨${tag(k)}`),
      ...extra.map((k) => `${k}: 계약의 필수 상태${String(k).split(".").length > 2 ? "의 겹침 화면" : ""}이 아님`),
      ...dup.map((k) => `${k}: 두 번 적힘`),
    ]);
  }

  const se = [];
  const scoreLine = [];
  for (const d of DIMENSIONS) {
    const s = review.scores?.[d];
    const name = `${DIM_KO[d]}(${d})`;
    if (!s || !Number.isInteger(s.score) || s.score < 1 || s.score > 5) {
      se.push(`${name}: 점수 없음 — 1~5 정수`);
      continue;
    }
    scoreLine.push(`${DIM_KO[d]} ${s.score}`);
    if (s.score < PASS_SCORE) se.push(`${name}: ${s.score}점 — ${PASS_SCORE}점 이상 필요`);
    const ev = Array.isArray(s.evidence) ? s.evidence : [];
    if (!ev.length) se.push(`${name}: 근거(evidence) 없음 — {at · where · observation} 1개 이상`);
    for (const [i, e] of ev.entries()) {
      if (!nonEmpty(e?.at) || !nonEmpty(e?.where) || !nonEmpty(e?.observation))
        se.push(`${name}: evidence[${i}] 에 at · where · observation 중 빈 칸`);
      else if (cells && !keys.has(e.at)) se.push(`${name}: evidence[${i}].at "${e.at}" 는 계약의 화면×필수 상태(·겹침 화면)가 아님`);
    }
  }
  r.item(`${LABELS[2]}${scoreLine.length ? ` (${scoreLine.join(" · ")})` : ""}`, se);

  const findings = Array.isArray(review.findings) ? review.findings : null;
  const apps = isDir(PATHS.raw) ? new Set(rawImages().images.map((i) => i.app)) : new Set();
  const lawTags = uxLawTags();
  const te = [];
  const le = [];
  const open = [];
  if (!findings) te.push("findings 배열 없음 (지적이 없으면 [])");
  else
    for (const [i, f] of findings.entries()) {
      const at = nonEmpty(f?.id) ? f.id : `findings[${i}]`;
      const tags = Array.isArray(f?.tags) ? f.tags.map((t) => String(t).trim()).filter(Boolean) : [];
      if (!nonEmpty(f?.id)) te.push(`${at}: id 없음`);
      if (!SEVERITIES.includes(f?.severity)) te.push(`${at}: severity "${f?.severity}" — ${SEVERITIES.join(" | ")}`);
      if (!["open", "resolved"].includes(f?.status)) te.push(`${at}: status "${f?.status}" — open | resolved`);
      if (!DIMENSIONS.includes(f?.dimension)) te.push(`${at}: dimension "${f?.dimension}" — ${DIMENSIONS.join(" | ")}`);
      if (cells && !keys.has(f?.at)) te.push(`${at}: at "${f?.at}" 는 계약의 화면×필수 상태(·겹침 화면)가 아님`);
      if (!tags.length) te.push(`${at}: 근거 태그 없음`);
      for (const t of tags) {
        if (!TAG.test(t)) te.push(`${at}: 태그 "${t}" — pyramid-N · usability:항목 · law:법칙 · writing:원칙N · ui-detail:룰ID · ref:앱 · prd · llm-inferred`);
        else if (t.startsWith("ref:") && apps.size && !apps.has(t.slice(4)))
          te.push(`${at}: ${t} — raw 파일명에 없는 앱`);
        else if (t.startsWith("law:") && lawTags && !lawTags.has(t.slice(4)))
          te.push(`${at}: ${t} — guides/ux-laws.md 에 없는 법칙 태그 (띄어쓰기 없이 · 예: law:힉스)`);
      }
      if (tags.length && tags.every((t) => t === "llm-inferred") && ["Critical", "Major"].includes(f?.severity))
        le.push(`${at}: llm-inferred 단독인데 ${f.severity} — Minor 로 내리거나 다른 근거 태그를 더한다`);
      if (f?.status !== "resolved" && ["Critical", "Major"].includes(f?.severity)) open.push(`${at}: 미해결 ${f.severity} (${f.at})`);
    }
  r.item(`${LABELS[3]} (${findings?.length ?? 0}건)`, te);
  r.item(LABELS[4], le);

  const pass = !se.length && !open.length;
  const ve = [...open];
  if (!["PASS", "FAIL"].includes(review.verdict)) ve.push(`verdict "${review.verdict}" — PASS | FAIL`);
  else if ((review.verdict === "PASS") !== pass)
    ve.push(`verdict ${review.verdict} 인데 기준으로는 ${pass ? "PASS" : "FAIL"} — review.json 을 판정 기준에 맞춘다`);
  r.item(LABELS[5], ve);
});
