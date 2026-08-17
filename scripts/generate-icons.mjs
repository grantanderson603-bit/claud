// Generates the PWA / home-screen icons with no image dependencies —
// a tiny hand-rolled PNG encoder (zlib is in Node's stdlib).
//
//   npm run gen:icons
//
// Art direction: deep ocean gradient, low sun, three foam wave lines.

import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, '../public/icons');

const NAVY = [8, 41, 61];
const SEA = [14, 124, 134];
const SUN = [224, 185, 63];
const SUN_CORE = [244, 214, 118];
const FOAM = [127, 209, 193];

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function pixel(x, y, size) {
  const u = x / size;
  const v = y / size;

  // Sky → sea gradient.
  let color = mix(NAVY, SEA, Math.min(1, Math.max(0, (v - 0.05) / 0.95)) ** 1.15);

  // Sun.
  const sunX = 0.5;
  const sunY = 0.4;
  const r = Math.hypot(u - sunX, v - sunY);
  const sunR = 0.185;
  if (r < sunR) {
    const core = mix(SUN, SUN_CORE, Math.max(0, 1 - r / sunR) ** 1.5);
    const edge = Math.min(1, (sunR - r) / 0.02);
    color = mix(color, core, edge);
  }

  // Three foam waves across the lower half.
  for (let k = 0; k < 3; k += 1) {
    const baseY = 0.63 + k * 0.105;
    const amp = 0.028 - k * 0.005;
    const waveY = baseY + Math.sin(u * Math.PI * 2 * 1.15 + k * 1.35) * amp;
    const d = Math.abs(v - waveY);
    const thickness = 0.017 - k * 0.003;
    if (d < thickness) {
      const strength = (1 - d / thickness) * (0.95 - k * 0.18);
      color = mix(color, FOAM, strength);
    }
  }

  return color;
}

function crcTable() {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
}

const CRC_TABLE = crcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  let offset = 0;
  for (let y = 0; y < size; y += 1) {
    raw[offset] = 0; // filter: none
    offset += 1;
    for (let x = 0; x < size; x += 1) {
      const [r, g, b] = pixel(x + 0.5, y + 0.5, size);
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      offset += 3;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(outDir, { recursive: true });

const targets = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
  ['favicon-64.png', 64],
];

for (const [name, size] of targets) {
  const buf = png(size);
  writeFileSync(resolve(outDir, name), buf);
  console.log(`✓ public/icons/${name} (${size}×${size}, ${buf.length} bytes)`);
}
