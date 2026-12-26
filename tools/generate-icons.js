/**
 * Evo Instrument — Regenerate orange/black PWA PNG icons (zero dependencies)
 * Usage: node tools/generate-icons.js
 */
const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
  }
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function writeIcon(outPath, size, maskable) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const pad = maskable ? 0.2 : 0.14;
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      let r = Math.round(21 + (1 - nx) * 13);
      let g = Math.round(17 + (1 - ny) * 11);
      let b = Math.round(14 + (1 - ny) * 9);
      const x0 = pad, x1 = 1 - pad, y0 = 0.27, y1 = 0.73;
      const inOuter = nx >= x0 - 0.025 && nx <= x1 + 0.025 && ny >= y0 - 0.025 && ny <= y1 + 0.025;
      const inInner = nx >= x0 && nx <= x1 && ny >= y0 && ny <= y1;
      if (inOuter && !inInner) {
        const t = (nx + ny) * 0.5;
        r = Math.round(240 + (217 - 240) * t);
        g = Math.round(160 + (119 - 160) * t);
        b = Math.round(75 + (36 - 75) * t);
      } else if (inInner) {
        r = 15; g = 12; b = 10;
        const rx = (nx - x0) / (x1 - x0);
        const ry = (ny - y0) / (y1 - y0);
        const keySlot = rx * 5;
        const inGap = (keySlot - Math.floor(keySlot)) < 0.07 || (keySlot - Math.floor(keySlot)) > 0.93;
        if (!inGap && ry > 0.04 && ry < 0.96) { r = 243; g = 236; b = 227; }
        if (ry > 0.04 && ry < 0.58) {
          for (const bc of [0.2, 0.4, 0.8]) {
            if (Math.abs(rx - bc) < 0.058) { r = 28; g = 22; b = 18; }
          }
        }
        if (Math.hypot((rx - 0.5) * 1.6, ry - 0.76) < 0.085) { r = 240; g = 160; b = 75; }
      }
      const p = row + 1 + x * 4;
      raw[p] = r; raw[p + 1] = g; raw[p + 2] = b; raw[p + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(outPath, png);
}
const iconsDir = path.join(__dirname, '..', 'www', 'icons');
fs.mkdirSync(iconsDir, { recursive: true });
writeIcon(path.join(iconsDir, 'icon-180.png'), 180, false);
writeIcon(path.join(iconsDir, 'icon-192.png'), 192, false);
writeIcon(path.join(iconsDir, 'icon-512.png'), 512, false);
writeIcon(path.join(iconsDir, 'icon-maskable-512.png'), 512, true);
console.log('Generated Evo Instrument PNG icons in', iconsDir);
