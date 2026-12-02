/**
 * scripts/lib/approvals.mjs — 사람 승인 기록(design/approvals.json)과 artifactsHash.
 *
 * artifactsHash 계산은 이 파일 한 곳에만 둔다. /approve 스킬과 게이트 스크립트가 모두 이 코드를 부른다
 * (두 곳에 쓰면 갈라져 승인이 이유 없이 무효가 된다 — DECISIONS S5-04).
 *
 * 방식: 게이트의 산출물 파일을 GATE_ARTIFACTS 순서대로, 파일마다
 *       `경로(프로젝트 루트 기준, / 구분)` + "\n" + 내용(바이트 그대로) + "\n" 을 이어 SHA-256 → "sha256:<hex>"
 *
 * 승인 기록에는 artifactsHash 와 함께 파일별 해시(files)와 content.json 키별 값 해시(contentKeys)를 남긴다.
 * 승인 뒤 산출물이 바뀌어 FAIL 일 때 바뀐 파일 목록과 변경 종류(content.json 은 "키 추가만" / "기존 값 변경")를
 * 판정에 함께 보여 주는 데 쓴다 (판정 자체는 artifactsHash 로만 한다).
 *
 * CLI (프로젝트 루트에서):
 *   node <플러그인>/scripts/lib/approvals.mjs hash G3
 *     → 표준 출력에 "sha256:…" 한 줄 · exit 0. 산출물이 하나라도 없으면 빠진 파일을 알리고 exit 1.
 *   node <플러그인>/scripts/lib/approvals.mjs record G3 [메모…]
 *     → design/approvals.json 끝에 { gate, approvedAt, note, artifactsHash, files, contentKeys? } 를 더하고 해시를 출력 · exit 0.
 *       산출물이 없거나 approvals.json 을 읽을 수 없으면 쓰지 않고 exit 1.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abs, exists, readJson } from "./files.mjs";
import { localIso } from "./report.mjs";

export const APPROVALS_PATH = "design/approvals.json";

/** 게이트별 해시 대상 산출물 (이 순서) */
export const GATE_ARTIFACTS = {
  G2: [
    "design/02-structure/screens.json",
    "design/02-structure/flows.md",
    "design/02-structure/ux-precheck.md",
  ],
  G3: [
    "design/03-rules/direction.md",
    "design/03-rules/design-rules.md",
    "design/03-rules/seed-map.json",
    "design/03-rules/custom-registry.json",
    "design/03-rules/visual-spec.json",
    "design/03-rules/content.json",
  ],
  G5: ["design/05-review/review.json", "design/04-build/captures/index.json"],
};

/** 파일 목록의 해시 → { hash } | { missing: [경로] } */
export function computeArtifactsHash(files) {
  const missing = files.filter((f) => !exists(f));
  if (missing.length) return { missing };
  const h = createHash("sha256");
  for (const f of files) {
    h.update(f + "\n");
    h.update(readFileSync(abs(f)));
    h.update("\n");
  }
  return { hash: "sha256:" + h.digest("hex") };
}

const CONTENT_JSON = "design/03-rules/content.json";

const fileHash = (f) => "sha256:" + createHash("sha256").update(readFileSync(abs(f))).digest("hex");
const valueHash = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);

/** content.json → { "screens/gym-list/default/title": 값 해시 } (끝 값마다 · 배열은 통째로) | null (읽을 수 없음) */
export function contentKeys() {
  const { data, error } = readJson(CONTENT_JSON);
  if (error) return null;
  const out = {};
  const walk = (v, p) => {
    if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length)
      for (const [k, x] of Object.entries(v)) walk(x, p ? `${p}/${k}` : k);
    else out[p] = valueHash(v);
  };
  walk(data, "");
  return out;
}

/** 승인 기록에 남길 값 → { artifactsHash, files, contentKeys? } | { missing } */
export function gateSnapshot(gate) {
  const files = GATE_ARTIFACTS[gate];
  if (!files) throw new Error(`알 수 없는 게이트: ${gate}`);
  const cur = computeArtifactsHash(files);
  if (cur.missing) return cur;
  const snap = { artifactsHash: cur.hash, files: Object.fromEntries(files.map((f) => [f, fileHash(f)])) };
  if (files.includes(CONTENT_JSON)) {
    const keys = contentKeys();
    if (keys) snap.contentKeys = keys;
  }
  return snap;
}

const listKeys = (keys, n = 5) => keys.slice(0, n).join(", ") + (keys.length > n ? ` 외 ${keys.length - n}개` : "");

/** content.json 변경 종류 — 키 추가만 · 기존 값 변경 · 키 삭제 */
function contentChangeKind(before) {
  if (!before || typeof before !== "object") return "내용 변경 (승인 기록에 키별 해시 없음 — 키 추가만인지 알 수 없음)";
  const now = contentKeys();
  if (!now) return "내용 변경 (JSON 을 읽을 수 없음)";
  const added = Object.keys(now).filter((k) => !(k in before));
  const removed = Object.keys(before).filter((k) => !(k in now));
  const changed = Object.keys(now).filter((k) => k in before && before[k] !== now[k]);
  if (!changed.length && !removed.length)
    return added.length ? `키 추가만 ${added.length}개 (${listKeys(added)})` : "형식만 변경 (키 · 값 같음 — 공백 · 순서)";
  const parts = [];
  if (changed.length) parts.push(`기존 값 변경 ${changed.length}개 (${listKeys(changed)})`);
  if (removed.length) parts.push(`키 삭제 ${removed.length}개 (${listKeys(removed)})`);
  if (added.length) parts.push(`키 추가 ${added.length}개 (${listKeys(added)})`);
  return parts.join(" · ");
}

/** 승인 기록과 현재 산출물을 파일별로 비교 → 판정에 덧붙일 줄들 ("바뀐 파일: 경로 — 변경 종류") */
export function describeChanges(gate, record) {
  if (!record?.files || typeof record.files !== "object")
    return ["바뀐 파일: 알 수 없음 — 이 승인 기록에 파일별 해시(files)가 없음 (예전 /approve · 다시 승인하면 다음부터 보임)"];
  const lines = [];
  for (const f of GATE_ARTIFACTS[gate]) {
    if (!exists(f)) lines.push(`바뀐 파일: ${f} — 없어짐`);
    else if (record.files[f] === undefined) lines.push(`바뀐 파일: ${f} — 승인 기록에 없던 파일`);
    else if (record.files[f] !== fileHash(f))
      lines.push(`바뀐 파일: ${f} — ${f === CONTENT_JSON ? contentChangeKind(record.contentKeys) : "내용 변경"}`);
  }
  return lines.length ? lines : ["바뀐 파일: 없음 — 파일별 해시는 같음 (해시 대상 목록 · 방식이 바뀐 것)"];
}

export function gateHash(gate) {
  const files = GATE_ARTIFACTS[gate];
  if (!files) throw new Error(`알 수 없는 게이트: ${gate}`);
  return computeArtifactsHash(files);
}

/**
 * approvals.json 에서 그 게이트의 마지막 기록 (다시 승인하면 새 항목이 쌓이므로 마지막이 유효)
 * → { record } | { error, wait? } — wait: true 는 아직 승인하지 않은 것 (파일 없음 · 그 게이트 기록 없음) = 대기
 */
export function latestApproval(gate) {
  if (!exists(APPROVALS_PATH)) return { error: `${APPROVALS_PATH} 없음 — ${gate} 승인 전 (/approve ${gate})`, wait: true };
  const { data, error } = readJson(APPROVALS_PATH);
  if (error) return { error };
  if (!data || !Array.isArray(data.approvals)) return { error: `${APPROVALS_PATH}: approvals 배열 없음` };
  const list = data.approvals.filter((a) => a && a.gate === gate);
  if (!list.length) return { error: `${gate} 승인 기록 없음 — /approve ${gate} 먼저`, wait: true };
  return { record: list[list.length - 1] };
}

/**
 * 앞 단계 승인 확인을 리포트 항목 두 개로 더한다:
 *   1) 기록이 있다 (아직 승인 전이면 대기)  2) 기록의 artifactsHash = 현재 산출물 해시
 */
export function checkApproval(report, gate) {
  const { record, error, wait } = latestApproval(gate);
  const label = `${gate} 승인 기록 (${APPROVALS_PATH})`;
  if (wait) {
    report.wait(label, error);
    report.wait(`${gate} 승인 뒤 산출물 변경 없음`, `${gate} 승인 기록 없음`);
    return false;
  }
  if (!report.item(label, error ? [error] : [])) {
    report.blocked(`${gate} 승인 뒤 산출물 변경 없음`, `${gate} 승인 기록을 읽을 수 없음`);
    return false;
  }
  const cur = gateHash(gate);
  const errors = [];
  if (cur.missing) errors.push(`${gate} 산출물 없음: ${cur.missing.join(", ")}`);
  else if (record.artifactsHash !== cur.hash)
    errors.push(
      `승인 뒤 ${gate} 산출물이 바뀜 (기록 ${short(record.artifactsHash)} · 현재 ${short(cur.hash)}) — 다시 /approve ${gate}`,
      ...describeChanges(gate, record),
    );
  return report.item(`${gate} 승인 뒤 산출물 변경 없음 (artifactsHash)`, errors);
}

const short = (h) => (typeof h === "string" ? h.slice(0, 19) + "…" : String(h));

// ── CLI ────────────────────────────────────────────────────
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const [cmd, gateArg, ...noteParts] = process.argv.slice(2);
  const gate = (gateArg || "").toUpperCase();
  if (!["hash", "record"].includes(cmd) || !GATE_ARTIFACTS[gate]) {
    console.error("사용법: node scripts/lib/approvals.mjs hash <G2|G3|G5>");
    console.error("        node scripts/lib/approvals.mjs record <G2|G3|G5> [메모]");
    process.exit(1);
  }
  const r = gateSnapshot(gate);
  if (r.missing) {
    console.error(`${gate} 산출물 없음: ${r.missing.join(", ")}`);
    process.exit(1);
  }
  if (cmd === "record") {
    let doc = { approvals: [] };
    if (exists(APPROVALS_PATH)) {
      const { data, error } = readJson(APPROVALS_PATH);
      if (error || !data || !Array.isArray(data.approvals)) {
        console.error(`${APPROVALS_PATH} 를 읽을 수 없음 — 기록하지 않음 (${error || "approvals 배열 없음"})`);
        process.exit(1);
      }
      doc = data;
    }
    doc.approvals.push({ gate, approvedAt: localIso(), note: noteParts.join(" "), ...r });
    writeFileSync(abs(APPROVALS_PATH), JSON.stringify(doc, null, 2) + "\n");
  }
  console.log(r.artifactsHash);
}
