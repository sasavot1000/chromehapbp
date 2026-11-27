/**
 * Icon generator — dependency-free.
 *
 * Rasterises the Veil mark (rounded plate + shield + check) with 4×4
 * supersampling so edges stay clean at 16 px without ImageMagick or any
 * native binding. Run: npm run icons
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, 'icons');
const SIZES = [16, 32, 48, 128];
const SS = 4; // supersampling factor

/* ───────────────────────── geometry helpers ───────────────────────── */

const lerp = (a, b, t) => a + (b - a) * t;

/** Distance from point to segment. */
const distToSegment = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return Math.hypot(px - cx, py - cy);
};

/** Flatten a cubic bezier into points. */
const cubic = (p0, c1, c2, p1, steps = 24) => {
  const out = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    out.push([
      mt * mt * mt * p0[0] + 3 * mt * mt * t * c1[0] + 3 * mt * t * t * c2[0] + t * t * t * p1[0],
      mt * mt * mt * p0[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t * t * t * p1[1],
    ]);
  }
  return out;
};

/** Shield outline in a 0..1 unit box, as a closed polyline. */
const shieldPath = () => {
  const cx = 0.5;
  const top = 0.13;
  const shoulder = 0.29;
  const side = 0.5;
  const bottom = 0.87;
  const points = [
    [cx, top],
    [0.79, shoulder],
    [0.79, side],
  ];
  points.push(...cubic([0.79, side], [0.79, 0.72], [0.64, 0.85], [cx, bottom]));
  points.push(...cubic([cx, bottom], [0.36, 0.85], [0.21, 0.72], [0.21, side]));
  points.push([0.21, shoulder]);
  points.push([cx, top]);
  return points;
};

const checkPath = () => [
  [0.385, 0.505],
  [0.465, 0.59],
  [0.63, 0.415],
];

/** Minimum distance from (x,y) to a polyline. */
const distToPolyline = (x, y, points, closed = false) => {
  let best = Infinity;
  const last = closed ? points.length : points.length - 1;
  for (let i = 0; i < last; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const d = distToSegment(x, y, a[0], a[1], b[0], b[1]);
    if (d < best) best = d;
  }
  return best;
};

/** Rounded rectangle coverage test. */
const insideRoundedRect = (x, y, inset, radius) => {
  const x0 = inset;
  const y0 = inset;
  const x1 = 1 - inset;
  const y1 = 1 - inset;
  const dx = Math.max(x0 + radius - x, 0, x - (x1 - radius));
  const dy = Math.max(y0 + radius - y, 0, y - (y1 - radius));
  const cx = Math.min(Math.max(x, x0 + radius), x1 - radius);
  const cy = Math.min(Math.max(y, y0 + radius), y1 - radius);
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && Math.hypot(x - cx, y - cy) <= radius;
};

/* ───────────────────────── colour + raster ───────────────────────── */

const gradient = (t) => {
  // violet #8b7cff → cyan #22d3ee
  const a = [0x8b, 0x7c, 0xff];
  const b = [0x22, 0xd3, 0xee];
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
};

/** Returns RGBA for a unit-space coordinate (0..1). */
const sample = (u, v, pixelSize) => {
  const t = Math.min(1, Math.max(0, (u + v) / 2));

  // plate
  const plate = insideRoundedRect(u, v, 0, 0.235);
  if (!plate) return [0, 0, 0, 0];

  // plate background: subtle vertical gradient + top glow
  const glow = Math.max(0, 1 - Math.hypot((u - 0.5) / 0.7, (v - 0.06) / 0.5)) ** 2;
  let r = lerp(0x07, 0x1f, glow);
  let g = lerp(0x08, 0x24, glow);
  let b = lerp(0x0d, 0x38, glow);

  const shield = shieldPath();
  const stroke = 0.052;
  const edge = distToPolyline(u, v, shield, true);

  // subtle inner border on the plate
  const border = Math.min(
    Math.abs(u - 0.02),
    Math.abs(v - 0.02),
    Math.abs(u - 0.98),
    Math.abs(v - 0.98),
  );
  if (border < pixelSize * 0.9) {
    const mix = 0.1;
    r = lerp(r, 255, mix);
    g = lerp(g, 255, mix);
    b = lerp(b, 255, mix);
  }

  // soft accent glow inside the shield (smooth falloff, no visible box)
  const inner = Math.max(0, 1 - edge / 0.34) ** 2;
  if (inner > 0) {
    const intensity = 0.055 * inner;
    const [gr, gg, gb] = gradient(t);
    r = lerp(r, gr, intensity);
    g = lerp(g, gg, intensity);
    b = lerp(b, gb, intensity);
  }

  if (edge <= stroke / 2) {
    const [gr, gg, gb] = gradient(t);
    return [gr, gg, gb, 255];
  }

  const check = checkPath();
  const checkDist = distToPolyline(u, v, check, false);
  if (checkDist <= stroke * 0.62) {
    const [gr, gg, gb] = gradient(t);
    return [gr, gg, gb, 255];
  }

  return [r, g, b, 255];
};

const render = (size) => {
  const data = Buffer.alloc(size * size * 4);
  const pixel = 1 / (size * SS);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;
          const [sr, sg, sb, sa] = sample(u, v, pixel);
          const alpha = sa / 255;
          r += sr * alpha;
          g += sg * alpha;
          b += sb * alpha;
          a += alpha;
        }
      }
      const n = SS * SS;
      const i = (y * size + x) * 4;
      if (a > 0) {
        data[i] = Math.round(r / a);
        data[i + 1] = Math.round(g / a);
        data[i + 2] = Math.round(b / a);
        data[i + 3] = Math.round((a / n) * 255);
      }
    }
  }
  return data;
};

/* ───────────────────────────── PNG encode ───────────────────────── */

const crcTable = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const chunk = (type, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([length, typeBuf, data, crcBuf]);
};

const encodePng = (size, rgba) => {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

/* ────────────────────────────── main ───────────────────────────── */

await mkdir(outDir, { recursive: true });
for (const size of SIZES) {
  const png = encodePng(size, render(size));
  await writeFile(join(outDir, `icon-${size}.png`), png);
}
console.log(`icons written → ${outDir} (${SIZES.join(', ')})`);
