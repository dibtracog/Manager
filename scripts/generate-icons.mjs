// Generates the app icons (PNG + SVG) with no dependencies.
// Usage: node scripts/generate-icons.mjs
// Design: white check mark inside a ring, on black.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'public', 'icons');
fs.mkdirSync(outDir, { recursive: true });

// Glyph in unit coordinates (0..1), scaled by `scale` around the centre
function glyphCoverage(x, y, scale) {
  const cx = 0.5, cy = 0.5;
  const u = (x - cx) / scale + cx;
  const v = (y - cy) / scale + cy;
  const ringR = 0.34, ringW = 0.045;
  const d = Math.hypot(u - cx, v - cy);
  if (Math.abs(d - ringR) < ringW / 2) return 1;
  // Check mark: two segments
  const segs = [[0.36, 0.52, 0.46, 0.62], [0.46, 0.62, 0.66, 0.40]];
  const w = 0.055;
  for (const [x1, y1, x2, y2] of segs) {
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((u - x1) * dx + (v - y1) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(u - (x1 + t * dx), v - (y1 + t * dy)) < w / 2) return 1;
  }
  return 0;
}

// Distance from point to segment
function segDist(u, v, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((u - x1) * dx + (v - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(u - (x1 + t * dx), v - (y1 + t * dy));
}

// Shortcut glyphs (unit coords): "+" for New task, microphone for Voice note
const plusCoverage = (u, v) => (segDist(u, v, 0.5, 0.28, 0.5, 0.72) < 0.045 || segDist(u, v, 0.28, 0.5, 0.72, 0.5) < 0.045 ? 1 : 0);
function micCoverage(u, v) {
  if (segDist(u, v, 0.5, 0.3, 0.5, 0.5) < 0.09) return 1; // capsule body
  const d = Math.hypot(u - 0.5, v - 0.5);
  if (v > 0.5 && Math.abs(d - 0.17) < 0.03) return 1; // cradle arc
  if (segDist(u, v, 0.5, 0.67, 0.5, 0.76) < 0.03) return 1; // stem
  if (segDist(u, v, 0.4, 0.77, 0.6, 0.77) < 0.03) return 1; // base
  return 0;
}

function renderGlyphPng(size, coverageFn) {
  const SS = 4;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      let cov = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        cov += coverageFn((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size);
      }
      const c = Math.round((cov / (SS * SS)) * 255);
      const o = py * (size * 4 + 1) + 1 + px * 4;
      raw[o] = c; raw[o + 1] = c; raw[o + 2] = c; raw[o + 3] = 255;
    }
  }
  return encodePng(size, size, raw);
}

function renderPng(size, scale) {
  const SS = 4; // supersampling for anti-aliasing
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0; // filter: none
    for (let px = 0; px < size; px++) {
      let cov = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          cov += glyphCoverage((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, scale);
        }
      }
      const c = Math.round((cov / (SS * SS)) * 255);
      const o = py * (size * 4 + 1) + 1 + px * 4;
      raw[o] = c; raw[o + 1] = c; raw[o + 2] = c; raw[o + 3] = 255;
    }
  }
  return encodePng(size, size, raw);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outputs = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['maskable-512.png', 512, 0.72], // glyph inside the maskable safe zone
  ['apple-touch-icon.png', 180, 0.9],
];
for (const [name, size, scale] of outputs) {
  fs.writeFileSync(path.join(outDir, name), renderPng(size, scale));
  console.log('wrote', name);
}

// Home-screen shortcut icons (long-press the app icon on Android)
fs.writeFileSync(path.join(outDir, 'shortcut-new.png'), renderGlyphPng(96, plusCoverage));
fs.writeFileSync(path.join(outDir, 'shortcut-voice.png'), renderGlyphPng(96, micCoverage));
console.log('wrote shortcut-new.png, shortcut-voice.png');

fs.writeFileSync(path.join(outDir, 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="22" fill="#000"/>
  <circle cx="50" cy="50" r="34" fill="none" stroke="#fff" stroke-width="4.5"/>
  <path d="M36 52 L46 62 L66 40" fill="none" stroke="#fff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`);
console.log('wrote favicon.svg');
