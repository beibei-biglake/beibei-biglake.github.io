/**
 * 轻量零依赖 PNG 编解码器（基于 Node 内置 node:zlib）
 * - decodePng(buffer): 支持 8-bit RGB (colorType=2) 与 RGBA (colorType=6)，完整支持 5 种滤镜
 * - encodePng(width, height, rgbaOrRgb, channels): 输出标准无损 PNG（支持 RGB=3 或 RGBA=4）
 */
import { deflateSync, inflateSync } from 'node:zlib';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// 预计算 CRC32 查找表
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error('无效 PNG 文件头');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;

    if (type === 'IHDR') {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
    } else if (type === 'IDAT') {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (bitDepth !== 8) {
    throw new Error(`暂只支持 8-bit PNG，当前 bitDepth=${bitDepth}`);
  }
  const channels = colorType === 2 ? 3 : colorType === 6 ? 4 : colorType === 0 ? 1 : 0;
  if (!channels) {
    throw new Error(`不支持的 PNG colorType=${colorType}`);
  }

  const raw = inflateSync(Buffer.concat(idatChunks));
  const stride = width * channels;
  const out = new Uint8Array(height * stride);
  const prevRow = new Uint8Array(stride);

  let inPos = 0;
  for (let y = 0; y < height; y++) {
    const filterType = raw[inPos++];
    const rowStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const filt = raw[inPos++];
      const a = x >= channels ? out[rowStart + x - channels] : 0;
      const b = prevRow[x];
      const c = x >= channels ? prevRow[x - channels] : 0;
      let val = 0;
      switch (filterType) {
        case 0: val = filt; break;
        case 1: val = (filt + a) & 0xff; break;
        case 2: val = (filt + b) & 0xff; break;
        case 3: val = (filt + ((a + b) >> 1)) & 0xff; break;
        case 4: val = (filt + paethPredictor(a, b, c)) & 0xff; break;
        default: throw new Error(`未知 PNG 滤镜类型: ${filterType}`);
      }
      out[rowStart + x] = val;
    }
    prevRow.set(out.subarray(rowStart, rowStart + stride));
  }

  return { width, height, channels, data: out };
}

function makeChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function encodePng(width, height, data, channels = 4) {
  const colorType = channels === 4 ? 6 : channels === 3 ? 2 : 0;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bitDepth
  ihdr[9] = colorType;
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * channels;
  const raw = Buffer.alloc(height * (stride + 1));
  let outPos = 0;
  for (let y = 0; y < height; y++) {
    // Filter type 4 (Paeth) 对 2D 连续高度图与法线图压缩率最高
    raw[outPos++] = 4;
    const rowStart = y * stride;
    const prevStart = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const cur = data[rowStart + x];
      const a = x >= channels ? data[rowStart + x - channels] : 0;
      const b = y > 0 ? data[prevStart + x] : 0;
      const c = (y > 0 && x >= channels) ? data[prevStart + x - channels] : 0;
      raw[outPos++] = (cur - paethPredictor(a, b, c)) & 0xff;
    }
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    PNG_SIG,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}
