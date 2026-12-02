/**
 * scripts/lib/project.mjs — 여러 게이트가 같이 읽는 산출물 해석.
 *   raw 파일명(G1) · analysis.md 패턴 표(G1·G2) · screens.json 필수 상태(G2~G5)
 *   direction.md 시안 목록(G3 · 시안 캡처) · config.json 화면 크기 목록 · routes.json(G4·G5) · design-rules.md 확정 표시
 */
import { listFiles, readJson, readText, tablesWith, cell, isBlank } from "./files.mjs";

export const PATHS = {
  prd: "PRD.md",
  prdCheck: "design/00-prd/prd-check.md",
  raw: "design/01-research/raw",
  competitors: "design/01-research/competitors.md",
  analysis: "design/01-research/analysis.md",
  screens: "design/02-structure/screens.json",
  flows: "design/02-structure/flows.md",
  precheck: "design/02-structure/ux-precheck.md",
  direction: "design/03-rules/direction.md",
  seedMap: "design/03-rules/seed-map.json",
  registry: "design/03-rules/custom-registry.json",
  content: "design/03-rules/content.json",
  writingRules: "design/rules/ux-writing.project.md",
  designRules: "design/03-rules/design-rules.md",
  visualSpec: "design/03-rules/visual-spec.json",
  previewCaptures: "design/05-review/preview",
  previewIndex: "design/05-review/preview/index.json",
  previewReview: "design/05-review/preview-review.md",
  config: "design/config.json",
  routes: "design/04-build/routes.json",
  captures: "design/04-build/captures",
  capturesIndex: "design/04-build/captures/index.json",
  review: "design/05-review/review.json",
};

// ── G1 · raw 파일명 `{번호}-{앱}-{화면}.{ext}` ──────────────────
// 앱은 두 번째 토큰 하나 (research-analyst 가 "두 번째 토큰"을 근거 앱으로 쓴다) → 앱 표기에 `-` 없음.
export const RAW_NAME = /^(\d{3})-([a-z0-9]+)-([a-z0-9]+(?:-[a-z0-9]+)*)\.(png|jpg|jpeg|webp)$/;
export const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|heic|avif)$/i;

/** raw 폴더의 이미지 → { images: [{ file, num, app, screen }], bad: [파일명] } */
export function rawImages() {
  const images = [];
  const bad = [];
  for (const f of listFiles(PATHS.raw)) {
    if (f === "README.md" || f.startsWith(".")) continue;
    const m = f.match(RAW_NAME);
    if (m) images.push({ file: f, num: m[1], app: m[2], screen: m[3] });
    else bad.push(f);
  }
  return { images, bad };
}

export const rawApps = () => new Set(rawImages().images.map((i) => i.app));

/** 쉼표 목록 셀 → 값 배열 (백틱 제거) */
export const splitList = (v) =>
  String(v ?? "")
    .split(/[,，·]/)
    .map((s) => s.replace(/`/g, "").trim())
    .filter(Boolean);

// ── G1·G2 · analysis.md 패턴 표 ────────────────────────────────
/** → { rows: [{ id, apps, row }] } | { error } */
export function patternRows() {
  const text = readText(PATHS.analysis);
  if (text === null) return { error: `${PATHS.analysis} 없음` };
  const tables = tablesWith(text, "id", "근거 앱");
  if (!tables.length) return { error: `${PATHS.analysis}: | id | … | 근거 앱 | 패턴 표 없음` };
  const rows = tables
    .flatMap((t) => t.rows)
    .map((row) => ({ id: cell(row, "id").replace(/`/g, "").trim(), apps: splitList(cell(row, "근거 앱")), row }))
    .filter((r) => r.id);
  return { rows };
}

// ── G2·G3 · screens.json ─────────────────────────────────────
export function loadScreens() {
  const { data, error } = readJson(PATHS.screens);
  if (error) return { error };
  if (!data || !Array.isArray(data.screens)) return { error: `${PATHS.screens}: screens 배열 없음` };
  return { data };
}

/** 화면의 필수 상태 id 목록 */
export const requiredStates = (screen) =>
  (Array.isArray(screen?.states) ? screen.states : [])
    .filter((s) => s && s.required === true && typeof s.id === "string")
    .map((s) => s.id);

/** 계약의 화면×필수 상태 → Map(screenId → Set(stateId)) */
export function contractCells(data) {
  const map = new Map();
  for (const s of data.screens) if (s && typeof s.id === "string") map.set(s.id, new Set(requiredStates(s)));
  return map;
}

/** 계약의 화면×필수 상태 → ["screen.state", …] (screens.json 순서) */
export const contractKeys = (cells) => [...cells].flatMap(([sid, states]) => [...states].map((st) => `${sid}.${st}`));

// ── 겹침 화면 (시트 · 다이얼로그 · 토스트 · 팝오버) ──────────────
// 필수 상태의 선택 항목 overlays: [{ id, kind, open: { steps: [{ click } | { fill, value }], waitFor } }]
// click · fill · waitFor 값은 data-testid 값 (capture 가 [data-testid="…"] 로 찾는다). 키는 "screen.state.overlay"
export const OVERLAY_KINDS = ["sheet", "dialog", "toast", "popover"];

/** 겹침 화면 키 */
export const overlayKey = (screen, state, overlay) => `${screen}.${state}.${overlay}`;

/** 계약의 필수 상태에 적힌 겹침 화면 → [{ key, screen, state, overlay }] (screens.json 순서 · 형식 검사는 check-contract) */
export function contractOverlays(data) {
  const out = [];
  for (const s of data.screens) {
    if (!s || typeof s.id !== "string" || !Array.isArray(s.states)) continue;
    for (const st of s.states) {
      if (!st || st.required !== true || typeof st.id !== "string" || !Array.isArray(st.overlays)) continue;
      for (const o of st.overlays)
        if (o && typeof o.id === "string") out.push({ key: overlayKey(s.id, st.id, o.id), screen: s.id, state: st.id, overlay: o });
    }
  }
  return out;
}

/** 여는 방법 → [data-testid 조작 줄] 비교용 문자열 (id · kind · open 만 · 키 순서 무시) */
export const overlaySpec = (o) =>
  JSON.stringify({
    id: o?.id,
    kind: o?.kind,
    steps: (Array.isArray(o?.open?.steps) ? o.open.steps : []).map((st) => ({ click: st?.click, fill: st?.fill, value: st?.value })),
    waitFor: o?.open?.waitFor,
  });

// ── G3 · direction.md 시안 목록 ───────────────────────────────
/**
 * direction.md → { screens: [id], variants: [{ name, path }] } | { error }
 * - screens: 제목 `# 방향 — 대표 화면 {screen id}[ · {screen id} …]` 의 id 목록 (없으면 [])
 * - variants: `| 안 | 코드 경로 | …` 표의 줄 (안이 빈 줄은 뺀다 · 코드 경로의 ` 와 끝 / 는 뗀다)
 */
export function directionVariants() {
  const text = readText(PATHS.direction);
  if (text === null) return { error: `${PATHS.direction} 없음` };
  const title = text.match(/^#\s.*대표 화면\s+(.+)$/m);
  const screens = title ? title[1].split(/[·,\s`]+/).filter((s) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) : [];
  const variants = tablesWith(text, "안", "코드 경로")
    .flatMap((t) => t.rows)
    .filter((row) => !isBlank(cell(row, "안")))
    .map((row) => ({ name: cell(row, "안").trim(), path: cell(row, "코드 경로").replace(/`/g, "").trim().replace(/\/+$/, "") }));
  return { screens, variants, text };
}

// ── 설정 · 규칙 확정 ─────────────────────────────────────────
export const DEFAULT_VIEWPORT_NAME = "mobile";
export const DEFAULT_VIEWPORT = { width: 390, height: 844 };

const validSize = (v) => Number.isInteger(v?.width) && Number.isInteger(v?.height) && v.width > 0 && v.height > 0;

/**
 * design/config.json 의 화면 크기 목록 → { viewports: { 이름: { width, height } }, note?, errors: [] }
 * - 새 형식: "viewports": { "mobile": { width, height }, "desktop": { … } }
 * - 옛 형식: "viewport": { width, height } → mobile 하나로 읽는다
 * - 둘 다 없으면 mobile 390×844 + note · 크기가 틀린 항목은 errors 에 적고 목록에서 뺀다
 */
export function viewports() {
  const { data, error } = readJson(PATHS.config);
  if (!error && data?.viewports !== undefined) {
    const vs = data.viewports;
    if (!vs || typeof vs !== "object" || Array.isArray(vs) || !Object.keys(vs).length)
      return { viewports: {}, errors: [`${PATHS.config}: viewports 는 { 이름: { width, height } } 객체`] };
    const out = {};
    const errors = [];
    for (const [name, v] of Object.entries(vs)) {
      if (validSize(v)) out[name] = { width: v.width, height: v.height };
      else errors.push(`${PATHS.config}: viewports.${name} — width · height 가 양의 정수가 아님`);
    }
    return { viewports: out, errors };
  }
  if (!error && validSize(data?.viewport))
    return {
      viewports: { [DEFAULT_VIEWPORT_NAME]: { width: data.viewport.width, height: data.viewport.height } },
      note: "옛 viewport 형식 — mobile 로 읽음",
      errors: [],
    };
  return {
    viewports: { [DEFAULT_VIEWPORT_NAME]: DEFAULT_VIEWPORT },
    note: `${PATHS.config} 의 viewports 없음 — 기본 mobile 390×844`,
    errors: [],
  };
}

/** 화면(screens.json 항목 · routes.json 줄)의 화면 크기 이름 — 없으면 mobile */
export const viewportName = (item) => (item?.viewport === undefined ? DEFAULT_VIEWPORT_NAME : item.viewport);

/** design-rules.md 머리(front matter)의 status 값 (없으면 null) */
export function rulesStatus() {
  const text = readText(PATHS.designRules);
  if (text === null) return null;
  const fm = text.match(/^---\n([\s\S]*?)\n---/);
  const m = (fm ? fm[1] : "").match(/^status:\s*(\S+)/m);
  return m ? m[1].replace(/["']/g, "") : null;
}

// ── G4·G5 · routes.json ───────────────────────────────────────
/**
 * routes.json → { data, errors }  (형식 오류 목록 · data 는 읽힌 경우만)
 * 형식: { baseUrl, routes: [{ screen, state, url: "/{screen}…?state={state}", scenario: "{screen}.{state}", viewport?, overlays? }] }
 * viewport 는 선택 (config 의 화면 크기 이름 · 없으면 mobile) — 그 화면의 screens.json viewport 와 같아야 한다 (check-coverage)
 * overlays 는 선택 — 그 상태의 screens.json overlays 를 그대로 옮긴다 (capture 가 이것을 읽어 겹침 화면을 연다 · check-coverage 가 대조)
 */
export function loadRoutes() {
  const { data, error } = readJson(PATHS.routes);
  if (error) return { errors: [`${error} — prototype-builder(/build) 가 필수 상태마다 한 줄씩 적는다`] };
  const errors = [];
  if (typeof data?.baseUrl !== "string" || !/^https?:\/\/[^/]+/.test(data.baseUrl))
    errors.push(`baseUrl "${data?.baseUrl}" — http://localhost:{design/config.json 의 devPort} 형식`);
  if (!Array.isArray(data?.routes)) return { errors: [...errors, "routes 배열 없음"] };
  for (const [i, rt] of data.routes.entries()) {
    const at = rt?.screen && rt?.state ? `${rt.screen}.${rt.state}` : `routes[${i}]`;
    for (const k of ["screen", "state", "url", "scenario"])
      if (typeof rt?.[k] !== "string" || !rt[k].trim()) errors.push(`${at}: ${k} 없음`);
    if (typeof rt?.url !== "string" || typeof rt?.screen !== "string") continue;
    let u = null;
    try {
      u = new URL(rt.url, "http://x");
    } catch {}
    if (!u || !rt.url.startsWith("/")) errors.push(`${at}: url "${rt.url}" — /{screen-id}?state={state-id} 형식`);
    else {
      const first = u.pathname.split("/").filter(Boolean)[0];
      if (first !== rt.screen) errors.push(`${at}: url "${rt.url}" 의 경로가 /${rt.screen} 로 시작하지 않음`);
      if (u.searchParams.get("state") !== rt.state) errors.push(`${at}: url "${rt.url}" 에 ?state=${rt.state} 없음`);
    }
    if (typeof rt.scenario === "string" && rt.scenario !== `${rt.screen}.${rt.state}`)
      errors.push(`${at}: scenario "${rt.scenario}" — "${rt.screen}.${rt.state}" 여야 함`);
    if (rt.viewport !== undefined && (typeof rt.viewport !== "string" || !rt.viewport.trim()))
      errors.push(`${at}: viewport ${JSON.stringify(rt.viewport)} — config 의 화면 크기 이름 (없으면 mobile)`);
    if (rt.overlays !== undefined && !Array.isArray(rt.overlays))
      errors.push(`${at}: overlays 가 배열이 아님 — 그 상태의 screens.json overlays 를 그대로 옮긴다`);
  }
  return { data, errors };
}

/** 계약 칸 ↔ 키 목록 대조 → { missing, extra, dup } */
export const compareCells = (cells, keys) => compareKeys(contractKeys(cells), keys);

/** 원하는 키 ↔ 키 목록 대조 → { missing, extra, dup } */
export function compareKeys(wantKeys, keys) {
  const want = new Set(wantKeys);
  const seen = new Set();
  const dup = [];
  for (const k of keys) {
    if (seen.has(k)) dup.push(k);
    seen.add(k);
  }
  return {
    missing: [...want].filter((k) => !seen.has(k)),
    extra: [...seen].filter((k) => !want.has(k)),
    dup: [...new Set(dup)],
  };
}
