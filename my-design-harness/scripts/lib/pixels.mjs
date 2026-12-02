/**
 * scripts/lib/pixels.mjs — 캡처 PNG 에서 픽셀 읽기 · 색 문자열 해석 · 대비 계산. measure 가 쓴다.
 *
 * PNG: 8비트 · 비월(interlace) 없음 · 색 형식 0(회색) · 2(RGB) · 4(회색+알파) · 6(RGBA) — Playwright 스크린샷이 이 형식이다.
 * 의존성 없이 node:zlib 로 푼다.
 */
import { inflateSync } from "node:zlib";

const SIGNATURE = "89504e470d0a1a0a";
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };

/** PNG 버퍼 → { width, height, channels, data(Uint8Array · 필터 푼 원본 줄) } — 못 읽으면 throw */
export function decodePng(buf) {
  if (buf.subarray(0, 8).toString("hex") !== SIGNATURE) throw new Error("PNG 파일이 아님");
  let pos = 8;
  let ihdr = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("latin1", pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR")
      ihdr = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12] };
    else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (!ihdr) throw new Error("IHDR 없음");
  const channels = CHANNELS[ihdr.color];
  if (ihdr.depth !== 8 || !channels || ihdr.interlace)
    throw new Error(`지원하지 않는 PNG 형식 (비트 ${ihdr.depth} · 색 형식 ${ihdr.color} · 비월 ${ihdr.interlace})`);
  const raw = inflateSync(Buffer.concat(idat));
  const { width, height } = ihdr;
  const stride = width * channels;
  const data = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? data[row + x - channels] : 0;
      const b = y > 0 ? data[row - stride + x] : 0;
      const c = x >= channels && y > 0 ? data[row - stride + x - channels] : 0;
      let v = src[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`알 수 없는 PNG 필터 ${filter}`);
      data[row + x] = v & 0xff;
    }
  }
  return { width, height, channels, data };
}

/** (x, y) 픽셀 → [r, g, b] | null (그림 밖) */
export function pixelAt(img, x, y) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return null;
  const i = (y * img.width + x) * img.channels;
  const d = img.data;
  return img.channels >= 3 ? [d[i], d[i + 1], d[i + 2]] : [d[i], d[i], d[i]];
}

/** "rgb(1, 2, 3)" · "rgba(1, 2, 3, 0.5)" · "rgb(1 2 3 / 50%)" → { r, g, b, a } | null */
export function parseColor(text) {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(String(text ?? "").trim());
  if (!m) return null;
  const a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
}

export const rgbText = (c) => (c ? `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})` : null);

/** 위 색(알파 · 불투명도 곱)을 아래 불투명 색 위에 얹은 결과 */
export function blend(top, bottom, opacity = 1) {
  const a = top.a * opacity;
  const mix = (t, b) => t * a + b * (1 - a);
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}

/** WCAG 대비 비율 (소수 둘째 자리) — 두 불투명 색 { r, g, b } */
export function contrast(c1, c2) {
  const lum = ({ r, g, b }) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const [hi, lo] = [lum(c1), lum(c2)].sort((a, b) => b - a);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export const arrToColor = (a) => (a ? { r: a[0], g: a[1], b: a[2], a: 1 } : null);
