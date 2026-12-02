/**
 * tests/helpers.mjs — 정답 프로젝트(tests/fixtures/project)를 임시 폴더에 복사하고,
 * 결함을 하나 넣은 뒤 게이트 스크립트를 그 폴더(= 프로젝트 루트)에서 자식 프로세스로 돌린다.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copyDir } from "../scripts/lib/files.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE = path.join(ROOT, "tests/fixtures/project");
const SEED = path.join(ROOT, "tests/fixtures/seed-packages");

const KIT = path.join(ROOT, "tests/.cache/eslint-kit");
/** 템플릿 ESLint 설정이 쓰는 패키지 (scaffold 의 DEV_DEPENDENCIES 와 같은 메이저) */
const KIT_PACKAGES = ["eslint@^9", "typescript-eslint@^8", "eslint-plugin-react@^7", "typescript@~6.0"];

/**
 * 실제 ESLint 묶음 (tests/.cache/eslint-kit/node_modules) — 처음 한 번 npm 에서 설치해 둔다.
 * 설치할 수 없으면(오프라인 등) null → ESLint 가 필요한 테스트는 건너뛴다.
 */
export function eslintKit() {
  const nm = path.join(KIT, "node_modules");
  if (existsSync(path.join(nm, "eslint-plugin-react")) && existsSync(path.join(nm, "typescript-eslint"))) return nm;
  mkdirSync(KIT, { recursive: true });
  writeFileSync(path.join(KIT, "package.json"), JSON.stringify({ name: "eslint-kit", private: true, type: "module" }));
  const r = spawnSync("npm", ["install", "--no-audit", "--no-fund", "--silent", ...KIT_PACKAGES], {
    cwd: KIT,
    encoding: "utf-8",
    shell: process.platform === "win32",
  });
  return r.status === 0 && existsSync(path.join(nm, "eslint")) ? nm : null;
}

const made = [];
const links = []; // junction 은 폴더 삭제 전에 먼저 끊는다 (공유 ESLint 묶음을 지우지 않게)
process.on("exit", () => {
  for (const l of links) {
    try {
      unlinkSync(l);
    } catch {}
  }
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

/** 겹침 화면 예시 (screens.json 필수 상태의 overlays) — 화면.상태 → 목록 */
export const OVERLAYS = {
  "gym-list.default": [
    { id: "date-sheet", kind: "sheet", open: { steps: [{ click: "date-chip" }], waitFor: "date-sheet" } },
  ],
  "gym-detail.default": [
    { id: "book-toast", kind: "toast", open: { steps: [{ click: "time-chip-1" }, { click: "book-button" }], waitFor: "book-toast" } },
    {
      id: "leave-confirm",
      kind: "dialog",
      open: { steps: [{ fill: "memo-input", value: "메모" }, { click: "back-button" }], waitFor: "leave-dialog" },
    },
  ],
};

export function project() {
  const dir = mkdtempSync(path.join(tmpdir(), "mdh-test-"));
  made.push(dir);
  copyDir(FIXTURE, dir);
  copyDir(path.join(SEED, "react"), path.join(dir, "node_modules/@seed-design/react"));
  copyDir(path.join(SEED, "css"), path.join(dir, "node_modules/@seed-design/css"));
  copyFileSync(path.join(ROOT, "template/eslint.config.js"), path.join(dir, "eslint.config.js"));
  const p = (rel) => path.join(dir, rel);

  const api = {
    dir,
    read: (rel) => readFileSync(p(rel), "utf-8"),
    write: (rel, text) => writeFileSync(p(rel), text),
    edit: (rel, fn) => api.write(rel, fn(api.read(rel))),
    editJson: (rel, fn) => {
      const data = JSON.parse(api.read(rel));
      const out = fn(data);
      api.write(rel, JSON.stringify(out === undefined ? data : out, null, 2));
    },
    remove: (rel) => rmSync(p(rel), { recursive: true, force: true }),
    exists: (rel) => existsSync(p(rel)),

    /** ESLint 묶음을 이 프로젝트의 node_modules 에 연결 (junction) → 연결했으면 true */
    linkEslint() {
      const nm = eslintKit();
      if (!nm) return false;
      for (const e of readdirSync(nm)) {
        if (e.startsWith(".")) continue;
        const to = p(`node_modules/${e}`);
        if (existsSync(to)) continue;
        symlinkSync(path.join(nm, e), to, "junction");
        links.push(to);
      }
      return true;
    },

    /** G2 승인 → design-rules.md confirmed → G3 승인 (/approve G3 과 같은 순서) */
    approveThroughG3() {
      api.approve("G2");
      api.edit("design/03-rules/design-rules.md", (t) => t.replace("status: draft", "status: confirmed"));
      api.approve("G3");
    },

    /** screens.json(과 routes=true 면 routes.json)의 필수 상태에 겹침 화면(OVERLAYS)을 넣는다 — 승인 전에 부른다 */
    addOverlays({ routes = true } = {}) {
      api.editJson("design/02-structure/screens.json", (d) => {
        for (const [key, list] of Object.entries(OVERLAYS)) {
          const [sid, st] = key.split(".");
          d.screens.find((s) => s.id === sid).states.find((x) => x.id === st).overlays = structuredClone(list);
        }
      });
      if (routes)
        api.editJson("design/04-build/routes.json", (d) => {
          for (const rt of d.routes) if (OVERLAYS[`${rt.screen}.${rt.state}`]) rt.overlays = structuredClone(OVERLAYS[`${rt.screen}.${rt.state}`]);
        });
    },

    /** capture 결과를 흉내 낸다: routes.json 의 칸(과 겹침 화면)마다 빈 png + index.json(현재 코드 해시) → 해시 */
    captured() {
      const hash = api.run("code-hash.mjs").out.trim();
      assert.match(hash, /^sha256:[0-9a-f]{64}$/, hash);
      const { routes } = JSON.parse(api.read("design/04-build/routes.json"));
      mkdirSync(p("design/04-build/captures"), { recursive: true });
      const captures = routes.flatMap((rt) => {
        const file = `design/04-build/captures/${rt.screen}--${rt.state}.png`;
        writeFileSync(p(file), "png");
        const viewport = rt.viewport ?? "mobile";
        const overlays = (rt.overlays ?? []).map((o) => {
          const oFile = `design/04-build/captures/${rt.screen}--${rt.state}--${o.id}.png`;
          writeFileSync(p(oFile), "png");
          return { screen: rt.screen, state: rt.state, overlay: o.id, kind: o.kind, url: rt.url, file: oFile, viewport };
        });
        return [{ screen: rt.screen, state: rt.state, url: rt.url, file, viewport }, ...overlays];
      });
      const index = { codeHash: hash, capturedAt: "2026-09-27T00:00:00Z", viewports: { mobile: { width: 390, height: 844 } }, baseUrl: "http://localhost:5301", captures };
      api.write("design/04-build/captures/index.json", JSON.stringify(index, null, 2));
      return hash;
    },

    /** G3 승인 → 캡처 → 그 캡처 해시로 검수 (review.json) */
    reviewed() {
      api.approveThroughG3();
      const hash = api.captured();
      api.editJson("design/05-review/review.json", (d) => {
        d.captureHash = hash;
        d.currentHash = hash;
      });
      return hash;
    },

    /** node <플러그인>/scripts/<script> 를 프로젝트 루트에서 실행 */
    run(script, args = []) {
      const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", script), ...args], {
        cwd: dir,
        encoding: "utf-8",
      });
      return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
    },

    /** /approve 와 같은 방식: 공통 모듈 CLI(record)가 해시 · 파일별 해시를 approvals.json 끝에 더한다 */
    approve(gate) {
      const h = api.run("lib/approvals.mjs", ["record", gate, "test"]);
      assert.equal(h.code, 0, h.out);
    },

    /** 예전 /approve 기록 (artifactsHash 만 · 파일별 해시 없음) */
    approveLegacy(gate) {
      const h = api.run("lib/approvals.mjs", ["hash", gate]);
      assert.equal(h.code, 0, h.out);
      api.editJson("design/approvals.json", (d) => {
        d.approvals.push({ gate, approvedAt: "2026-09-27T14:05:00+09:00", note: "test", artifactsHash: h.out.trim() });
      });
    },
  };
  return api;
}

export function assertPass(res) {
  assert.equal(res.code, 0, `PASS 여야 함:\n${res.out}`);
  const m = res.out.match(/(\d+)\/(\d+) 통과(?: · 보류 \d+)?(?: · 확인 불가 \d+건)? — PASS/);
  assert.ok(m && m[1] === m[2], `"N/N 통과 — PASS" 줄이 있어야 함:\n${res.out}`);
}

/** FAIL(exit 1) + 결함이 짚힌 줄(pattern)이 출력에 있어야 한다 */
export function assertFail(res, pattern) {
  assert.equal(res.code, 1, `FAIL 이어야 함:\n${res.out}`);
  assert.match(res.out, /\d+\/\d+ 통과(?: · 대기 \d+)?(?: · 보류 \d+)?(?: · 확인 불가 \d+건)? — FAIL/, res.out);
  if (pattern) assert.match(res.out, pattern, `결함이 출력에 짚혀야 함 (${pattern}):\n${res.out}`);
}

/** WAIT(exit 2) — ✗ 항목 없이 선행 산출물이 없는 ⏳ 항목만 + 대기 이유(pattern)가 ⏳ 줄에 있어야 한다 */
export function assertWait(res, pattern) {
  assert.equal(res.code, 2, `WAIT 이어야 함:\n${res.out}`);
  assert.match(res.out, /\d+\/\d+ 통과 · 대기 \d+(?: · 보류 \d+)?(?: · 확인 불가 \d+건)? — WAIT/, res.out);
  assert.doesNotMatch(res.out, /^ {2}✗ /m, `WAIT 에는 ✗ 항목이 없어야 함:\n${res.out}`);
  if (pattern) assert.match(res.out, new RegExp(`⏳ .*${pattern.source}`), `대기 이유가 ⏳ 줄에 있어야 함 (${pattern}):\n${res.out}`);
}
