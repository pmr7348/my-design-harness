/**
 * scripts/lib/report.mjs — 게이트 스크립트 공통 결과 출력 · 결과 파일 기록.
 *
 * 항목마다 한 줄 (✓ 통과 · ✗ 실패 · ⏳ 대기 · ⏸ 보류 · ? 확인 불가), 실패 항목은 아래에 이유를 들여 쓴다.
 * 마지막 판정 줄은 "N/M 통과[ · 대기 K][ · 보류 K][ · 확인 불가 K건] — PASS|FAIL|WAIT".
 *
 * 판정 (exit code):
 *   PASS 0 — 판정 항목이 모두 통과
 *   FAIL 1 — 내용 오류가 하나라도 있음 (스크립트 자체 오류도 1). 대기가 섞여 있어도 FAIL 이 먼저
 *   WAIT 2 — 실패는 없고, 선행 산출물(앞 단계 · 다른 역할이 만들 파일 · 사람 승인)이 아직 없어 판정하지 못한 항목이 있음
 * 항목 종류:
 *   대기(wait) ⏳ — 읽을 파일·기록이 아직 없음 = 만들 차례가 아님. M 에 들어가고 WAIT 를 낸다 (통과 아님)
 *   보류(pending) ⏸ — 이 모드에서는 판정하지 않는 항목 (예: check-rules --draft 의 사용자 선택). M 에 넣지 않는다
 *   확인 불가(unverified) ? — 대조할 정보가 없는 것 (FAIL 아님). M 에 넣지 않는다
 *
 * 결과 파일: 실행할 때마다 프로젝트 루트의 design/gate-results/ 에 남긴다 (RESULTS_DIR).
 *   {스크립트}.json — 마지막 실행 결과 (덮어씀) · log.jsonl — 실행마다 한 줄씩 쌓음
 *   { script, gate, verdict, exitCode, passed, total, failed: [{ label, errors }], waiting: [{ label, reason }],
 *     held: [{ label, reason }], unverified, at }
 *   판정은 이 파일로 한다 — 출력을 파이프(| tail 등)로 자르면 exit code 가 가려진다.
 *
 *   const r = createReport("check-contract", "G2");
 *   r.item("screens.json 형식", errors);   // errors: 빈 배열이면 ✓
 *   r.wait("ux-precheck.md", "없음 — ux-auditor 사전 점검(/audit) 전");
 *   r.finish();                             // 출력 · 결과 파일 후 process.exit
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export const RESULTS_DIR = "design/gate-results";
export const EXIT = { PASS: 0, FAIL: 1, WAIT: 2 };

/** 스크립트 이름 → 결과 파일 이름 ("check-rules --draft" → "check-rules--draft") */
export const resultFile = (script) => `${RESULTS_DIR}/${script.replace(/\s+/g, "").replace(/[^A-Za-z0-9._-]/g, "-")}.json`;

/** 지금 시각 — 로컬 시간대 오프셋을 붙인 ISO (예: 2026-09-27T14:05:00+09:00) */
export function localIso(d = new Date()) {
  const off = -d.getTimezoneOffset();
  const pad = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const local = new Date(d.getTime() + off * 60000).toISOString().slice(0, 19);
  return `${local}${off >= 0 ? "+" : "-"}${pad(off / 60)}:${pad(off % 60)}`;
}

/** 결과를 파일로 남긴다 → 쓴 경로 | null (쓰지 못하면 stderr 에 알린다 · 판정은 바꾸지 않는다) */
export function writeResult(result) {
  const rel = resultFile(result.script);
  try {
    mkdirSync(path.resolve(process.cwd(), RESULTS_DIR), { recursive: true });
    writeFileSync(path.resolve(process.cwd(), rel), JSON.stringify(result, null, 2) + "\n");
    appendFileSync(path.resolve(process.cwd(), RESULTS_DIR, "log.jsonl"), JSON.stringify(result) + "\n");
    return rel;
  } catch (e) {
    console.error(`결과 파일을 쓰지 못함 (${rel}): ${e.message}`);
    return null;
  }
}

export function createReport(script, gate, { record = true } = {}) {
  const items = [];

  return {
    /** errors 가 비었으면 통과. 문자열 하나도 받는다 */
    item(label, errors = []) {
      const list = (Array.isArray(errors) ? errors : [errors]).filter(Boolean);
      items.push({ label, errors: list });
      return list.length === 0;
    },

    /** 선행 산출물이 아직 없어 판정할 수 없는 항목 — 실패는 아니지만 통과도 아니다 (WAIT) */
    wait(label, reason) {
      items.push({ label, errors: [], wait: reason });
      return false;
    },

    /** 이 모드에서는 판정하지 않는 항목 (예: 사용자 선택 전 --draft) — 통과도 실패도 아니다 */
    pending(label, reason) {
      items.push({ label, errors: [], pending: reason });
      return true;
    },

    /** 대조할 정보가 없어 판정하지 않는 것들 — 통과도 실패도 아니다. 빈 목록이면 적지 않는다 */
    unverified(label, lines = []) {
      if (lines.length) items.push({ label, errors: [], unverified: lines });
      return true;
    },

    /** 앞 항목이 FAIL 이라 검사할 수 없을 때 — 실패로 센다 */
    blocked(label, reason) {
      items.push({ label, errors: [`검사할 수 없음 — ${reason}`] });
      return false;
    },

    get passed() {
      return items.every((i) => i.errors.length === 0 && !i.wait);
    },

    finish() {
      const lines = [`${script} (${gate})`];
      for (const { label, errors, pending, unverified, wait } of items) {
        if (wait) {
          lines.push(`  ⏳ ${label} — 대기: ${wait}`);
          continue;
        }
        if (pending) {
          lines.push(`  ⏸ ${label} — 보류 (${pending})`);
          continue;
        }
        if (unverified) {
          lines.push(`  ? ${label} — 확인 불가 ${unverified.length}건`);
          for (const u of unverified) lines.push(`      · ${u}`);
          continue;
        }
        lines.push(`  ${errors.length ? "✗" : "✓"} ${label}`);
        for (const e of errors) lines.push(`      - ${e}`);
      }
      const judged = items.filter((i) => !i.pending && !i.unverified);
      const failed = judged.filter((i) => i.errors.length);
      const waiting = judged.filter((i) => i.wait);
      const held = items.filter((i) => i.pending);
      const unv = items.reduce((n, i) => n + (i.unverified?.length || 0), 0);
      const ok = judged.length - failed.length - waiting.length;
      const verdict = failed.length ? "FAIL" : waiting.length ? "WAIT" : "PASS";
      lines.push(
        `${ok}/${judged.length} 통과${waiting.length ? ` · 대기 ${waiting.length}` : ""}${held.length ? ` · 보류 ${held.length}` : ""}${unv ? ` · 확인 불가 ${unv}건` : ""} — ${verdict}`,
      );
      if (record) {
        const rel = writeResult({
          script,
          gate,
          verdict,
          exitCode: EXIT[verdict],
          passed: ok,
          total: judged.length,
          failed: failed.map(({ label, errors }) => ({ label, errors })),
          waiting: waiting.map(({ label, wait }) => ({ label, reason: wait })),
          held: held.map(({ label, pending }) => ({ label, reason: pending })),
          unverified: unv,
          at: localIso(),
        });
        if (rel) lines.push(`결과 파일: ${rel}`);
      }
      console.log(lines.join("\n"));
      process.exit(EXIT[verdict]);
    },
  };
}

/** 스크립트 본문을 감싸 예외도 FAIL(exit 1)로 끝낸다 */
export function runGate(script, gate, body) {
  const r = createReport(script, gate);
  try {
    body(r);
  } catch (e) {
    r.item("스크립트 실행", `오류: ${e.message}`);
  }
  r.finish();
}
