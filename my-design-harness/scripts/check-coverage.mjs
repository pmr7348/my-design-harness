#!/usr/bin/env node
/**
 * check-coverage (G4) — 계약의 모든 화면×필수 상태에 주소(routes.json)와 msw 시나리오가 있는지.
 *
 *   node scripts/check-coverage.mjs
 *
 * - 앞 단계 (P4 입구): design/approvals.json 에 G3 기록 · artifactsHash = 현재 G3 산출물 해시
 *   · design-rules.md 머리 status: confirmed (DECISIONS S5-04 — confirmed 확인은 P4 입구에서)
 * - routes.json 형식: baseUrl · 줄마다 screen · state · url(/{screen}…?state={state}) · scenario("{screen}.{state}")
 * - routes.json 이 screens.json 의 화면×필수 상태와 정확히 같음 (빠짐 · 남음 · 중복 0)
 * - 줄마다 viewport(없으면 mobile)가 그 화면의 screens.json viewport(없으면 mobile)와 같음
 * - 겹침 화면(screens.json 필수 상태의 overlays)이 있으면: 그 상태 줄의 overlays 가 계약과 같음 (id · kind · 여는 방법)
 *   — capture 는 routes.json 만 읽으므로(코드 해시 대상) 여기 적힌 겹침 화면만 찍는다. 계약의 겹침 화면마다 캡처 지시가 있는지를 본다.
 *   찍혔는지는 capture(한 장이라도 못 찍으면 FAIL · index.json 안 씀) · check-review(캡처 · 검수 대조)가 본다.
 *   계약에도 routes.json 에도 겹침 화면이 없으면(옛 계약) 이 항목을 내지 않는다
 * - 읽을 파일(design-rules.md 확정 · routes.json · screens.json · scenarios.ts)이 아직 없으면 그 항목은 대기(WAIT) — 있는데 틀리면 FAIL
 * - 줄마다 src/mocks/scenarios.ts 의 `export const scenarios` 에 scenarios[screen][state] 가 있고
 *   값이 핸들러 배열 리터럴이며 비어 있지 않음
 */
import { runGate } from "./lib/report.mjs";
import { exists, readText } from "./lib/files.mjs";
import { PATHS, loadScreens, contractCells, loadRoutes, compareCells, compareKeys, rulesStatus, viewportName, contractOverlays, overlayKey, overlaySpec } from "./lib/project.mjs";
import { checkApproval } from "./lib/approvals.mjs";
import { objectKeys } from "./lib/source.mjs";

export const SCENARIOS = "src/mocks/scenarios.ts";

runGate("check-coverage", "G4", (r) => {
  checkApproval(r, "G3");
  const status = rulesStatus();
  const rulesLabel = "design-rules.md 확정 (status: confirmed)";
  if (status === "confirmed") r.item(rulesLabel);
  else if (!exists(PATHS.designRules)) r.wait(rulesLabel, `${PATHS.designRules} 없음 — rules-builder(/rules) 전`);
  else r.wait(rulesLabel, `status: ${status ?? "없음"} — 사용자가 /approve G3 로 확정해야 P4 를 시작한다`);

  const { data: contract, error: cErr } = loadScreens();
  const routes = loadRoutes();
  const LATER = ["routes.json 이 계약의 화면×필수 상태와 같음", "routes.json 화면 크기 = screens.json viewport", "화면×상태마다 msw 시나리오 (src/mocks/scenarios.ts)"];
  const notYet = [!exists(PATHS.routes) && `${PATHS.routes} 없음 — prototype-builder(/build) 전`, cErr && !exists(PATHS.screens) && `${PATHS.screens} 없음`].filter(Boolean);
  if (!exists(PATHS.routes)) r.wait("routes.json 형식", notYet[0]);
  else r.item(`routes.json 형식 (${routes.data?.routes?.length ?? 0}줄)`, routes.errors);
  if (notYet.length && !(cErr && exists(PATHS.screens)) && !(exists(PATHS.routes) && !routes.data?.routes)) {
    for (const l of LATER) r.wait(l, notYet.join(" · "));
    return;
  }

  if (cErr || !routes.data?.routes) {
    const why = cErr || "routes.json 을 읽을 수 없음";
    r.blocked("routes.json 이 계약의 화면×필수 상태와 같음", why);
    r.blocked("routes.json 화면 크기 = screens.json viewport", why);
    r.blocked("화면×상태마다 msw 시나리오 (src/mocks/scenarios.ts)", why);
    return;
  }

  const cells = contractCells(contract);
  const keys = routes.data.routes.map((rt) => `${rt?.screen}.${rt?.state}`);
  const { missing, extra, dup } = compareCells(cells, keys);
  const total = [...cells.values()].reduce((n, s) => n + s.size, 0);
  r.item(`routes.json 이 계약의 화면×필수 상태와 같음 (${total - missing.length}/${total}칸)`, [
    ...missing.map((k) => `${k}: 주소 없음`),
    ...extra.map((k) => `${k}: 계약의 필수 상태가 아님 (제외 상태·없는 상태는 적지 않음)`),
    ...dup.map((k) => `${k}: 두 번 적힘`),
  ]);

  const screenVp = new Map(contract.screens.filter((s) => typeof s?.id === "string").map((s) => [s.id, viewportName(s)]));
  const ve = [];
  for (const rt of routes.data.routes) {
    if (!screenVp.has(rt?.screen)) continue;
    const want = screenVp.get(rt.screen);
    const got = viewportName(rt);
    if (got !== want)
      ve.push(`${rt.screen}.${rt.state}: viewport "${got}"${rt.viewport === undefined ? " (없어서 기본값)" : ""} — screens.json 의 "${want}" 와 같아야 함`);
  }
  r.item("routes.json 화면 크기 = screens.json viewport", ve);

  // ── 겹침 화면 (선택) ──
  const want = contractOverlays(contract);
  const got = routes.data.routes.flatMap((rt) =>
    Array.isArray(rt?.overlays) ? rt.overlays.map((o) => ({ key: overlayKey(rt.screen, rt.state, o?.id), overlay: o })) : [],
  );
  if (want.length || got.length) {
    const { missing, extra, dup } = compareKeys(want.map((w) => w.key), got.map((g) => g.key));
    const oe = [
      ...missing.map((k) => `${k}: routes.json 에 없음 — 그 상태 줄의 overlays 에 screens.json 것을 그대로 옮긴다 (없으면 capture 가 찍지 않음)`),
      ...extra.map((k) => `${k}: 계약에 없는 겹침 화면`),
      ...dup.map((k) => `${k}: 두 번 적힘`),
    ];
    const byKey = new Map(got.map((g) => [g.key, g.overlay]));
    for (const w of want)
      if (byKey.has(w.key) && overlaySpec(byKey.get(w.key)) !== overlaySpec(w.overlay))
        oe.push(`${w.key}: kind · 여는 방법(open)이 screens.json 과 다름 — 그대로 옮긴다`);
    r.item(`겹침 화면마다 캡처 지시 (routes.json overlays = 계약 · ${want.length - missing.length}/${want.length}개)`, oe);
  }

  const src = readText(SCENARIOS);
  if (src === null) {
    r.wait("화면×상태마다 msw 시나리오 (src/mocks/scenarios.ts)", `${SCENARIOS} 없음 — prototype-builder(/build) 전`);
    return;
  }
  const { found, keys: sc } = objectKeys(src, "scenarios");
  const se = [];
  if (!found) se.push(`${SCENARIOS}: export const scenarios = { … } 없음`);
  else
    for (const rt of routes.data.routes) {
      if (typeof rt?.screen !== "string" || typeof rt?.state !== "string") continue;
      const v = sc.get(rt.screen)?.get(rt.state);
      const at = `${rt.screen}.${rt.state}`;
      if (!sc.has(rt.screen)) se.push(`${at}: scenarios["${rt.screen}"] 없음`);
      else if (!v) se.push(`${at}: scenarios["${rt.screen}"].${rt.state} 없음`);
      else if (!v.array) se.push(`${at}: 값이 핸들러 배열 리터럴 [ … ] 이 아님`);
      else if (v.empty) se.push(`${at}: 핸들러 배열이 비어 있음 — 그 상태를 만드는 응답을 넣는다`);
    }
  r.item("화면×상태마다 msw 시나리오 (src/mocks/scenarios.ts)", se);
});
