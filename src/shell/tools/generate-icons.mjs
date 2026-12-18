#!/usr/bin/env node
// 生成 Video Downloader 自有启动图标 PNG（无第三方依赖、输出确定性字节）。
// 用法：node src/shell/tools/generate-icons.mjs [输出目录，默认 src/shell/res]
// 图形坐标与 src/shell/res/drawable/shell_icon_foreground.xml 的 108 视图坐标一致。

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DENSITIES = [
  { name: 'mdpi', legacy: 48, foreground: 108 },
  { name: 'hdpi', legacy: 72, foreground: 162 },
  { name: 'xhdpi', legacy: 96, foreground: 216 },
  { name: 'xxhdpi', legacy: 144, foreground: 324 },
  { name: 'xxxhdpi', legacy: 192, foreground: 432 },
];

const BG_TOP = [15, 118, 110]; // #0f766e
const BG_BOTTOM = [13, 148, 136]; // #0d9488
const WHITE = [255, 255, 255];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(buffer) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    a = (a + buffer[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

/** 使用未压缩 deflate 块写出 PNG；不依赖 zlib 版本，保证跨环境字节一致。 */
export function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const stream = [Buffer.from([0x78, 0x01])];
  let offset = 0;
  do {
    const chunkLength = Math.min(65535, raw.length - offset);
    const final = offset + chunkLength >= raw.length;
    const header = Buffer.alloc(5);
    header[0] = final ? 1 : 0;
    header.writeUInt16LE(chunkLength, 1);
    header.writeUInt16LE((~chunkLength) & 0xffff, 3);
    stream.push(header, raw.subarray(offset, offset + chunkLength));
    offset += chunkLength;
  } while (offset < raw.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(adler32(raw), 0);
  stream.push(checksum);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', Buffer.concat(stream)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const t = clamp01((wx * vx + wy * vy) / (vx * vx + vy * vy));
  return Math.hypot(wx - vx * t, wy - vy * t);
}

function sdRoundBox(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - (hx - r);
  const qy = Math.abs(py - cy) - (hy - r);
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

/** 108x108 设计坐标中的自有标志：向下箭头 + 托盘。 */
export function markDistance(x, y) {
  const shaft = sdSegment(x, y, 54, 28, 54, 54) - 4;
  const chevronLeft = sdSegment(x, y, 41, 43, 54, 56) - 4;
  const chevronRight = sdSegment(x, y, 54, 56, 67, 43) - 4;
  const outer = sdRoundBox(x, y, 54, 70, 21, 8, 5);
  const inner = sdRoundBox(x, y, 54, 60, 13, 10, 3);
  const tray = Math.max(outer, -inner);
  return Math.min(shaft, chevronLeft, chevronRight, tray);
}

function backgroundRgba(pixelX, pixelY, size, round) {
  const cx = size / 2;
  const cy = size / 2;
  const half = size / 2;
  let distance;
  if (round) {
    distance = Math.hypot(pixelX - cx, pixelY - cy) - half;
  } else {
    distance = sdRoundBox(pixelX, pixelY, cx, cy, half, half, size * 0.22);
  }
  const alpha = clamp01(0.5 - distance);
  if (alpha <= 0) return null;
  const ratio = clamp01(pixelY / size);
  return {
    r: BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * ratio,
    g: BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * ratio,
    b: BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * ratio,
    a: alpha,
  };
}

function renderIcon(size, mode) {
  const rgba = Buffer.alloc(size * size * 4);
  const foregroundOnly = mode === 'foreground';
  const designSpan = foregroundOnly ? 108 : 72;
  const designOffset = foregroundOnly ? 0 : 18;
  const pxPerDesign = size / designSpan;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = designOffset + (x + 0.5) / pxPerDesign;
      const dy = designOffset + (y + 0.5) / pxPerDesign;
      const markCoverage = clamp01(0.5 - markDistance(dx, dy) * pxPerDesign);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      if (foregroundOnly) {
        r = WHITE[0];
        g = WHITE[1];
        b = WHITE[2];
        a = markCoverage;
      } else {
        const bg = backgroundRgba(x + 0.5, y + 0.5, size, mode === 'round');
        if (bg) {
          const markAlpha = markCoverage * bg.a;
          r = bg.r + (WHITE[0] - bg.r) * markAlpha;
          g = bg.g + (WHITE[1] - bg.g) * markAlpha;
          b = bg.b + (WHITE[2] - bg.b) * markAlpha;
          a = bg.a + markAlpha * (1 - bg.a);
        } else if (markCoverage > 0) {
          r = WHITE[0];
          g = WHITE[1];
          b = WHITE[2];
          a = markCoverage;
        }
      }
      const offset = (y * size + x) * 4;
      rgba[offset] = Math.round(r);
      rgba[offset + 1] = Math.round(g);
      rgba[offset + 2] = Math.round(b);
      rgba[offset + 3] = Math.round(clamp01(a) * 255);
    }
  }
  return rgba;
}

export function generateIcons(outRoot) {
  const written = [];
  for (const density of DENSITIES) {
    const dir = resolve(outRoot, `mipmap-${density.name}`);
    mkdirSync(dir, { recursive: true });
    const outputs = [
      ['ic_launcher.png', density.legacy, 'square'],
      ['ic_launcher_round.png', density.legacy, 'round'],
      ['ic_launcher_foreground.png', density.foreground, 'foreground'],
    ];
    for (const [name, size, mode] of outputs) {
      const file = resolve(dir, name);
      writeFileSync(file, encodePng(size, size, renderIcon(size, mode)));
      written.push(file);
    }
  }
  return written;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const outDir = resolve(process.argv[2] || resolve(dirname(fileURLToPath(import.meta.url)), '..', 'res'));
  const files = generateIcons(outDir);
  console.log(`已生成 ${files.length} 个图标文件到 ${outDir}`);
}
