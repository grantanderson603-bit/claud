// Draws Kept's app icons (teal rounded square with an off-white bookmark) as PNG + SVG.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(import.meta.dirname, '..', 'public', 'icons');
mkdirSync(OUT, { recursive: true });
const TEAL = [14, 124, 107];
const PAPER = [250, 247, 242];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x + 0.5, y + 0.5, size);
      const i = y * (size * 4 + 1) + 1 + x * 4;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// Shape in unit coordinates (0..1). Supersampled for smooth edges.
function shape(u, v, { rounded, inset }) {
  const r = rounded ? 0.22 : 0;
  const inRect = (() => {
    if (!rounded) return true;
    const cx = Math.min(Math.max(u, r), 1 - r), cy = Math.min(Math.max(v, r), 1 - r);
    return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
  })();
  if (!inRect) return null;
  // Bookmark: x 0.34..0.66, y 0.24..0.78 with a V notch rising to 0.64 in the middle.
  const s = inset; // scale toward centre for maskable safe zone
  const x = 0.5 + (u - 0.5) / s, y = 0.5 + (v - 0.5) / s;
  if (x >= 0.34 && x <= 0.66 && y >= 0.22 && y <= 0.8) {
    const notch = 0.64 + Math.abs(x - 0.5) * (0.16 / 0.16);
    if (y <= notch) return PAPER;
  }
  return TEAL;
}
function draw(size, opts) {
  return png(size, (px, py) => {
    let r = 0, g = 0, b = 0, a = 0;
    const N = 4;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c = shape((px - 0.5 + (i + 0.5) / N) / size, (py - 0.5 + (j + 0.5) / N) / size, opts);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
    }
    const n = N * N, cov = a / 255;
    return cov ? [Math.round(r / cov), Math.round(g / cov), Math.round(b / cov), Math.round(a / n)] : [0, 0, 0, 0];
  });
}
writeFileSync(join(OUT, 'icon-192.png'), draw(192, { rounded: true, inset: 1 }));
writeFileSync(join(OUT, 'icon-512.png'), draw(512, { rounded: true, inset: 1 }));
writeFileSync(join(OUT, 'maskable-512.png'), draw(512, { rounded: false, inset: 0.8 }));
writeFileSync(join(OUT, 'apple-touch-icon.png'), draw(180, { rounded: false, inset: 0.9 }));
writeFileSync(
  join(OUT, 'icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="#0E7C6B"/><path d="M34 22h32v58L50 64 34 80z" fill="#FAF7F2"/></svg>\n`,
);
console.log('icons written to', OUT);
