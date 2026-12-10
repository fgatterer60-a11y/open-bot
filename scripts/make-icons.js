// Erzeugt die App-Icons (PNG) ohne externe Abhängigkeiten: ein blauer Blob mit Pillen-Augen auf Schwarz.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/icons');
fs.mkdirSync(OUT, { recursive: true });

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
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // Bit-Tiefe
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const BG = hex('#0d0d0d');
const BODY = hex('#1f7bff');
const EYE = hex('#ffffff');

// Slanted pill (Auge) in Bildkoordinaten 0..1
function inPill(u, v, cx, cy, len, rad, ang) {
  const dx = u - cx, dy = v - cy;
  const c = Math.cos(-ang), s = Math.sin(-ang);
  const x = dx * c - dy * s, y = dx * s + dy * c;
  const h = Math.max(0, Math.abs(y) - (len / 2 - rad));
  return Math.hypot(x, h) <= rad;
}
function colorAt(u, v) {
  // wolkiger Blob: Kreis + zwei Beulen
  const d = (cx, cy) => Math.hypot(u - cx, v - cy);
  const body = d(0.5, 0.52) < 0.3 || d(0.33, 0.42) < 0.17 || d(0.67, 0.42) < 0.17 || d(0.5, 0.33) < 0.18;
  if (!body) return BG;
  if (inPill(u, v, 0.4, 0.5, 0.17, 0.04, -0.18) || inPill(u, v, 0.6, 0.5, 0.17, 0.04, 0.18)) return EYE;
  return BODY;
}

function render(size) {
  const ss = 4; // Supersampling für weiche Kanten
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const c = colorAt((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size);
          acc[0] += c[0];
          acc[1] += c[1];
          acc[2] += c[2];
        }
      const i = (y * size + x) * 4;
      buf[i] = acc[0] / (ss * ss);
      buf[i + 1] = acc[1] / (ss * ss);
      buf[i + 2] = acc[2] / (ss * ss);
      buf[i + 3] = 255;
    }
  }
  return png(size, buf);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['icon-180.png', 180]]) {
  fs.writeFileSync(path.join(OUT, name), render(size));
  console.log('geschrieben', name);
}
