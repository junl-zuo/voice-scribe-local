import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const SIZE = 256;
const pixels = Buffer.alloc(SIZE * SIZE * 4);

function setPixel(x, y, r, g, b, a = 255) {
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
  const idx = (y * SIZE + x) * 4;
  if (a >= 255) {
    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    pixels[idx + 3] = 255;
    return;
  }
  const alpha = a / 255;
  const inv = 1 - alpha;
  pixels[idx] = Math.round(r * alpha + pixels[idx] * inv);
  pixels[idx + 1] = Math.round(g * alpha + pixels[idx + 1] * inv);
  pixels[idx + 2] = Math.round(b * alpha + pixels[idx + 2] * inv);
  pixels[idx + 3] = Math.min(255, Math.round(a + pixels[idx + 3] * inv));
}

function insideRoundedRect(x, y, left, top, w, h, rad) {
  const right = left + w;
  const bottom = top + h;
  if (x < left || x >= right || y < top || y >= bottom) return false;
  const cx = x < left + rad ? left + rad : x > right - rad ? right - rad : x;
  const cy = y < top + rad ? top + rad : y > bottom - rad ? bottom - rad : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= rad * rad;
}

// 1. Draw rounded square badge with warm indigo-to-terracotta gradient
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    if (!insideRoundedRect(x, y, 10, 10, 236, 236, 52)) continue;
    const t = (x + y) / (SIZE * 2);
    const r = Math.round(46 + t * 52);
    const g = Math.round(74 + t * 30);
    const b = Math.round(172 - t * 24);
    setPixel(x, y, r, g, b, 255);
  }
}

// 2. Subtle warm cream inner border ring
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const outer = insideRoundedRect(x, y, 22, 22, 212, 212, 42);
    const inner = insideRoundedRect(x, y, 26, 26, 204, 204, 38);
    if (outer && !inner) {
      setPixel(x, y, 250, 245, 235, 95);
    }
  }
}

// 3. Draw 5 balanced voice waveform bars in warm ivory + coral accent center
const barHeights = [54, 96, 134, 96, 54];
const barWidth = 18;
const gap = 14;
const totalW = barHeights.length * barWidth + (barHeights.length - 1) * gap;
const startX = Math.round((SIZE - totalW) / 2);

for (let i = 0; i < barHeights.length; i++) {
  const h = barHeights[i];
  const bx = startX + i * (barWidth + gap);
  const by = Math.round((SIZE - h) / 2);
  const isCenter = i === 2;
  const color = isCenter ? [245, 166, 98] : [252, 249, 242];
  for (let y = by; y < by + h; y++) {
    for (let x = bx; x < bx + barWidth; x++) {
      if (insideRoundedRect(x, y, bx, by, barWidth, h, 9)) {
        setPixel(x, y, color[0], color[1], color[2], 255);
      }
    }
  }
}

// Encode PNG
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const rawRows = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (SIZE * 4 + 1);
  rawRows[rowStart] = 0; // filter type 0
  pixels.copy(rawRows, rowStart + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', deflateSync(rawRows, { level: 9 })),
  pngChunk('IEND', Buffer.alloc(0))
]);

// Wrap PNG inside standard Windows ICO container (256x256 PNG-in-ICO)
const icoHeader = Buffer.alloc(6 + 16);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // ICO type
icoHeader.writeUInt16LE(1, 4); // 1 image
icoHeader[6] = 0; // 256px width
icoHeader[7] = 0; // 256px height
icoHeader[8] = 0; // palette
icoHeader[9] = 0; // reserved
icoHeader.writeUInt16LE(1, 10); // planes
icoHeader.writeUInt16LE(32, 12); // bpp
icoHeader.writeUInt32LE(png.length, 14); // image size
icoHeader.writeUInt32LE(22, 18); // image offset

const ico = Buffer.concat([icoHeader, png]);

mkdirSync('build', { recursive: true });
writeFileSync('build/icon.png', png);
writeFileSync('build/icon.ico', ico);
console.log(`[generate-icon] Generated build/icon.png (${png.length}B) and build/icon.ico (${ico.length}B)`);
