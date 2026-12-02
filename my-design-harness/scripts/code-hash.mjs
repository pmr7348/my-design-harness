#!/usr/bin/env node
/**
 * code-hash — 현재 코드 해시 (capture 가 captures/index.json 에 쓰는 것과 같은 계산 · lib/code-hash.mjs).
 *
 *   node scripts/code-hash.mjs              → 표준 출력에 "sha256:…" 한 줄 · exit 0
 *   node scripts/code-hash.mjs --preview    → 시안 해시 (capture --preview 가 preview/index.json 에 쓰는 것과 같은 계산)
 *   node scripts/code-hash.mjs --files      → 해시 대상 파일 목록도 함께 출력 (--preview 와 함께 써도 된다)
 *
 * 해시 대상 폴더(src/ · --preview 면 src/preview/)가 없으면 알리고 exit 1.
 */
import { isDir } from "./lib/files.mjs";
import { PREVIEW_DIR, computeCodeHash, computePreviewHash } from "./lib/code-hash.mjs";

const PREVIEW = process.argv.includes("--preview");
const dir = PREVIEW ? PREVIEW_DIR : "src";
if (!isDir(dir)) {
  console.error(PREVIEW ? `${dir}/ 없음 — rules-builder(/rules) 가 대표 2안을 먼저 만든다` : "src/ 없음 — 프로젝트 루트에서 실행하세요 (/init · /build 먼저)");
  process.exit(1);
}
const { hash, files } = PREVIEW ? computePreviewHash() : computeCodeHash();
console.log(hash);
if (process.argv.includes("--files")) for (const f of files) console.log(`  ${f}`);
