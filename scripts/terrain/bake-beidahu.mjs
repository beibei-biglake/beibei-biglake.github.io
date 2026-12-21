#!/usr/bin/env node
/**
 * 北大湖全山 3D 地形与雪道离线烘焙脚本（零第三方依赖，Node >= 18）
 * 输入：.local-ref/raw-cache/（Terrarium z13 瓦片 + OSM JSON）
 * 输出：data/sim/beidahu/（manifest.json, heightmap.png, splatmap.png, trails.json, lifts.json, trees.bin）
 * 用法：node scripts/terrain/bake-beidahu.mjs
 */
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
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
const HM_SIZE = 1025; // ~8m/格，兼顾体积与精度
const SPLAT_SIZE = 1024;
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

// 1. 加载 Terrarium 高程瓦片
console.log('1/6 加载高程瓦片...');
const tilesMeta = JSON.parse(readFileSync(path.join(CACHE_DIR, 'terrarium-z13', 'tiles.json'), 'utf8'));
const tileMap = new Map();
for (const t of tilesMeta.tiles) {
  const buf = readFileSync(path.join(CACHE_DIR, 'terrarium-z13', t.file));
  tileMap.set(`${t.x}_${t.y}`, decodePng(buf));
}

function sampleRawTerrarium(lat, lon) {
  const z = tilesMeta.z;
  const n = 2 ** z;
  const xFloat = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const gx = xFloat * 256 - 0.5;
  const gy = yFloat * 256 - 0.5;
  const ix0 = Math.floor(gx);
  const iy0 = Math.floor(gy);
  const fx = gx - ix0;
  const fy = gy - iy0;

  function pxElev(pxGlobal, pyGlobal) {
    const tx = Math.floor(pxGlobal / 256);
    const ty = Math.floor(pyGlobal / 256);
    const tile = tileMap.get(`${tx}_${ty}`);
    if (!tile) return 520;
    const lx = ((pxGlobal % 256) + 256) % 256;
    const ly = ((pyGlobal % 256) + 256) % 256;
    const idx = (ly * tile.width + lx) * tile.channels;
    return tile.data[idx] * 256 + tile.data[idx + 1] + tile.data[idx + 2] / 256 - 32768;
  }

  const h00 = pxElev(ix0, iy0);
  const h10 = pxElev(ix0 + 1, iy0);
  const h01 = pxElev(ix0, iy0 + 1);
  const h11 = pxElev(ix0 + 1, iy0 + 1);
  const h0 = h00 + (h10 - h00) * fx;
  const h1 = h01 + (h11 - h01) * fx;
  return h0 + (h1 - h0) * fy;
}

// 生成基础高度场 Float32Array [row * HM_SIZE + col]
const baseHeight = new Float32Array(HM_SIZE * HM_SIZE);
let demMin = Infinity, demMax = -Infinity;
for (let gz = 0; gz < HM_SIZE; gz++) {
  const z = -HALF_WORLD + (gz / (HM_SIZE - 1)) * WORLD_SIZE;
  for (let gx = 0; gx < HM_SIZE; gx++) {
    const x = -HALF_WORLD + (gx / (HM_SIZE - 1)) * WORLD_SIZE;
    const { lat, lon } = xzToLL(x, z);
    const h = sampleRawTerrarium(lat, lon);
    baseHeight[gz * HM_SIZE + gx] = h;
    if (h < demMin) demMin = h;
    if (h > demMax) demMax = h;
  }
}
console.log(`  原始 DEM 海拔范围: ${demMin.toFixed(1)}m ~ ${demMax.toFixed(1)}m`);

// 轻微 3x3 高斯预平滑，去掉 30m 格网台阶感
function smoothGrid(src, passes = 2) {
  let cur = new Float32Array(src);
  let nxt = new Float32Array(src.length);
  for (let p = 0; p < passes; p++) {
    for (let gz = 1; gz < HM_SIZE - 1; gz++) {
      for (let gx = 1; gx < HM_SIZE - 1; gx++) {
        const i = gz * HM_SIZE + gx;
        nxt[i] =
          (cur[i] * 4 +
            (cur[i - 1] + cur[i + 1] + cur[i - HM_SIZE] + cur[i + HM_SIZE]) * 2 +
            (cur[i - HM_SIZE - 1] + cur[i - HM_SIZE + 1] + cur[i + HM_SIZE - 1] + cur[i + HM_SIZE + 1])) /
          16;
      }
    }
    // 边界保持
    for (let k = 0; k < HM_SIZE; k++) {
      nxt[k] = cur[k];
      nxt[(HM_SIZE - 1) * HM_SIZE + k] = cur[(HM_SIZE - 1) * HM_SIZE + k];
      nxt[k * HM_SIZE] = cur[k * HM_SIZE];
      nxt[k * HM_SIZE + (HM_SIZE - 1)] = cur[k * HM_SIZE + (HM_SIZE - 1)];
    }
    const tmp = cur; cur = nxt; nxt = tmp;
  }
  return cur;
}

const terrainHeight = smoothGrid(baseHeight, 2);

function sampleGrid(grid, x, z) {
  const u = ((x + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1);
  const v = ((z + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1);
  const ix = Math.max(0, Math.min(HM_SIZE - 2, Math.floor(u)));
  const iz = Math.max(0, Math.min(HM_SIZE - 2, Math.floor(v)));
  const fx = Math.max(0, Math.min(1, u - ix));
  const fz = Math.max(0, Math.min(1, v - iz));
  const h00 = grid[iz * HM_SIZE + ix];
  const h10 = grid[iz * HM_SIZE + ix + 1];
  const h01 = grid[(iz + 1) * HM_SIZE + ix];
  const h11 = grid[(iz + 1) * HM_SIZE + ix + 1];
  return (h00 + (h10 - h00) * fx) * (1 - fz) + (h01 + (h11 - h01) * fx) * fz;
}

// 2. 解析 OSM 雪道与缆车
console.log('2/6 解析 OSM 雪道、缆车与山峰...');
const osm = JSON.parse(readFileSync(path.join(CACHE_DIR, 'osm-beidahu.json'), 'utf8'));
const nodeMap = new Map();
const wayMap = new Map();
for (const el of osm.elements) {
  if (el.type === 'node') nodeMap.set(el.id, el);
  else if (el.type === 'way') wayMap.set(el.id, el);
}

// 合并 D14 青云大道（上段 1245451204 + 主段 917201349）
const D14_UPPER_ID = 1245451204;
const D14_LOWER_ID = 917201349;

function normalizeDiff(diff) {
  if (diff === 'novice' || diff === 'easy') return 'easy';
  if (diff === 'advanced' || diff === 'expert' || diff === 'freeride') return 'advanced';
  return 'intermediate';
}

function trailHalfWidth(name, diff, isHero) {
  if (isHero) return 28;
  if (/阳光大道/.test(name)) return 40;
  if (/星光大道|南楼大道|逍遥大道/.test(name)) return 24;
  if (diff === 'easy') return 22;
  if (diff === 'advanced') return 18;
  return 22;
}

// 按等距步长重采样折线并做柔和样条平滑
function resamplePolyline(pts, stepM = 12) {
  if (pts.length < 2) return pts;
  const out = [{ ...pts[0] }];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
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

// 纵向高程平滑 + 单调下坡保障（防止 30m DEM 噪声制造“逆坡卡停”）
function buildSmoothProfile(pts, isHero) {
  const elevs = pts.map((p) => sampleGrid(terrainHeight, p.x, p.z));
  // 确保是从高往低方向
  if (elevs[0] < elevs[elevs.length - 1]) {
    pts.reverse();
    elevs.reverse();
  }
  // 滑动平均平滑纵向起伏
  const win = isHero ? 5 : 3;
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
  // 保持起点/终点基本贴合原山体，但强制平顺单调下降（每米至少下降 0.08m ≈ 4.6°）
  sm[0] = elevs[0];
  for (let i = 1; i < sm.length; i++) {
    const ds = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const maxAllowed = sm[i - 1] - ds * (isHero ? 0.095 : 0.05);
    if (sm[i] > maxAllowed) sm[i] = maxAllowed;
  }
  // 回拉末段避免深挖山脚，做轻微线性修正
  const endDiff = elevs[elevs.length - 1] - sm[sm.length - 1];
  if (Math.abs(endDiff) > 2 && endDiff > 0) {
    // 若末段被压低太多，整体微抬中后段并保持单调
    for (let i = 1; i < sm.length; i++) {
      const t = i / (sm.length - 1);
      sm[i] += endDiff * t * 0.6;
    }
    for (let i = 1; i < sm.length; i++) {
      const ds = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      const maxAllowed = sm[i - 1] - ds * 0.06;
      if (sm[i] > maxAllowed) sm[i] = maxAllowed;
    }
  }
  return pts.map((p, i) => ({ x: p.x, y: sm[i], z: p.z }));
}

// 哪些雪道与 D14 直接联通、需要重点精雕削平（V0.1 保证主道+岔口支线都顺滑可滑）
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

// 先加入合并后的 D14 青云大道
const wUpper = wayMap.get(D14_UPPER_ID);
const wLower = wayMap.get(D14_LOWER_ID);
if (!wUpper || !wLower) throw new Error('OSM 中缺少 D14 青云大道核心分段');
const d14NodeIds = [...wUpper.nodes, ...wLower.nodes.slice(1)];
const d14RawPts = d14NodeIds
  .map((id) => nodeMap.get(id))
  .filter(Boolean)
  .map((nd) => llToXZ(nd.lat, nd.lon));
const d14Dense = buildSmoothProfile(smoothXZ(resamplePolyline(d14RawPts, 10), 2), true);
rawTrails.push({
  id: 'd14-qingyun',
  osmId: D14_LOWER_ID,
  name: 'D14 青云大道',
  code: 'D14',
  difficulty: 'intermediate',
  isHero: true,
  carvePriority: 3,
  halfWidth: 28,
  targetBase: 'Base-1 · 奥体中心(G索下站)',
  densePts: d14Dense,
});

// 解析其余所有 OSM 雪道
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
  if (len < 80 && !name) continue; // 忽略极短无名连接段

  const diff = normalizeDiff(el.tags['piste:difficulty'] || '');
  const isPriorityBranch = PRIORITY_BRANCH_NAMES.has(name);
  const resampled = resamplePolyline(rawPts, isPriorityBranch ? 14 : 24);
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
    carvePriority: isPriorityBranch ? 2 : 1,
    halfWidth: trailHalfWidth(name, diff, false),
    targetBase: inferTargetBase(name, last.x, last.z),
    densePts,
  });
}

// 3. 沿雪道削平地形 + 绘制 Splatmap（带平滑过渡与柔和雪埂）
console.log(`3/6 雕刻地形与生成权重图（共 ${rawTrails.length} 条雪道）...`);
const carveAccH = new Float64Array(HM_SIZE * HM_SIZE);
const carveAccW = new Float64Array(HM_SIZE * HM_SIZE);
const trailMask = new Float32Array(HM_SIZE * HM_SIZE); // 0..1 压雪道权重
const heroMask = new Float32Array(HM_SIZE * HM_SIZE);  // 0..1 D14 主干道权重
const distField = new Float32Array(HM_SIZE * HM_SIZE).fill(999); // 距最近雪道边缘距离（米）

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

for (const tr of rawTrails) {
  const hw = tr.halfWidth;
  const blendOut = tr.isHero ? 26 : tr.carvePriority === 2 ? 20 : 16;
  const maxR = hw + blendOut + 40;
  const pts = tr.densePts;
  const prioWeight = tr.isHero ? 6.0 : tr.carvePriority === 2 ? 2.5 : 1.0;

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

        // 压雪道权重
        const pm = 1 - smoothstep(hw - 3, hw + 4, dist);
        if (pm > trailMask[idx]) trailMask[idx] = pm;
        if (tr.isHero && pm > heroMask[idx]) heroMask[idx] = pm;

        // 地形雕刻：仅对 D14 及重点联通雪道做强削平，其余全山道做轻柔贴合
        if (dist < hw + blendOut) {
          const targetY = a.y + (b.y - a.y) * t;
          // 在雪道边缘外侧加柔和 0.7m 雪埂（berm），既像真实压雪边墙又自然防飞出
          const berm = tr.isHero
            ? Math.exp(-Math.pow((dist - (hw + 4)) / 6, 2)) * 0.75
            : 0;
          const influence = 1 - smoothstep(hw * 0.85, hw + blendOut, dist);
          const w = influence * prioWeight;
          carveAccH[idx] += (targetY + berm) * w;
          carveAccW[idx] += w;
        }
      }
    }
  }
}

// 合成最终高度场
const finalHeight = new Float32Array(HM_SIZE * HM_SIZE);
for (let i = 0; i < finalHeight.length; i++) {
  const baseH = terrainHeight[i];
  const w = carveAccW[i];
  if (w > 0) {
    const carvedH = carveAccH[i] / w;
    // 用饱和函数让雪道核心区 100% 平顺，过渡区平滑回归原山体
    const alpha = Math.min(1, w / (w + 0.35));
    const coreBoost = Math.max(alpha, trailMask[i] * 0.96);
    finalHeight[i] = baseH * (1 - coreBoost) + carvedH * coreBoost;
  } else {
    finalHeight[i] = baseH;
  }
}

// 对最终高度场做 1 遍轻柔平滑，彻底消除交叉口微小棱线
const bakedHeight = smoothGrid(finalHeight, 1);

// 回写每条雪道的精确贴地 Y 坐标，并做轻量化采样输出
const exportedTrails = rawTrails.map((tr) => {
  const step = tr.isHero ? 1 : tr.carvePriority === 2 ? 2 : 3;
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
    halfWidth: tr.halfWidth,
    lengthM: Math.round(totalLen),
    elevStart: Math.round(pts[0][1]),
    elevEnd: Math.round(pts[pts.length - 1][1]),
    targetBase: tr.targetBase,
    points: pts,
  };
});

// D14 质量自检（纵向坡度 + 横坡角）
const d14Export = exportedTrails[0];
let maxSlopeDeg = 0, minSlopeDeg = 90, maxCrossDeg = 0;
for (let i = 1; i < d14Export.points.length; i++) {
  const a = d14Export.points[i - 1], b = d14Export.points[i];
  const ds = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (ds < 1) continue;
  const dy = a[1] - b[1];
  const slopeDeg = (Math.atan2(dy, ds) * 180) / Math.PI;
  if (slopeDeg > maxSlopeDeg) maxSlopeDeg = slopeDeg;
  if (slopeDeg < minSlopeDeg) minSlopeDeg = slopeDeg;
  // 横坡检测：垂直板向左右各 12m 的高度差
  const rx = -(b[2] - a[2]) / ds;
  const rz = (b[0] - a[0]) / ds;
  const mx = (a[0] + b[0]) * 0.5, mz = (a[2] + b[2]) * 0.5;
  const hl = sampleGrid(bakedHeight, mx - rx * 12, mz - rz * 12);
  const hr = sampleGrid(bakedHeight, mx + rx * 12, mz + rz * 12);
  const cDeg = (Math.atan2(Math.abs(hr - hl), 24) * 180) / Math.PI;
  if (cDeg > maxCrossDeg) maxCrossDeg = cDeg;
}
console.log(
  `  D14 质量自检: 全长 ${d14Export.lengthM}m, 海拔 ${d14Export.elevStart}m→${d14Export.elevEnd}m, 纵坡 ${minSlopeDeg.toFixed(1)}°~${maxSlopeDeg.toFixed(1)}°, 最大横坡 ${maxCrossDeg.toFixed(1)}°`
);

// 4. 构建 D14 沿线真实 3D 岔口路牌清单（严格对齐 OSM 真实坐标与官方雪道图拓扑）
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
    distM: 40,
    ...pointAtD14Dist(40),
    signHeader: '顶门驿站 · G索 / M索上站 (1207m)',
    branches: [
      { dir: 'straight', label: 'D14 青云大道', level: 'intermediate', dest: '直行主干 → H索枢纽 / 奥体中心', recommended: true },
      { dir: 'right', label: 'D13 闪电道 / F索引线', level: 'easy', dest: '右切绿道绕行或跨区去大顶子山/中区' },
      { dir: 'left', label: 'D28 → M索山谷', level: 'intermediate', dest: '左侧下往 Base-4 M索底站' },
    ],
    hudHint: '大顶子山顶门出发！正前方是 D14 青云大道，滑行中注意「靠右回奥体大厅、靠左去北美时光/M索」。',
  },
  {
    id: 'J1',
    code: 'J1',
    name: '高位分流口（D9 / K索）',
    distM: 515,
    ...pointAtD14Dist(515),
    signHeader: '高位分流口 · 海拔 1119m',
    branches: [
      { dir: 'straight', label: 'D14 青云大道', level: 'intermediate', dest: '保持直行主道', recommended: true },
      { dir: 'right', label: '⚠ D9 九号道 (黑)', level: 'advanced', dest: '高级陡坡直冲奥体中心 G索' },
      { dir: 'left', label: 'K索上站汇入', level: 'lift', dest: '左侧缆车来人注意避让' },
    ],
    hudHint: '前方高位岔口！右侧是 D9 九号道（高级陡坡），保持直行留在 D14 青云大道。',
  },
  {
    id: 'J2',
    code: 'J2',
    name: '中上段岔口（D12 分流）',
    distM: 755,
    ...pointAtD14Dist(755),
    signHeader: '中上段岔口 · 海拔 1061m',
    branches: [
      { dir: 'straight', label: 'D14 青云大道', level: 'intermediate', dest: '直行前往 H索超级枢纽', recommended: true },
      { dir: 'right', label: '⚠ D12 高级道 (黑)', level: 'advanced', dest: '陡坡直下奥体中心' },
    ],
    hudHint: '前方中上段岔口：右侧切出 D12 黑道，直行继续享受 D14 宽道压弯。',
  },
  {
    id: 'J3',
    code: 'J3',
    name: 'H索上站超级十字枢纽',
    distM: 1320,
    ...pointAtD14Dist(1320),
    signHeader: 'H索超级枢纽 · 认路关键口',
    branches: [
      { dir: 'straight', label: 'D14 青云大道主线', level: 'intermediate', dest: '继续直行 → 前方分流 D16/奥体', recommended: true },
      { dir: 'right', label: '★ D15 逍遥大道 (绿)', level: 'easy', dest: '平缓林间道回奥体中心 / 北美时光' },
      { dir: 'left', label: '⚠ D25/D26/D27 → M索', level: 'advanced', dest: '滑入 M索山谷无法平滑回大厅！' },
    ],
    hudHint: '核心枢纽！右侧 D15 逍遥绿道可缓坡回大厅；切勿左拐进 D25/D26/D27 滑去 M索山谷！',
  },
  {
    id: 'J4',
    code: 'J4',
    name: '青云大弯分流口（奥体 vs 北美时光）',
    distM: 1565,
    ...pointAtD14Dist(1565),
    signHeader: '山脚方向总分流 · 823m',
    branches: [
      { dir: 'right', label: '★ D14 下段 → 奥体中心', level: 'intermediate', dest: '顺大弯右转直回 Base-1 G索大厅', recommended: true },
      { dir: 'left', label: 'D16 → 北美时光 / J索', level: 'intermediate', dest: '左直下切往 Base-2/3 酒店区' },
    ],
    hudHint: '最关键山脚分流口！顺主道大右弯回「奥体中心 G索大厅」；左直切 D16 去「北美时光 / J索」！',
  },
  {
    id: 'J5',
    code: 'J5',
    name: '末段汇流与冲线区（奥体主广场）',
    distM: 2530,
    ...pointAtD14Dist(2530),
    signHeader: '奥体中心主广场 · 前方 400m 终点',
    branches: [
      { dir: 'straight', label: 'Base-1 奥体中心 (G/E/C索)', level: 'easy', dest: '减速控速，前方抵达雪具大厅', recommended: true },
      { dir: 'left', label: 'D11 黑道汇入', level: 'advanced', dest: '注意左侧高速汇入雪友' },
    ],
    hudHint: '进入奥体中心末段！注意左侧 D11 汇入，稳住速度冲向 G索下站终点广场！',
  },
];

// 5. 解析缆车与山峰地标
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
  // 从下站排到上站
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

// 6. 编码输出 heightmap.png (RG16 RGB PNG)、splatmap.png (RGBA PNG) 与 trees.bin
console.log('4/6 编码 heightmap.png 与 splatmap.png...');
const hmRgb = new Uint8Array(HM_SIZE * HM_SIZE * 3);
for (let i = 0; i < HM_SIZE * HM_SIZE; i++) {
  const norm = Math.max(0, Math.min(1, (bakedHeight[i] - MIN_ELEV) / ELEV_RANGE));
  const u16 = Math.round(norm * 65535);
  hmRgb[i * 3] = (u16 >> 8) & 0xff;
  hmRgb[i * 3 + 1] = u16 & 0xff;
  hmRgb[i * 3 + 2] = Math.round(Math.min(1, trailMask[i]) * 255); // B 通道顺带存雪道掩码辅助着色
}
writeFileSync(path.join(OUT_DIR, 'heightmap.png'), encodePng(HM_SIZE, HM_SIZE, hmRgb, 3));

// Splatmap RGBA: R=压雪道, G=雾凇森林, B=陡崖岩石/D14高光, A=距雪道软边界权重(255=道内, 0=离道>60m)
const splatRgba = new Uint8Array(SPLAT_SIZE * SPLAT_SIZE * 4);
for (let gz = 0; gz < SPLAT_SIZE; gz++) {
  const hRow = Math.min(HM_SIZE - 1, Math.round((gz / (SPLAT_SIZE - 1)) * (HM_SIZE - 1)));
  for (let gx = 0; gx < SPLAT_SIZE; gx++) {
    const hCol = Math.min(HM_SIZE - 1, Math.round((gx / (SPLAT_SIZE - 1)) * (HM_SIZE - 1)));
    const hi = hRow * HM_SIZE + hCol;
    const pm = trailMask[hi];
    const hm = heroMask[hi];
    const df = distField[hi];

    // 坡度估算（判断岩石陡壁）
    const hx0 = bakedHeight[hRow * HM_SIZE + Math.max(0, hCol - 1)];
    const hx1 = bakedHeight[hRow * HM_SIZE + Math.min(HM_SIZE - 1, hCol + 1)];
    const hz0 = bakedHeight[Math.max(0, hRow - 1) * HM_SIZE + hCol];
    const hz1 = bakedHeight[Math.min(HM_SIZE - 1, hRow + 1) * HM_SIZE + hCol];
    const slope = Math.hypot(hx1 - hx0, hz1 - hz0) / 16;

    const rock = Math.max(0, Math.min(1, (slope - 0.65) * 2.2)) * (1 - pm);
    const forest = (1 - pm) * (df > 6 ? 1 : df / 6) * (1 - rock);
    const softBoundary = Math.max(0, Math.min(1, 1 - df / 60));

    const si = (gz * SPLAT_SIZE + gx) * 4;
    splatRgba[si] = Math.round(pm * 255);
    splatRgba[si + 1] = Math.round(forest * 255);
    splatRgba[si + 2] = Math.round(Math.min(1, hm * 0.6 + rock * 0.4) * 255);
    splatRgba[si + 3] = Math.round(softBoundary * 255);
  }
}
writeFileSync(path.join(OUT_DIR, 'splatmap.png'), encodePng(SPLAT_SIZE, SPLAT_SIZE, splatRgba, 4));

// 7. 生成全山雾凇林 trees.bin（严格避开所有雪道 + 索道走廊，且 D14 沿线两侧适度加密营造沉浸雾凇林）
console.log('5/6 生成雾凇松林 trees.bin...');
// 可复现伪随机数
let seed = 20261221;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

const treeRecords = [];
const MAX_TREES = 11000;
let attempts = 0;
while (treeRecords.length < MAX_TREES && attempts < 120000) {
  attempts++;
  // 70% 集中在核心雪场 [-2400..2200, -1800..2200]，30% 撒向外围山脊
  let x, z;
  if (rand() < 0.72) {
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

  // 严格安全距离：离任何雪道边缘至少 8m，绝不长在雪道上
  if (trailMask[idx] > 0.02 || distField[idx] < 8) continue;

  const y = sampleGrid(bakedHeight, x, z);
  if (y < 525 || y > 1385) continue;

  // 避开极端峭壁
  const hx = bakedHeight[idx + 1] - bakedHeight[idx - 1];
  const hz = bakedHeight[idx + HM_SIZE] - bakedHeight[idx - HM_SIZE];
  if (Math.hypot(hx, hz) / 16 > 0.85) continue;

  // 离雪道较近处（8~180m）更优先留树，提升滑行两侧雾凇林视觉密度
  const nearBoost = distField[idx] < 160 ? 0.92 : 0.42;
  if (rand() > nearBoost) continue;

  const scale = Math.round((0.75 + rand() * 0.85) * 100); // 75..160 -> 0.75..1.60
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

// 8. 写出 trails.json、lifts.json、manifest.json
console.log('6/6 写出 JSON 与元数据...');
writeFileSync(
  path.join(OUT_DIR, 'trails.json'),
  JSON.stringify(
    {
      heroTrailId: 'd14-qingyun',
      trails: exportedTrails,
      d14Junctions,
    },
    null,
    0
  ),
  'utf8'
);

writeFileSync(
  path.join(OUT_DIR, 'lifts.json'),
  JSON.stringify({ lifts: exportedLifts }, null, 0),
  'utf8'
);

const manifest = {
  version: '0.1.0',
  resort: '北大湖滑雪度假区',
  heroTrailId: 'd14-qingyun',
  heroTrailName: 'D14 青云大道',
  worldSizeM: WORLD_SIZE,
  heightmapSize: HM_SIZE,
  splatmapSize: SPLAT_SIZE,
  minElevM: MIN_ELEV,
  maxElevM: MAX_ELEV,
  centerLatLon: [CENTER_LAT, CENTER_LON],
  treeCount: treeRecords.length,
  trailCount: exportedTrails.length,
  liftCount: exportedLifts.length,
  peaks,
  baseAreas,
  attribution: 'Terrain: AWS Terrain Tiles (Terrarium / Mapzen) · Trails & Lifts: © OpenStreetMap contributors / OpenSkiMap (ODbL)',
};
writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

// 统计产物大小
const outFiles = ['manifest.json', 'heightmap.png', 'splatmap.png', 'trails.json', 'lifts.json', 'trees.bin'];
let totalBytes = 0;
console.log('\n✓ 烘焙完成，产物清单 (data/sim/beidahu/):');
for (const f of outFiles) {
  const sz = statSync(path.join(OUT_DIR, f)).size;
  totalBytes += sz;
  console.log(`  - ${f.padEnd(16)} ${(sz / 1024).toFixed(1).padStart(7)} KB`);
}
console.log(`  合计原始体积: ${(totalBytes / 1024).toFixed(1)} KB (树木 ${treeRecords.length} 棵 / 雪道 ${exportedTrails.length} 条 / 索道 ${exportedLifts.length} 条)`);
