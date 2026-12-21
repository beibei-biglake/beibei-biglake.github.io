#!/usr/bin/env node
/**
 * 北大湖全山高精 3D 地形、法线阴影与雪道离线烘焙脚本（V0.1.5 · 零第三方依赖，Node >= 18）
 * 输入：.local-ref/raw-cache/（Terrarium z14 高精瓦片 + OSM 全山雪道/索道 JSON）
 * 输出：data/sim/beidahu/（manifest.json, heightmap.png [2049x2049 RG16], normalmap.png [1024x1024],
 *                         splatmap.png [1024x1024], trails.json, lifts.json, trees.bin）
 * 用法：node scripts/terrain/bake-beidahu.mjs
 */
import { mkdirSync, readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { decodePng, encodePng } from './png-codec.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE_DIR = path.join(ROOT, '.local-ref', 'raw-cache');
const OUT_DIR = path.join(ROOT, 'data', 'sim', 'beidahu');
mkdirSync(OUT_DIR, { recursive: true });

// 坐标系基准：北大湖雪场中心，8192m x 8192m 右手米制坐标系（+X 东，+Y 上，-Z 北）
const CENTER_LAT = 43.4125;
const CENTER_LON = 126.6175;
const WORLD_SIZE = 8192;
const HALF_WORLD = WORLD_SIZE / 2;
const HM_SIZE = 2049;    // 4.0m / texel（相比 V0.1 1025 提升 4 倍像元密度）
const SPLAT_SIZE = 1024;
const NORMAL_SIZE = 1024;
const MIN_ELEV = 400;
const MAX_ELEV = 1440;
const ELEV_RANGE = MAX_ELEV - MIN_ELEV;

const M_PER_DEG_LAT = 111132.954;
const M_PER_DEG_LON = 111319.488 * Math.cos((CENTER_LAT * Math.PI) / 180);

function llToXZ(lat, lon) {
  return {
    x: (lon - CENTER_LON) * M_PER_DEG_LON,
    z: -(lat - CENTER_LAT) * M_PER_DEG_LAT,
  };
}

function xzToLL(x, z) {
  return {
    lat: CENTER_LAT - z / M_PER_DEG_LAT,
    lon: CENTER_LON + x / M_PER_DEG_LON,
  };
}

// 1. 加载 Terrarium z14 高精高程瓦片（若无则回退 z13）
console.log('1/7 加载 Terrarium 高精高程瓦片...');
const tileDirName = existsSync(path.join(CACHE_DIR, 'terrarium-z14', 'tiles.json'))
  ? 'terrarium-z14'
  : 'terrarium-z13';
const tilesMeta = JSON.parse(readFileSync(path.join(CACHE_DIR, tileDirName, 'tiles.json'), 'utf8'));
const tileMap = new Map();
for (const t of tilesMeta.tiles) {
  const buf = readFileSync(path.join(CACHE_DIR, tileDirName, t.file));
  tileMap.set(`${t.x}_${t.y}`, decodePng(buf));
}
console.log(`  使用数据源: ${tileDirName} (z=${tilesMeta.z}, ${tilesMeta.tiles.length} 张瓦片)`);

// 双三次（Catmull-Rom）高程插值，彻底消除双线性带来的棱角与平顶锯齿
function cubicInterp(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function pxElevFactory() {
  const z = tilesMeta.z;
  const n = 2 ** z;
  return {
    n,
    pxElev(pxGlobal, pyGlobal) {
      const tx = Math.floor(pxGlobal / 256);
      const ty = Math.floor(pyGlobal / 256);
      const tile = tileMap.get(`${tx}_${ty}`);
      if (!tile) return 520;
      const lx = ((pxGlobal % 256) + 256) % 256;
      const ly = ((pyGlobal % 256) + 256) % 256;
      const idx = (ly * tile.width + lx) * tile.channels;
      return tile.data[idx] * 256 + tile.data[idx + 1] + tile.data[idx + 2] / 256 - 32768;
    },
  };
}

const { n: tileN, pxElev } = pxElevFactory();

function sampleRawTerrariumBicubic(lat, lon) {
  const xFloat = ((lon + 180) / 360) * tileN;
  const latRad = (lat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * tileN;

  const gx = xFloat * 256 - 0.5;
  const gy = yFloat * 256 - 0.5;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;

  const rows = [0, 0, 0, 0];
  for (let r = -1; r <= 2; r++) {
    const p0 = pxElev(ix - 1, iy + r);
    const p1 = pxElev(ix, iy + r);
    const p2 = pxElev(ix + 1, iy + r);
    const p3 = pxElev(ix + 2, iy + r);
    rows[r + 1] = cubicInterp(p0, p1, p2, p3, fx);
  }
  return cubicInterp(rows[0], rows[1], rows[2], rows[3], fy);
}

// 轻量 2D 确定性值噪声（仅用于道外陡坡山脊的真实雪岭/沟壑微细节，绝不改变 1:1 宏观海拔与雪道面）
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function valueNoise2D(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz;
}
function ridgeFbm(x, z) {
  let amp = 1.0, freq = 1 / 95, sum = 0, norm = 0;
  for (let o = 0; o < 3; o++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, z * freq) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.48;
    freq *= 2.15;
  }
  return sum / norm - 0.5;
}

// 生成 2049x2049 基础高度场
console.log(`2/7 双三次采样生成 ${HM_SIZE}x${HM_SIZE} (4m/格) 全山高度场...`);
const terrainHeight = new Float32Array(HM_SIZE * HM_SIZE);
let demMin = Infinity, demMax = -Infinity;
for (let gz = 0; gz < HM_SIZE; gz++) {
  const z = -HALF_WORLD + (gz / (HM_SIZE - 1)) * WORLD_SIZE;
  const lat = CENTER_LAT - z / M_PER_DEG_LAT;
  const rowOff = gz * HM_SIZE;
  for (let gx = 0; gx < HM_SIZE; gx++) {
    const x = -HALF_WORLD + (gx / (HM_SIZE - 1)) * WORLD_SIZE;
    const lon = CENTER_LON + x / M_PER_DEG_LON;
    const h = sampleRawTerrariumBicubic(lat, lon);
    terrainHeight[rowOff + gx] = h;
    if (h < demMin) demMin = h;
    if (h > demMax) demMax = h;
  }
}
console.log(`  原始 DEM 海拔范围: ${demMin.toFixed(1)}m ~ ${demMax.toFixed(1)}m`);

function sampleGrid(grid, x, z) {
  const u = ((x + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1);
  const v = ((z + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1);
  const ix = Math.max(0, Math.min(HM_SIZE - 2, Math.floor(u)));
  const iz = Math.max(0, Math.min(HM_SIZE - 2, Math.floor(v)));
  const fx = Math.max(0, Math.min(1, u - ix));
  const fz = Math.max(0, Math.min(1, v - iz));
  const i00 = iz * HM_SIZE + ix;
  const h00 = grid[i00];
  const h10 = grid[i00 + 1];
  const h01 = grid[i00 + HM_SIZE];
  const h11 = grid[i00 + HM_SIZE + 1];
  return (h00 + (h10 - h00) * fx) * (1 - fz) + (h01 + (h11 - h01) * fx) * fz;
}

// 3. 解析 OSM 雪道与缆车
console.log('3/7 解析 OSM 雪道、缆车与山峰...');
const osm = JSON.parse(readFileSync(path.join(CACHE_DIR, 'osm-beidahu.json'), 'utf8'));
const nodeMap = new Map();
const wayMap = new Map();
for (const el of osm.elements) {
  if (el.type === 'node') nodeMap.set(el.id, el);
  else if (el.type === 'way') wayMap.set(el.id, el);
}

const D14_UPPER_ID = 1245451204;
const D14_LOWER_ID = 917201349;

function normalizeDiff(diff) {
  if (diff === 'novice' || diff === 'easy') return 'easy';
  if (diff === 'advanced' || diff === 'expert' || diff === 'freeride') return 'advanced';
  return 'intermediate';
}

function trailHalfWidth(name, diff, isHero) {
  if (isHero) return 27;
  if (/阳光大道/.test(name)) return 40;
  if (/星光大道|南楼大道|逍遥大道/.test(name)) return 23;
  if (diff === 'easy') return 21;
  if (diff === 'advanced') return 18;
  return 21;
}

function resamplePolyline(pts, stepM = 8) {
  if (pts.length < 2) return pts;
  const out = [{ ...pts[0] }];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 0.01) continue;
    let d = stepM - carry;
    while (d <= segLen) {
      const t = d / segLen;
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      d += stepM;
    }
    carry = segLen - (d - stepM);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - out[out.length - 1].x, last.z - out[out.length - 1].z) > 1) {
    out.push({ ...last });
  }
  return out;
}

function smoothXZ(pts, iterations = 2) {
  let cur = pts.map((p) => ({ ...p }));
  for (let it = 0; it < iterations; it++) {
    const nxt = cur.map((p) => ({ ...p }));
    for (let i = 1; i < cur.length - 1; i++) {
      nxt[i].x = cur[i - 1].x * 0.25 + cur[i].x * 0.5 + cur[i + 1].x * 0.25;
      nxt[i].z = cur[i - 1].z * 0.25 + cur[i].z * 0.5 + cur[i + 1].z * 0.25;
    }
    cur = nxt;
  }
  return cur;
}

function buildSmoothProfile(pts, isHero) {
  const elevs = pts.map((p) => sampleGrid(terrainHeight, p.x, p.z));
  if (elevs[0] < elevs[elevs.length - 1]) {
    pts.reverse();
    elevs.reverse();
  }
  const win = isHero ? 6 : 3;
  const sm = new Float32Array(elevs.length);
  for (let i = 0; i < elevs.length; i++) {
    let sum = 0, wsum = 0;
    for (let k = -win; k <= win; k++) {
      const j = Math.max(0, Math.min(elevs.length - 1, i + k));
      const w = win + 1 - Math.abs(k);
      sum += elevs[j] * w;
      wsum += w;
    }
    sm[i] = sum / wsum;
  }
  sm[0] = elevs[0];
  for (let i = 1; i < sm.length; i++) {
    const ds = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const maxAllowed = sm[i - 1] - ds * (isHero ? 0.095 : 0.055);
    if (sm[i] > maxAllowed) sm[i] = maxAllowed;
  }
  const endDiff = elevs[elevs.length - 1] - sm[sm.length - 1];
  if (Math.abs(endDiff) > 2 && endDiff > 0) {
    for (let i = 1; i < sm.length; i++) {
      const t = i / (sm.length - 1);
      sm[i] += endDiff * t * 0.55;
    }
    for (let i = 1; i < sm.length; i++) {
      const ds = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      const maxAllowed = sm[i - 1] - ds * 0.06;
      if (sm[i] > maxAllowed) sm[i] = maxAllowed;
    }
  }
  return pts.map((p, i) => ({ x: p.x, y: sm[i], z: p.z }));
}

const PRIORITY_BRANCH_NAMES = new Set([
  'D14青云大道',
  'D16',
  'D15逍遥大道',
  'D9',
  'D12',
  'D13闪电道',
  'D11',
  'D10',
  'D17',
  'D18',
  'D25',
  'D26',
  'D27',
  'D28',
  '挑战者之路',
  '直9',
  '林海雪原',
]);

function inferTargetBase(name, endX, endZ) {
  if (/D24|D25|D26|D27|D28|D29|D30/.test(name)) return 'Base-4 · M索山谷';
  if (/D16|D18|D20|D21|D22|D23/.test(name)) return 'Base-3 · J索酒店群';
  if (/D17|D19/.test(name)) return 'Base-2 · 北美时光(H/K索)';
  if (endX < -1600) return 'Base-4 · M索山谷';
  if (endZ < -800 && endX < -700) return 'Base-3 · J索酒店群';
  if (endZ < -600 && endX < -450) return 'Base-2 · 北美时光(H/K索)';
  return 'Base-1 · 奥体中心(G/E/C索)';
}

const rawTrails = [];

const wUpper = wayMap.get(D14_UPPER_ID);
const wLower = wayMap.get(D14_LOWER_ID);
if (!wUpper || !wLower) throw new Error('OSM 中缺少 D14 青云大道核心分段');
const d14NodeIds = [...wUpper.nodes, ...wLower.nodes.slice(1)];
const d14RawPts = d14NodeIds
  .map((id) => nodeMap.get(id))
  .filter(Boolean)
  .map((nd) => llToXZ(nd.lat, nd.lon));
const d14Dense = buildSmoothProfile(smoothXZ(resamplePolyline(d14RawPts, 8), 2), true);
rawTrails.push({
  id: 'd14-qingyun',
  osmId: D14_LOWER_ID,
  name: 'D14 青云大道',
  code: 'D14',
  difficulty: 'intermediate',
  isHero: true,
  isBranch: false,
  carvePriority: 3,
  halfWidth: 27,
  targetBase: 'Base-1 · 奥体中心(G索下站)',
  densePts: d14Dense,
});

for (const el of osm.elements) {
  if (el.type !== 'way' || !el.tags?.['piste:type']) continue;
  if (el.id === D14_UPPER_ID || el.id === D14_LOWER_ID) continue;
  if (el.tags['piste:type'] !== 'downhill' && el.tags['piste:type'] !== 'connection') continue;
  const rawPts = (el.nodes || [])
    .map((id) => nodeMap.get(id))
    .filter(Boolean)
    .map((nd) => llToXZ(nd.lat, nd.lon));
  if (rawPts.length < 2) continue;

  let len = 0;
  for (let i = 1; i < rawPts.length; i++) {
    len += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].z - rawPts[i - 1].z);
  }
  const name = (el.tags.name || el.tags['piste:name'] || '').trim();
  if (len < 80 && !name) continue;

  const diff = normalizeDiff(el.tags['piste:difficulty'] || '');
  const isPriorityBranch = PRIORITY_BRANCH_NAMES.has(name);
  const resampled = resamplePolyline(rawPts, isPriorityBranch ? 10 : 22);
  const densePts = buildSmoothProfile(smoothXZ(resampled, 1), false);
  const codeMatch = name.match(/^([DH]\d+|直9)/i);
  const last = densePts[densePts.length - 1];

  rawTrails.push({
    id: `osm-${el.id}`,
    osmId: el.id,
    name: name || '雪道引线',
    code: codeMatch ? codeMatch[1].toUpperCase() : '',
    difficulty: diff,
    isHero: false,
    isBranch: isPriorityBranch,
    carvePriority: isPriorityBranch ? 2 : 1,
    halfWidth: trailHalfWidth(name, diff, false),
    targetBase: inferTargetBase(name, last.x, last.z),
    densePts,
  });
}

// 4. 在 2049x2049 精度下雕刻雪道横断面 + 道边压雪埂 + 距离场
console.log(`4/7 高精雕刻 70 条雪道与道边雪埂（2049x2049, 4m/格）...`);
const carveAccH = new Float64Array(HM_SIZE * HM_SIZE);
const carveAccW = new Float64Array(HM_SIZE * HM_SIZE);
const trailMask = new Float32Array(HM_SIZE * HM_SIZE);
const heroMask = new Float32Array(HM_SIZE * HM_SIZE);
const distField = new Float32Array(HM_SIZE * HM_SIZE).fill(999);

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

for (const tr of rawTrails) {
  const hw = tr.halfWidth;
  const blendOut = tr.isHero ? 24 : tr.carvePriority === 2 ? 18 : 14;
  const maxR = hw + blendOut + 36;
  const pts = tr.densePts;
  const prioWeight = tr.isHero ? 7.0 : tr.carvePriority === 2 ? 2.8 : 1.0;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const abx = b.x - a.x, abz = b.z - a.z;
    const abLen2 = abx * abx + abz * abz;
    if (abLen2 < 1e-4) continue;

    const minX = Math.min(a.x, b.x) - maxR;
    const maxX = Math.max(a.x, b.x) + maxR;
    const minZ = Math.min(a.z, b.z) - maxR;
    const maxZ = Math.max(a.z, b.z) + maxR;

    const gx0 = Math.max(0, Math.floor(((minX + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1)));
    const gx1 = Math.min(HM_SIZE - 1, Math.ceil(((maxX + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1)));
    const gz0 = Math.max(0, Math.floor(((minZ + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1)));
    const gz1 = Math.min(HM_SIZE - 1, Math.ceil(((maxZ + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1)));

    for (let gz = gz0; gz <= gz1; gz++) {
      const wz = -HALF_WORLD + (gz / (HM_SIZE - 1)) * WORLD_SIZE;
      const rowOff = gz * HM_SIZE;
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = -HALF_WORLD + (gx / (HM_SIZE - 1)) * WORLD_SIZE;
        let t = ((wx - a.x) * abx + (wz - a.z) * abz) / abLen2;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const cx = a.x + abx * t;
        const cz = a.z + abz * t;
        const dist = Math.hypot(wx - cx, wz - cz);
        if (dist > maxR) continue;

        const idx = rowOff + gx;
        const edgeDist = Math.max(0, dist - hw);
        if (edgeDist < distField[idx]) distField[idx] = edgeDist;

        const pm = 1 - smoothstep(hw - 2.5, hw + 2.5, dist);
        if (pm > trailMask[idx]) trailMask[idx] = pm;
        if (tr.isHero && pm > heroMask[idx]) heroMask[idx] = pm;

        if (dist < hw + blendOut) {
          const targetY = a.y + (b.y - a.y) * t;
          // 清晰的压雪道边雪埂（berm 宽 4m、高 0.95m），仅在道外缘抬起
          const berm =
            tr.isHero || tr.carvePriority === 2
              ? Math.exp(-Math.pow((dist - (hw + 3.2)) / 3.8, 2)) * (tr.isHero ? 1.0 : 0.65)
              : 0;
          const influence = 1 - smoothstep(hw * 0.92, hw + blendOut, dist);
          const w = influence * prioWeight;
          carveAccH[idx] += (targetY + berm) * w;
          carveAccW[idx] += w;
        }
      }
    }
  }
}

// 合成最终 2049x2049 高度场，并对道外自然山坡叠加细微山脊雪岭微地貌（绝不触碰雪道面）
const bakedHeight = new Float32Array(HM_SIZE * HM_SIZE);
for (let gz = 0; gz < HM_SIZE; gz++) {
  const wz = -HALF_WORLD + (gz / (HM_SIZE - 1)) * WORLD_SIZE;
  const rowOff = gz * HM_SIZE;
  for (let gx = 0; gx < HM_SIZE; gx++) {
    const idx = rowOff + gx;
    const baseH = terrainHeight[idx];
    const w = carveAccW[idx];
    let h = baseH;
    if (w > 0) {
      const carvedH = carveAccH[idx] / w;
      const alpha = Math.min(1, w / (w + 0.25));
      const coreBoost = Math.max(alpha, trailMask[idx] * 0.985);
      h = baseH * (1 - coreBoost) + carvedH * coreBoost;
    }
    // 仅在距离所有雪道 > 12m 的自然山体叠加 ±1.4m 的细微山脊沟壑（强化远山与林间立体感）
    const df = distField[idx];
    if (df > 12) {
      const wx = -HALF_WORLD + (gx / (HM_SIZE - 1)) * WORLD_SIZE;
      const blend = Math.min(1, (df - 12) / 30);
      h += ridgeFbm(wx, wz) * 2.4 * blend;
    }
    bakedHeight[idx] = h;
  }
}

// 回写每条雪道精确贴地坐标（D14 与重点支道保留高密度控制点供前端直接构建 2.5m 高精压雪道面与 B-Net 拦网）
const exportedTrails = rawTrails.map((tr) => {
  const step = tr.isHero ? 1 : tr.isBranch ? 2 : 3;
  const pts = [];
  let totalLen = 0;
  for (let i = 0; i < tr.densePts.length; i++) {
    if (i === 0 || i === tr.densePts.length - 1 || i % step === 0) {
      const p = tr.densePts[i];
      const y = sampleGrid(bakedHeight, p.x, p.z);
      if (pts.length > 0) {
        const prev = pts[pts.length - 1];
        totalLen += Math.hypot(p.x - prev[0], p.z - prev[2]);
      }
      pts.push([+p.x.toFixed(1), +y.toFixed(2), +p.z.toFixed(1)]);
    }
  }
  return {
    id: tr.id,
    name: tr.name,
    code: tr.code,
    difficulty: tr.difficulty,
    isHero: tr.isHero,
    isBranch: tr.isBranch,
    halfWidth: tr.halfWidth,
    lengthM: Math.round(totalLen),
    elevStart: Math.round(pts[0][1]),
    elevEnd: Math.round(pts[pts.length - 1][1]),
    targetBase: tr.targetBase,
    points: pts,
  };
});

// D14 质量自检
const d14Export = exportedTrails[0];
let maxSlopeDeg = 0, minSlopeDeg = 90, maxCrossDeg = 0;
for (let i = 1; i < d14Export.points.length; i++) {
  const a = d14Export.points[i - 1], b = d14Export.points[i];
  const ds = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (ds < 1) continue;
  const slopeDeg = (Math.atan2(a[1] - b[1], ds) * 180) / Math.PI;
  if (slopeDeg > maxSlopeDeg) maxSlopeDeg = slopeDeg;
  if (slopeDeg < minSlopeDeg) minSlopeDeg = slopeDeg;
  const rx = -(b[2] - a[2]) / ds, rz = (b[0] - a[0]) / ds;
  const mx = (a[0] + b[0]) * 0.5, mz = (a[2] + b[2]) * 0.5;
  const hl = sampleGrid(bakedHeight, mx - rx * 12, mz - rz * 12);
  const hr = sampleGrid(bakedHeight, mx + rx * 12, mz + rz * 12);
  const cDeg = (Math.atan2(Math.abs(hr - hl), 24) * 180) / Math.PI;
  if (cDeg > maxCrossDeg) maxCrossDeg = cDeg;
}
console.log(
  `  D14 质量自检: 全长 ${d14Export.lengthM}m, 海拔 ${d14Export.elevStart}m→${d14Export.elevEnd}m, 纵坡 ${minSlopeDeg.toFixed(1)}°~${maxSlopeDeg.toFixed(1)}°, 最大横坡 ${maxCrossDeg.toFixed(1)}°`
);

// D14 沿线 6 大核心岔口（增加精确开口侧向标记供 B-Net 拦网开口与 V 型分流网自动摆放）
function pointAtD14Dist(targetDist) {
  const pts = d14Export.points;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (acc + seg >= targetDist || i === pts.length - 1) {
      const t = seg > 0 ? Math.max(0, Math.min(1, (targetDist - acc) / seg)) : 0;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[2] + (b[2] - a[2]) * t;
      const y = sampleGrid(bakedHeight, x, z);
      const dx = (b[0] - a[0]) / (seg || 1);
      const dz = (b[2] - a[2]) / (seg || 1);
      return { x: +x.toFixed(1), y: +y.toFixed(2), z: +z.toFixed(1), dx: +dx.toFixed(3), dz: +dz.toFixed(3) };
    }
    acc += seg;
  }
}

const d14Junctions = [
  {
    id: 'J0',
    code: 'J0',
    name: '大顶子山顶门发车台',
    distM: 42,
    openSides: ['left', 'right'],
    splitterSide: 'right',
    ...pointAtD14Dist(42),
    signHeader: '顶门驿站 · G索 / M索上站 (1207m)',
    branches: [
      { dir: 'straight', label: 'D14 青云大道', level: 'intermediate', dest: '直行主干 → H索枢纽 / 奥体中心', recommended: true },
      { dir: 'right', label: 'D13 闪电道 / F索引线', level: 'easy', dest: '右切绿道绕行或跨区去大顶子山/中区' },
      { dir: 'left', label: 'D28 → M索山谷', level: 'intermediate', dest: '左侧下往 Base-4 M索底站' },
    ],
    hudHint: '大顶子山顶门出发！两侧橙红防护网标明雪道边界，注意「靠右回奥体大厅、靠左去北美时光/M索」。',
  },
  {
    id: 'J1',
    code: 'J1',
    name: '高位分流口（D9 / K索）',
    distM: 515,
    openSides: ['right'],
    splitterSide: 'right',
    ...pointAtD14Dist(515),
    signHeader: '高位分流口 · 海拔 1119m',
    branches: [
      { dir: 'straight', label: 'D14 青云大道', level: 'intermediate', dest: '保持直行主道', recommended: true },
      { dir: 'right', label: '⚠ D9 九号道 (黑)', level: 'advanced', dest: '高级陡坡直冲奥体中心 G索' },
      { dir: 'left', label: 'K索上站汇入', level: 'lift', dest: '左侧缆车来人注意避让' },
    ],
    hudHint: '前方高位岔口！右侧拦网开口通往 D9 九号道（高级陡坡），顺主道防护网直行留在 D14 青云大道。',
  },
  {
    id: 'J2',
    code: 'J2',
    name: '中上段岔口（D12 分流）',
    distM: 755,
    openSides: ['right'],
    splitterSide: 'right',
    ...pointAtD14Dist(755),
    signHeader: '中上段岔口 · 海拔 1061m',
    branches: [
      { dir: 'straight', label: 'D14 青云大道', level: 'intermediate', dest: '直行前往 H索超级枢纽', recommended: true },
      { dir: 'right', label: '⚠ D12 高级道 (黑)', level: 'advanced', dest: '陡坡直下奥体中心' },
    ],
    hudHint: '前方中上段岔口：右侧 V 型分流网外切出 D12 黑道，直行继续享受 D14 压雪宽道。',
  },
  {
    id: 'J3',
    code: 'J3',
    name: 'H索上站超级十字枢纽',
    distM: 1320,
    openSides: ['left', 'right'],
    splitterSide: 'left',
    ...pointAtD14Dist(1320),
    signHeader: 'H索超级枢纽 · 认路关键口',
    branches: [
      { dir: 'straight', label: 'D14 青云大道主线', level: 'intermediate', dest: '继续直行 → 前方分流 D16/奥体', recommended: true },
      { dir: 'right', label: '★ D15 逍遥大道 (绿)', level: 'easy', dest: '平缓林间道回奥体中心 / 北美时光' },
      { dir: 'left', label: '⚠ D25/D26/D27 → M索', level: 'advanced', dest: '滑入 M索山谷无法平滑回大厅！' },
    ],
    hudHint: '核心枢纽！右侧开口进 D15 逍遥绿道回大厅；左侧开口通往 D25/D26/D27 去 M索山谷，注意别拐错！',
  },
  {
    id: 'J4',
    code: 'J4',
    name: '青云大弯分流口（奥体 vs 北美时光）',
    distM: 1565,
    openSides: ['left'],
    splitterSide: 'left',
    ...pointAtD14Dist(1565),
    signHeader: '山脚方向总分流 · 823m',
    branches: [
      { dir: 'right', label: '★ D14 下段 → 奥体中心', level: 'intermediate', dest: '顺大弯右转直回 Base-1 G索大厅', recommended: true },
      { dir: 'left', label: 'D16 → 北美时光 / J索', level: 'intermediate', dest: '左直下切往 Base-2/3 酒店区' },
    ],
    hudHint: '最关键山脚分流口！顺拦网大右弯回「奥体中心 G索大厅」；左侧开口切入 D16 去「北美时光 / J索」！',
  },
  {
    id: 'J5',
    code: 'J5',
    name: '末段汇流与冲线区（奥体主广场）',
    distM: 2530,
    openSides: ['left'],
    splitterSide: 'left',
    ...pointAtD14Dist(2530),
    signHeader: '奥体中心主广场 · 前方 400m 终点',
    branches: [
      { dir: 'straight', label: 'Base-1 奥体中心 (G/E/C索)', level: 'easy', dest: '减速控速，前方抵达雪具大厅', recommended: true },
      { dir: 'left', label: 'D11 黑道汇入', level: 'advanced', dest: '注意左侧高速汇入雪友' },
    ],
    hudHint: '进入奥体中心末段！注意左侧 D11 汇入开口，稳住速度冲向 G索下站终点广场！',
  },
];

// 5. 解析缆车与地标
const exportedLifts = [];
for (const el of osm.elements) {
  if (el.type !== 'way' || !el.tags?.aerialway) continue;
  const type = el.tags.aerialway;
  if (type === 'station') continue;
  const rawPts = (el.nodes || [])
    .map((id) => nodeMap.get(id))
    .filter(Boolean)
    .map((nd) => llToXZ(nd.lat, nd.lon));
  if (rawPts.length < 2) continue;
  const pts = rawPts.map((p) => [
    +p.x.toFixed(1),
    +sampleGrid(bakedHeight, p.x, p.z).toFixed(2),
    +p.z.toFixed(1),
  ]);
  if (pts[0][1] > pts[pts.length - 1][1]) pts.reverse();
  exportedLifts.push({
    id: `lift-${el.id}`,
    name: (el.tags.name || '索道').trim(),
    type,
    elevStart: Math.round(pts[0][1]),
    elevEnd: Math.round(pts[pts.length - 1][1]),
    points: pts,
  });
}

const peaks = [
  { name: '南楼山 1404.8m', ...llToXZ(43.411858, 126.654279), elev: 1405 },
  { name: '大顶子山 1200m', ...llToXZ(43.398453, 126.606595), elev: 1214 },
  { name: '顶门驿站 (G/M索)', ...llToXZ(43.3996, 126.6046), elev: 1207 },
].map((pk) => ({
  name: pk.name,
  x: +pk.x.toFixed(1),
  y: +sampleGrid(bakedHeight, pk.x, pk.z).toFixed(1),
  z: +pk.z.toFixed(1),
  elev: pk.elev,
}));

const baseAreas = [
  { id: 'base-1', name: 'Base-1 奥体中心 (G/E/C索)', ...llToXZ(43.4173, 126.6140) },
  { id: 'base-2', name: 'Base-2 北美时光 (H/K索)', ...llToXZ(43.4202, 126.6078) },
  { id: 'base-3', name: 'Base-3 J索酒店群', ...llToXZ(43.4235, 126.6019) },
  { id: 'base-4', name: 'Base-4 M索山谷', ...llToXZ(43.4167, 126.5878) },
].map((b) => ({
  id: b.id,
  name: b.name,
  x: +b.x.toFixed(1),
  y: +sampleGrid(bakedHeight, b.x, b.z).toFixed(1),
  z: +b.z.toFixed(1),
}));

// 6. 编码 heightmap.png (2049x2049 RG16)、normalmap.png (1024x1024 切线空间法线 + 烘焙山脊阴影 AO)、splatmap.png
console.log('5/7 编码 2049×2049 高度图、1024×1024 烘焙法线阴影图与权重图...');
// heightmap.png 采用 2049×2049 RG16（低 3 bit 归零保留 13-bit = 12.7cm 垂直精度，大幅提升 PNG 无损压缩率）
const hmRgb = new Uint8Array(HM_SIZE * HM_SIZE * 3);
for (let i = 0; i < HM_SIZE * HM_SIZE; i++) {
  const norm = Math.max(0, Math.min(1, (bakedHeight[i] - MIN_ELEV) / ELEV_RANGE));
  const u16 = (Math.round(norm * 8191) << 3) & 0xffff;
  hmRgb[i * 3] = (u16 >> 8) & 0xff;
  hmRgb[i * 3 + 1] = u16 & 0xff;
  hmRgb[i * 3 + 2] = 0;
}
writeFileSync(path.join(OUT_DIR, 'heightmap.png'), encodePng(HM_SIZE, HM_SIZE, hmRgb, 3));

// 烘焙全山法线与山脊环境光遮蔽/坡度阴影贴图 normalmap.png (1024x1024 RGBA)
// R/G/B = 标准切线空间法线 (Three.js MeshStandardMaterial normalMap 直接可用), A = 烘焙山脊阴影/AO (0..255)
const normRgba = new Uint8Array(NORMAL_SIZE * NORMAL_SIZE * 4);
const cellM = WORLD_SIZE / (HM_SIZE - 1); // 4.0m
// 太阳主方向（清晨东南暖阳，低仰角约 26°，最大化山体立体感）
const sunX = 0.62, sunY = 0.44, sunZ = 0.65;
const sunLen = Math.hypot(sunX, sunY, sunZ);
const sDirX = sunX / sunLen, sDirY = sunY / sunLen, sDirZ = sunZ / sunLen;

for (let gz = 0; gz < NORMAL_SIZE; gz++) {
  const hRow = Math.min(HM_SIZE - 2, Math.max(1, Math.round((gz / (NORMAL_SIZE - 1)) * (HM_SIZE - 1))));
  for (let gx = 0; gx < NORMAL_SIZE; gx++) {
    const hCol = Math.min(HM_SIZE - 2, Math.max(1, Math.round((gx / (NORMAL_SIZE - 1)) * (HM_SIZE - 1))));
    const idx = hRow * HM_SIZE + hCol;
    const hL = bakedHeight[idx - 1];
    const hR = bakedHeight[idx + 1];
    const hU = bakedHeight[idx - HM_SIZE];
    const hD = bakedHeight[idx + HM_SIZE];

    // 世界空间法线 (Y-up): (-dh/dx, 1, -dh/dz)
    const dhdx = (hR - hL) / (2 * cellM);
    const dhdz = (hD - hU) / (2 * cellM);
    // 略微增强道外山体法线对比度让山脊棱角更利落
    const boost = trailMask[idx] > 0.2 ? 1.0 : 1.35;
    let nx = -dhdx * boost;
    let ny = 1.0;
    let nz = -dhdz * boost;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen; ny /= nLen; nz /= nLen;

    // 切线空间映射（平面水平展开 +X=Tangent, -Z=Bitangent, +Y=Normal）：
    // tsX = nx, tsY = -nz, tsZ = ny
    const tsX = nx;
    const tsY = -nz;
    const tsZ = ny;

    // 多半径局部曲率 AO + 山体方向坡影（让山谷微暗、山脊亮雪透出高级层次）
    const rBig = 6; // 24m 范围局部凹凸度
    const hAvg =
      (bakedHeight[Math.max(0, hRow - rBig) * HM_SIZE + hCol] +
        bakedHeight[Math.min(HM_SIZE - 1, hRow + rBig) * HM_SIZE + hCol] +
        bakedHeight[hRow * HM_SIZE + Math.max(0, hCol - rBig)] +
        bakedHeight[hRow * HM_SIZE + Math.min(HM_SIZE - 1, hCol + rBig)]) *
      0.25;
    const cavity = Math.max(-1, Math.min(1, (bakedHeight[idx] - hAvg) / 14));
    const sunDot = Math.max(0, nx * sDirX + ny * sDirY + nz * sDirZ);
    const aoVal = Math.max(0.45, Math.min(1.0, 0.78 + cavity * 0.16 + (sunDot - 0.45) * 0.22));

    const ni = (gz * NORMAL_SIZE + gx) * 4;
    normRgba[ni] = Math.round((tsX * 0.5 + 0.5) * 63) << 2;
    normRgba[ni + 1] = Math.round((tsY * 0.5 + 0.5) * 63) << 2;
    normRgba[ni + 2] = Math.round((tsZ * 0.5 + 0.5) * 63) << 2;
    normRgba[ni + 3] = Math.round(aoVal * 63) << 2;
  }
}
writeFileSync(path.join(OUT_DIR, 'normalmap.png'), encodePng(NORMAL_SIZE, NORMAL_SIZE, normRgba, 4));

// Splatmap RGBA: R=压雪道, G=雾凇森林, B=陡崖岩石, A=距雪道软边界权重(255=道内, 0=离道>60m)
const splatRgba = new Uint8Array(SPLAT_SIZE * SPLAT_SIZE * 4);
for (let gz = 0; gz < SPLAT_SIZE; gz++) {
  const hRow = Math.min(HM_SIZE - 1, Math.round((gz / (SPLAT_SIZE - 1)) * (HM_SIZE - 1)));
  for (let gx = 0; gx < SPLAT_SIZE; gx++) {
    const hCol = Math.min(HM_SIZE - 1, Math.round((gx / (SPLAT_SIZE - 1)) * (HM_SIZE - 1)));
    const hi = hRow * HM_SIZE + hCol;
    const pm = trailMask[hi];
    const df = distField[hi];

    const hx0 = bakedHeight[hRow * HM_SIZE + Math.max(0, hCol - 1)];
    const hx1 = bakedHeight[hRow * HM_SIZE + Math.min(HM_SIZE - 1, hCol + 1)];
    const hz0 = bakedHeight[Math.max(0, hRow - 1) * HM_SIZE + hCol];
    const hz1 = bakedHeight[Math.min(HM_SIZE - 1, hRow + 1) * HM_SIZE + hCol];
    const slope = Math.hypot(hx1 - hx0, hz1 - hz0) / (2 * cellM);

    const rock = Math.max(0, Math.min(1, (slope - 0.52) * 2.4)) * (1 - pm);
    const forest = (1 - pm) * (df > 5 ? 1 : df / 5) * (1 - rock);
    const softBoundary = Math.max(0, Math.min(1, 1 - df / 60));

    const si = (gz * SPLAT_SIZE + gx) * 4;
    splatRgba[si] = Math.round(pm * 255);
    splatRgba[si + 1] = Math.round(forest * 255);
    splatRgba[si + 2] = Math.round(rock * 255);
    splatRgba[si + 3] = Math.round(softBoundary * 255);
  }
}
writeFileSync(path.join(OUT_DIR, 'splatmap.png'), encodePng(SPLAT_SIZE, SPLAT_SIZE, splatRgba, 4));

// 7. 生成全山雾凇林 trees.bin（严格离雪道外缘 ≥ 9m，绝不与 B-Net 防护网重叠或侵入雪道）
console.log('6/7 生成雾凇松林 trees.bin...');
let seed = 20261221;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

const treeRecords = [];
const MAX_TREES = 12000;
let attempts = 0;
while (treeRecords.length < MAX_TREES && attempts < 140000) {
  attempts++;
  let x, z;
  if (rand() < 0.74) {
    x = -2600 + rand() * 5200;
    z = -2000 + rand() * 4400;
  } else {
    x = -3800 + rand() * 7600;
    z = -3800 + rand() * 7600;
  }
  const gx = Math.round(((x + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1));
  const gz = Math.round(((z + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1));
  if (gx < 2 || gx >= HM_SIZE - 2 || gz < 2 || gz >= HM_SIZE - 2) continue;
  const idx = gz * HM_SIZE + gx;

  if (trailMask[idx] > 0.01 || distField[idx] < 9.5) continue;

  const y = sampleGrid(bakedHeight, x, z);
  if (y < 520 || y > 1385) continue;

  const hx = bakedHeight[idx + 1] - bakedHeight[idx - 1];
  const hz = bakedHeight[idx + HM_SIZE] - bakedHeight[idx - HM_SIZE];
  if (Math.hypot(hx, hz) / (2 * cellM) > 0.85) continue;

  const nearBoost = distField[idx] < 160 ? 0.94 : 0.42;
  if (rand() > nearBoost) continue;

  const scale = Math.round((0.75 + rand() * 0.9) * 100);
  const rotByte = Math.floor(rand() * 256);
  const yQuant = Math.max(0, Math.min(65535, Math.round(((y - MIN_ELEV) / ELEV_RANGE) * 65535)));
  treeRecords.push({ x: Math.round(x), z: Math.round(z), yq: yQuant, scale, rot: rotByte });
}

const treeBuf = Buffer.alloc(treeRecords.length * 8);
for (let i = 0; i < treeRecords.length; i++) {
  const t = treeRecords[i];
  const off = i * 8;
  treeBuf.writeInt16LE(t.x, off);
  treeBuf.writeInt16LE(t.z, off + 2);
  treeBuf.writeUInt16LE(t.yq, off + 4);
  treeBuf.writeUInt8(t.scale, off + 6);
  treeBuf.writeUInt8(t.rot, off + 7);
}
writeFileSync(path.join(OUT_DIR, 'trees.bin'), treeBuf);

// 8. 写出 trails.json, lifts.json, manifest.json
console.log('7/7 写出 JSON 与元数据...');
writeFileSync(
  path.join(OUT_DIR, 'trails.json'),
  JSON.stringify({ heroTrailId: 'd14-qingyun', trails: exportedTrails, d14Junctions }),
  'utf8'
);
writeFileSync(path.join(OUT_DIR, 'lifts.json'), JSON.stringify({ lifts: exportedLifts }), 'utf8');

const manifest = {
  version: '0.1.5',
  resort: '北大湖滑雪度假区',
  heroTrailId: 'd14-qingyun',
  heroTrailName: 'D14 青云大道',
  demSource: `${tileDirName} (z=${tilesMeta.z}) -> ${HM_SIZE}x${HM_SIZE} RG16 (4.0m/texel)`,
  worldSizeM: WORLD_SIZE,
  heightmapSize: HM_SIZE,
  splatmapSize: SPLAT_SIZE,
  normalmapSize: NORMAL_SIZE,
  minElevM: MIN_ELEV,
  maxElevM: MAX_ELEV,
  centerLatLon: [CENTER_LAT, CENTER_LON],
  treeCount: treeRecords.length,
  trailCount: exportedTrails.length,
  liftCount: exportedLifts.length,
  peaks,
  baseAreas,
  attribution: 'Terrain: AWS Terrain Tiles z14 (Terrarium) · Trails & Lifts: © OpenStreetMap contributors / OpenSkiMap (ODbL)',
};
writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

const outFiles = ['manifest.json', 'heightmap.png', 'normalmap.png', 'splatmap.png', 'trails.json', 'lifts.json', 'trees.bin'];
let totalBytes = 0;
console.log('\n✓ V0.1.5 高精烘焙完成，产物清单 (data/sim/beidahu/):');
for (const f of outFiles) {
  const sz = statSync(path.join(OUT_DIR, f)).size;
  totalBytes += sz;
  console.log(`  - ${f.padEnd(16)} ${(sz / 1024).toFixed(1).padStart(7)} KB`);
}
console.log(`  合计原始体积: ${(totalBytes / 1024).toFixed(1)} KB (树木 ${treeRecords.length} 棵 / 雪道 ${exportedTrails.length} 条 / 索道 ${exportedLifts.length} 条)`);
