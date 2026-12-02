/**
 * scripts/lib/code-hash.mjs — 화면에 영향을 주는 파일의 코드 해시.
 *
 * 해시 계산은 이 파일 한 곳에만 둔다. capture(캡처 목록에 기록) · check-review(현재 해시와 대조) ·
 * code-hash CLI(ux-auditor 가 부름) · check-phase 가 모두 이 코드를 부른다 (갈라지면 멀쩡한 캡처가 "옛것"이 된다).
 *
 * 대상 (CODE_HASH_SOURCES):
 *   src/ 아래 전부 — src/preview/(대표 2안 · 버리는 코드) 제외
 *   public/ 아래 전부 (정적 파일 · msw 워커)
 *   루트 파일: index.html · package.json · vite.config.* (있는 것만)
 *   design/03-rules/content.json (앱이 직접 import) · design/config.json (캡처 화면 크기)
 *   design/04-build/routes.json (무엇을 어떤 주소로 찍는지)
 * 시안 해시 (computePreviewHash): src/preview/ 아래 전부 + design/config.json (캡처 화면 크기) — P3 시안 캡처 · 시안 검수가 쓴다
 * 방식: 대상 파일을 경로(프로젝트 루트 기준, / 구분) 순으로 정렬해, 파일마다
 *       `경로` + "\n" + 내용(바이트 그대로) + "\n" 을 이어 SHA-256 → "sha256:<hex>"  (approvals.mjs 와 같은 방식)
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { abs, exists, listFiles, walkFiles } from "./files.mjs";

export const CODE_HASH_SOURCES = {
  dirs: ["src", "public"],
  exclude: ["src/preview"],
  rootFiles: /^(index\.html|package\.json|vite\.config\.(ts|mts|js|mjs))$/,
  files: ["design/03-rules/content.json", "design/config.json", "design/04-build/routes.json"],
};

const skip = (rel) =>
  CODE_HASH_SOURCES.exclude.some((x) => rel === x || rel.startsWith(x + "/")) ||
  /(^|\/)(node_modules|\.DS_Store|Thumbs\.db)$/.test(rel);

/** 해시 대상 파일 목록 (정렬) */
export function codeHashFiles() {
  const files = [
    ...CODE_HASH_SOURCES.dirs.flatMap((d) => walkFiles(d, skip)),
    ...listFiles(".").filter((f) => CODE_HASH_SOURCES.rootFiles.test(f)),
    ...CODE_HASH_SOURCES.files.filter(exists),
  ];
  return [...new Set(files)].sort();
}

/** 파일 목록 → "sha256:…" (위 방식) */
function hashFiles(files) {
  const h = createHash("sha256");
  for (const f of files) {
    h.update(f + "\n");
    h.update(readFileSync(abs(f)));
    h.update("\n");
  }
  return "sha256:" + h.digest("hex");
}

/** → { hash: "sha256:…", files: [경로] } */
export function computeCodeHash() {
  const files = codeHashFiles();
  return { hash: hashFiles(files), files };
}

export const PREVIEW_DIR = "src/preview";

/** 시안 해시 대상 파일 목록 (정렬) — src/preview/ 전부 + design/config.json */
export function previewHashFiles() {
  const junk = (rel) => /(^|\/)(node_modules|\.DS_Store|Thumbs\.db)$/.test(rel);
  return [...new Set([...walkFiles(PREVIEW_DIR, junk), ...["design/config.json"].filter(exists)])].sort();
}

/** → { hash: "sha256:…", files: [경로] } */
export function computePreviewHash() {
  const files = previewHashFiles();
  return { hash: hashFiles(files), files };
}

export const shortHash = (h) => (typeof h === "string" ? h.slice(0, 19) + "…" : String(h));
