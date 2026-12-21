#!/usr/bin/env node
/**
 * 北大湖全山高精 3D 地形、法线阴影、10 大精修主干道、树林粉雪区与奥体地形公园离线烘焙脚本（V0.3）
 * 输出：data/sim/beidahu/（manifest.json, heightmap.png, normalmap.png, splatmap.png, trails.json, lifts.json, trees.bin）
 */
import { mkdirSync, readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { decodePng, encodePng } from './png-codec.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE_DIR = path.join(ROOT, '.local-ref', 'raw-cache');
const OUT_DIR = path.join(ROOT, 'data', 'sim', 'beidahu');
mkdirSync(OUT_DIR, { recursive: true });

const CENTER_LAT = 43.4125;
const CENTER_LON = 126.6175;
const WORLD_SIZE = 8192;
const HALF_WORLD = WORLD_SIZE / 2;
const HM_SIZE = 2049;    // 4.0m / texel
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

// 1. 加载 Terrarium z14 高精高程瓦片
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

function cubicInterp(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

const tileN = 2 ** tilesMeta.z;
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

function sampleRawTerrariumBicubic(lat, lon) {
  const xFloat = ((lon + 180) / 360) * tileN;
  const latRad = (lat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * tileN;
  const gx = xFloat * 256 - 0.5;
  const gy = yFloat * 256 - 0.5;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  const fx = gx - ix, fy = gy - iy;
  const rows = [0, 0, 0, 0];
  for (let r = -1; r <= 2; r++) {
    rows[r + 1] = cubicInterp(
      pxElev(ix - 1, iy + r),
      pxElev(ix, iy + r),
      pxElev(ix + 1, iy + r),
      pxElev(ix + 2, iy + r),
      fx
    );
  }
  return cubicInterp(rows[0], rows[1], rows[2], rows[3], fy);
}

function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function valueNoise2D(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz;
}
function ridgeFbm(x, z) {
  let amp = 1.0, freq = 1 / 84, sum = 0, norm = 0;
  for (let o = 0; o < 3; o++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq, z * freq) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.48;
    freq *= 2.2;
  }
  return sum / norm - 0.5;
}

console.log(`2/7 生成 ${HM_SIZE}x${HM_SIZE} (4m/格) 全山高度场...`);
const terrainHeight = new Float32Array(HM_SIZE * HM_SIZE);
for (let gz = 0; gz < HM_SIZE; gz++) {
  const z = -HALF_WORLD + (gz / (HM_SIZE - 1)) * WORLD_SIZE;
  const lat = CENTER_LAT - z / M_PER_DEG_LAT;
  const rowOff = gz * HM_SIZE;
  for (let gx = 0; gx < HM_SIZE; gx++) {
    const x = -HALF_WORLD + (gx / (HM_SIZE - 1)) * WORLD_SIZE;
    const lon = CENTER_LON + x / M_PER_DEG_LON;
    terrainHeight[rowOff + gx] = sampleRawTerrariumBicubic(lat, lon);
  }
}

function sampleGrid(grid, x, z) {
  const u = ((x + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1);
  const v = ((z + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1);
  const ix = Math.max(0, Math.min(HM_SIZE - 2, Math.floor(u)));
  const iz = Math.max(0, Math.min(HM_SIZE - 2, Math.floor(v)));
  const fx = Math.max(0, Math.min(1, u - ix));
  const fz = Math.max(0, Math.min(1, v - iz));
  const i00 = iz * HM_SIZE + ix;
  return (
    (grid[i00] + (grid[i00 + 1] - grid[i00]) * fx) * (1 - fz) +
    (grid[i00 + HM_SIZE] + (grid[i00 + HM_SIZE + 1] - grid[i00 + HM_SIZE]) * fx) * fz
  );
}

// 3. 解析 OSM 雪道并定义 V0.3 的 10 条全线精修主干道 + 奥体地形公园专属走廊
console.log('3/7 解析全山 OSM 雪道与 10 条核心精修主干道...');
const osm = JSON.parse(readFileSync(path.join(CACHE_DIR, 'osm-beidahu.json'), 'utf8'));
const nodeMap = new Map();
const wayMap = new Map();
for (const el of osm.elements) {
  if (el.type === 'node') nodeMap.set(el.id, el);
  else if (el.type === 'way') wayMap.set(el.id, el);
}

const FEATURED_SPECS = [
  {
    id: 'd14-qingyun', wayIds: [1245451204, 917201349], name: 'D14 青云大道', code: 'D14',
    difficulty: 'intermediate', halfWidth: 27, startLift: 'G索 / M索 顶门',
    targetBase: 'Base-1 · 奥体中心(G索下站)', finishElevM: 558, minSlopeFrac: 0.095,
    tagline: '北大湖头号主干道，贯穿 6 大核心岔口，可无缝切 D9/D15/D16',
  },
  {
    id: 'd15-xiaoyao', wayIds: [917201356], name: 'D15 逍遥大道', code: 'D15',
    difficulty: 'easy', halfWidth: 24, startLift: 'D14 中段 / H索',
    targetBase: 'Base-1 · 奥体中心 / 北美时光', finishElevM: 678, minSlopeFrac: 0.065,
    tagline: '林间平缓退路，从青云中途切进来可稳稳滑回奥体大厅',
  },
  {
    id: 'd16-beimei', wayIds: [917201362], name: 'D16 北美大道', code: 'D16',
    difficulty: 'intermediate', halfWidth: 25, startLift: 'H索上站 / 青云J4枢纽',
    targetBase: 'Base-2 · 北美时光(H/K索)', finishElevM: 555, minSlopeFrac: 0.08,
    tagline: '青云下段延续，末段右拐 D17 回北美时光，直行落向 J索',
  },
  {
    id: 'd9-jiuhao', wayIds: [917201350], name: 'D9 九号道', code: 'D9',
    difficulty: 'advanced', halfWidth: 21, startLift: 'G索顶门 / J1右切',
    targetBase: 'Base-1 · 奥体中心(G索下站)', finishElevM: 565, minSlopeFrac: 0.12,
    tagline: '硬核「陡-缓-陡」高级名道，极速压刃与控速试金石',
  },
  {
    id: 'h6-gangliang', wayIds: [917201344], name: 'H6 岗梁道', code: 'H6',
    difficulty: 'intermediate', halfWidth: 25, startLift: 'D索上站观景台',
    targetBase: 'Base-1 · C/D索平台 → 奥体中心', finishElevM: 638, minSlopeFrac: 0.09,
    tagline: '南楼山脊最美雾凇云海道，高差舒展、全景视野绝佳',
  },
  {
    id: 'xingguang', wayIds: [917201339], name: '星光大道', code: '星光',
    difficulty: 'easy', halfWidth: 28, startLift: 'E索上站 (中部峰区)',
    targetBase: 'Base-1 · 奥体中心(E索下站)', finishElevM: 555, minSlopeFrac: 0.065,
    tagline: '2.2 km 笔直宽缓高山初级道，练走刃换刃节奏王牌道',
  },
  // V0.3 新增 4 条精修主干道（总数达到 10 条！）
  {
    id: 'h18-nanlou', wayIds: [1245451194], name: 'H18 南楼大道', code: 'H18',
    difficulty: 'easy', halfWidth: 26, startLift: 'B索 · 南楼山 1404.8m 顶峰',
    targetBase: 'Base-1 · C索平台 → 奥体中心', finishElevM: 695, minSlopeFrac: 0.085,
    tagline: '从北大湖最高峰南楼山盘山而下的超长观光初级大道',
  },
  {
    id: 'yangguang', wayIds: [917201341], name: '阳光大道', code: '阳光',
    difficulty: 'intermediate', halfWidth: 38, startLift: 'C索上站半山平台',
    targetBase: 'Base-1 · 奥体中心主广场', finishElevM: 552, minSlopeFrac: 0.08,
    tagline: '超宽刻滑大道，紧邻奥体轻量地形公园与综合服务中心',
  },
  {
    id: 'd13-shandian', wayIds: [917201355], name: 'D13 闪电道', code: 'D13',
    difficulty: 'easy', halfWidth: 22, startLift: 'G索顶门 (大顶子山)',
    targetBase: 'Base-1 · 衔接 D15 回奥体', finishElevM: 840, minSlopeFrac: 0.075,
    tagline: '大顶子山顶出发的趣味多弯绿道，穿梭雾凇林间绕行下山',
  },
  {
    id: 'd26-mvalley', wayIds: [1313129886], name: 'D26 远端山谷道', code: 'D26',
    difficulty: 'intermediate', halfWidth: 22, startLift: 'H索枢纽左切 / M索',
    targetBase: 'Base-4 · M索远端山谷', finishElevM: 632, minSlopeFrac: 0.085,
    tagline: 'J3 枢纽左拐切入的 M索谷底线，体验「滑错山脚回不去大厅」痛点',
  },
];

const FEATURED_WAY_IDS = new Set(FEATURED_SPECS.flatMap((s) => s.wayIds));
const PRIORITY_BRANCH_NAMES = new Set([
  'D17', 'D18', 'D12', 'D11', 'D10', 'D25', 'D27', 'D28',
  '挑战者之路', '直9', '林海雪原', 'H16暮雪道', 'H10追风大道', '公园雪道',
]);

function normalizeDiff(diff) {
  if (diff === 'novice' || diff === 'easy') return 'easy';
  if (diff === 'advanced' || diff === 'expert' || diff === 'freeride') return 'advanced';
  return 'intermediate';
}

function trailHalfWidth(name, diff) {
  if (/公园雪道/.test(name)) return 20;
  if (/D17/.test(name)) return 23;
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
  if (Math.hypot(last.x - out[out.length - 1].x, last.z - out[out.length - 1].z) > 1) out.push({ ...last });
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

function buildSmoothProfile(pts, isFeatured, minSlopeFrac = 0.075) {
  const elevs = pts.map((p) => sampleGrid(terrainHeight, p.x, p.z));
  if (elevs[0] < elevs[elevs.length - 1]) {
    pts.reverse();
    elevs.reverse();
  }
  const win = isFeatured ? 5 : 3;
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
    const maxAllowed = sm[i - 1] - ds * minSlopeFrac;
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
      const maxAllowed = sm[i - 1] - ds * Math.min(minSlopeFrac, 0.06);
      if (sm[i] > maxAllowed) sm[i] = maxAllowed;
    }
  }
  return pts.map((p, i) => ({ x: p.x, y: sm[i], z: p.z }));
}

function inferTargetBase(name, endX, endZ) {
  if (/D24|D25|D26|D27|D28|D29|D30/.test(name)) return 'Base-4 · M索山谷';
  if (/D18|D20|D21|D22|D23/.test(name)) return 'Base-3 · J索酒店群';
  if (/D16|D17|D19/.test(name)) return 'Base-2 · 北美时光(H/K索)';
  if (endX < -1600) return 'Base-4 · M索山谷';
  if (endZ < -800 && endX < -700) return 'Base-3 · J索酒店群';
  if (endZ < -600 && endX < -450) return 'Base-2 · 北美时光(H/K索)';
  return 'Base-1 · 奥体中心(G/E/C索)';
}

const rawTrails = [];

for (const spec of FEATURED_SPECS) {
  let nodeIds = [];
  for (let wi = 0; wi < spec.wayIds.length; wi++) {
    const w = wayMap.get(spec.wayIds[wi]);
    if (!w) throw new Error(`OSM 缺少核心雪道 way ${spec.wayIds[wi]} (${spec.name})`);
    nodeIds = wi === 0 ? [...w.nodes] : [...nodeIds, ...w.nodes.slice(1)];
  }
  const rawPts = nodeIds
    .map((id) => nodeMap.get(id))
    .filter(Boolean)
    .map((nd) => llToXZ(nd.lat, nd.lon));
  const densePts = buildSmoothProfile(smoothXZ(resamplePolyline(rawPts, 8), 2), true, spec.minSlopeFrac);
  rawTrails.push({
    id: spec.id,
    osmId: spec.wayIds[spec.wayIds.length - 1],
    name: spec.name,
    code: spec.code,
    difficulty: spec.difficulty,
    isHero: spec.id === 'd14-qingyun',
    isFeatured: true,
    isBranch: false,
    carvePriority: 3,
    halfWidth: spec.halfWidth,
    startLift: spec.startLift,
    targetBase: spec.targetBase,
    tagline: spec.tagline,
    finishElevM: spec.finishElevM,
    densePts,
  });
}

for (const el of osm.elements) {
  if (el.type !== 'way' || !el.tags?.['piste:type']) continue;
  if (FEATURED_WAY_IDS.has(el.id)) continue;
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
  const densePts = buildSmoothProfile(smoothXZ(resampled, 1), false, 0.055);
  const codeMatch = name.match(/^([DH]\d+|直9)/i);
  const last = densePts[densePts.length - 1];

  rawTrails.push({
    id: `osm-${el.id}`,
    osmId: el.id,
    name: name || '雪道引线',
    code: codeMatch ? codeMatch[1].toUpperCase() : '',
    difficulty: diff,
    isHero: false,
    isFeatured: false,
    isBranch: isPriorityBranch,
    carvePriority: isPriorityBranch ? 2 : 1,
    halfWidth: trailHalfWidth(name, diff),
    targetBase: inferTargetBase(name, last.x, last.z),
    densePts,
  });
}

// 4. 在 2049x2049 精度下 IDW 无缝雕刻全部 10 条核心主干道 + 其余雪道 + 地形公园专属 260m 平顺走廊
console.log(`4/7 高精雕刻 10 条核心精修道 + 其余全山雪道（共 ${rawTrails.length} 条, IDW 无缝融合）...`);
const carveAccH = new Float64Array(HM_SIZE * HM_SIZE);
const carveAccW = new Float64Array(HM_SIZE * HM_SIZE);
const trailMask = new Float32Array(HM_SIZE * HM_SIZE);
const distField = new Float32Array(HM_SIZE * HM_SIZE).fill(999);

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// 奥体轻量地形公园走廊：紧邻 OSM 真实「公园雪道」(way 1313129882) 延伸的 280m × 36m 宽缓直道
const parkStart = llToXZ(43.4126, 126.6164); // ~602m
const parkEnd = llToXZ(43.4152, 126.6156);   // ~552m (长约 295m, 坡度 ~9.5°，非常适合三连跳台与双箱)
const parkCorridorPts = buildSmoothProfile(
  resamplePolyline([parkStart, parkEnd], 8),
  true,
  0.145
);
rawTrails.push({
  id: 'zone-park',
  osmId: 1313129882,
  name: '⚡ 奥体轻量地形公园',
  code: '公园',
  difficulty: 'intermediate',
  isHero: false,
  isFeatured: true,
  isPark: true,
  isBranch: false,
  carvePriority: 3,
  halfWidth: 19,
  startLift: 'C / E 索下段宽道旁',
  targetBase: 'Base-1 · 奥体中心主广场',
  tagline: '295m 独立公园走廊：3 连递增跳台（S/M/L）+ 平箱/彩虹弧箱特技刷分',
  finishElevM: 556,
  densePts: parkCorridorPts,
});

for (const tr of rawTrails) {
  const hw = tr.halfWidth;
  const blendOut = tr.isFeatured ? 24 : tr.carvePriority === 2 ? 18 : 14;
  const maxR = hw + blendOut + 36;
  const pts = tr.densePts;
  const prioWeight = tr.isFeatured ? 6.0 : tr.carvePriority === 2 ? 2.6 : 1.0;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const abx = b.x - a.x, abz = b.z - a.z;
    const abLen2 = abx * abx + abz * abz;
    if (abLen2 < 1e-4) continue;

    const minX = Math.min(a.x, b.x) - maxR, maxX = Math.max(a.x, b.x) + maxR;
    const minZ = Math.min(a.z, b.z) - maxR, maxZ = Math.max(a.z, b.z) + maxR;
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
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const cx = a.x + abx * t, cz = a.z + abz * t;
        const dist = Math.hypot(wx - cx, wz - cz);
        if (dist > maxR) continue;

        const idx = rowOff + gx;
        const edgeDist = Math.max(0, dist - hw);
        if (edgeDist < distField[idx]) distField[idx] = edgeDist;

        const pm = 1 - smoothstep(hw - 2.5, hw + 2.5, dist);
        if (pm > trailMask[idx]) trailMask[idx] = pm;

        if (dist < hw + blendOut) {
          const targetY = a.y + (b.y - a.y) * t;
          const berm =
            tr.isFeatured || tr.carvePriority === 2
              ? Math.exp(-Math.pow((dist - (hw + 3.2)) / 3.8, 2)) * (tr.isFeatured ? 0.9 : 0.55)
              : 0;
          const influence = 1 - smoothstep(hw * 0.9, hw + blendOut, dist);
          const idw = 1 / (1 + Math.pow(dist / Math.max(8, hw * 0.65), 2));
          const w = influence * prioWeight * (0.35 + idw * 0.65);
          carveAccH[idx] += (targetY + berm) * w;
          carveAccW[idx] += w;
        }
      }
    }
  }
}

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
      const alpha = Math.min(1, w / (w + 0.28));
      const coreBoost = Math.max(alpha, trailMask[idx] * 0.985);
      h = baseH * (1 - coreBoost) + carvedH * coreBoost;
    }
    const df = distField[idx];
    if (df > 12) {
      const wx = -HALF_WORLD + (gx / (HM_SIZE - 1)) * WORLD_SIZE;
      const blend = Math.min(1, (df - 12) / 28);
      h += ridgeFbm(wx, wz) * 3.0 * blend;
    }
    bakedHeight[idx] = h;
  }
}

const exportedTrails = rawTrails.map((tr) => {
  const step = tr.isFeatured ? 1 : tr.isBranch ? 2 : 3;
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
  const elevStart = Math.round(pts[0][1]);
  const elevEnd = Math.round(pts[pts.length - 1][1]);
  return {
    id: tr.id,
    name: tr.name,
    code: tr.code,
    difficulty: tr.difficulty,
    isHero: tr.isHero,
    isFeatured: tr.isFeatured,
    isPark: Boolean(tr.isPark),
    isBranch: tr.isBranch,
    halfWidth: tr.halfWidth,
    lengthM: Math.round(totalLen),
    elevStart,
    elevEnd,
    verticalDrop: Math.max(0, elevStart - elevEnd),
    startLift: tr.startLift || '',
    targetBase: tr.targetBase,
    tagline: tr.tagline || '',
    finishElevM: tr.finishElevM || elevEnd + 22,
    points: pts,
  };
});

console.log('  10+1 条核心精修道（含地形公园）质量自检:');
for (const ft of exportedTrails.filter((t) => t.isFeatured)) {
  console.log(`    • ${ft.name.padEnd(14)} ${String(ft.lengthM).padStart(4)}m | ${ft.elevStart}→${ft.elevEnd}m (落差${ft.verticalDrop}m)`);
}

function pointAtTrailDist(trail, targetDist) {
  const pts = trail.points;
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

const byId = Object.fromEntries(exportedTrails.filter((t) => t.isFeatured).map((t) => [t.id, t]));

const d14Junctions = [
  {
    id: 'J0', code: 'J0', trailId: 'd14-qingyun', name: '大顶子山顶门发车台', distM: 42,
    openSides: ['left', 'right'], splitterSide: 'right',
    ...pointAtTrailDist(byId['d14-qingyun'], 42),
    signHeader: '顶门驿站 · G索 / M索上站 (1205m)',
    branches: [
      { dir: 'straight', label: 'D14 青云大道', level: 'intermediate', dest: '直行主干 → H索枢纽 / 奥体中心', recommended: true },
      { dir: 'right', label: 'D13 闪电道 / 🌲树林粉雪区', level: 'easy', dest: '右切绿道或钻入顶门粉雪林带' },
      { dir: 'left', label: 'D28 → M索山谷', level: 'intermediate', dest: '左侧下往 Base-4 M索底站' },
    ],
    hudHint: '大顶子山顶门出发！右侧可切入树林粉雪区或 D13 闪电道，顺两侧橙红防护网直下 D14 青云大道。',
  },
  {
    id: 'J1', code: 'J1', trailId: 'd14-qingyun', name: '高位分流口（D9 黑道 / K索）', distM: 515,
    openSides: ['right'], splitterSide: 'right',
    ...pointAtTrailDist(byId['d14-qingyun'], 515),
    signHeader: '高位分流口 · 海拔 1119m',
    branches: [
      { dir: 'straight', label: 'D14 青云大道', level: 'intermediate', dest: '保持直行主道', recommended: true },
      { dir: 'right', label: '⚠ D9 九号道 (黑 · 陡坡)', level: 'advanced', dest: '高级陡坡直冲奥体中心 G索' },
      { dir: 'left', label: 'K索上站汇入', level: 'lift', dest: '左侧缆车来人注意避让' },
    ],
    hudHint: '前方高位岔口！右侧开口切入 D9 九号道（高级陡坡），直行留在 D14 青云大道。',
  },
  {
    id: 'J2', code: 'J2', trailId: 'd14-qingyun', name: '中上段岔口（D12 分流）', distM: 755,
    openSides: ['right'], splitterSide: 'right',
    ...pointAtTrailDist(byId['d14-qingyun'], 755),
    signHeader: '中上段岔口 · 海拔 1061m',
    branches: [
      { dir: 'straight', label: 'D14 青云大道', level: 'intermediate', dest: '直行前往 H索超级枢纽', recommended: true },
      { dir: 'right', label: '⚠ D12 高级道 (黑)', level: 'advanced', dest: '陡坡直下奥体中心' },
    ],
    hudHint: '前方中上段岔口：右侧切出 D12 黑道，直行继续享受 D14 压雪宽道。',
  },
  {
    id: 'J3', code: 'J3', trailId: 'd14-qingyun', name: 'H索上站超级十字枢纽', distM: 1320,
    openSides: ['left', 'right'], splitterSide: 'left',
    ...pointAtTrailDist(byId['d14-qingyun'], 1320),
    signHeader: 'H索超级枢纽 · 认路关键口',
    branches: [
      { dir: 'straight', label: 'D14 青云大道主线', level: 'intermediate', dest: '继续直行 → 前方分流 D16/奥体', recommended: true },
      { dir: 'right', label: '★ D15 逍遥大道 (绿)', level: 'easy', dest: '平缓林间绿道安全回奥体中心' },
      { dir: 'left', label: '⚠ D26 → M索远端山谷', level: 'advanced', dest: '滑入 M索谷底无法平滑回大厅！' },
    ],
    hudHint: '核心枢纽！右侧开口切 D15 逍遥绿道回大厅；左侧开口通往 D26 去 M索谷底，注意别走错！',
  },
  {
    id: 'J4', code: 'J4', trailId: 'd14-qingyun', name: '青云大弯分流口（奥体 vs 北美时光）', distM: 1565,
    openSides: ['left'], splitterSide: 'left',
    ...pointAtTrailDist(byId['d14-qingyun'], 1565),
    signHeader: '山脚方向总分流 · 823m',
    branches: [
      { dir: 'right', label: '★ D14 下段 → 奥体中心', level: 'intermediate', dest: '顺大弯右转直回 Base-1 G索大厅', recommended: true },
      { dir: 'left', label: '★ D16 北美大道', level: 'intermediate', dest: '左切直达 Base-2 北美时光 / J索' },
    ],
    hudHint: '山脚总分流口！顺拦网大右弯回「奥体中心」；左侧开口切入 D16 去「北美时光 / J索」！',
  },
  {
    id: 'J5', code: 'J5', trailId: 'd14-qingyun', name: '末段汇流与奥体冲线区', distM: 2530,
    openSides: ['left'], splitterSide: 'left',
    ...pointAtTrailDist(byId['d14-qingyun'], 2530),
    signHeader: '奥体中心主广场 · 前方 400m 终点',
    branches: [
      { dir: 'straight', label: 'Base-1 奥体中心 (G/E/C索)', level: 'easy', dest: '减速控速，前方抵达雪具大厅', recommended: true },
      { dir: 'left', label: 'D11 黑道汇入', level: 'advanced', dest: '注意左侧高速汇入雪友' },
    ],
    hudHint: '进入奥体中心末段！稳住速度冲向 G索下站与奥体雪具大厅主广场！',
  },
  {
    id: 'S-D9', code: 'D9', trailId: 'd9-jiuhao', name: 'D9 九号道高级陡坡入口', distM: 115,
    openSides: [], splitterSide: 'right', isWarningGate: true,
    ...pointAtTrailDist(byId['d9-jiuhao'], 115),
    signHeader: '⚠ D9 九号道 · 高级陡道 (1119m)',
    branches: [
      { dir: 'straight', label: '⚠ D9 九号道 (黑道陡坡)', level: 'advanced', dest: '全程大坡度俯冲 → 奥体中心 G索', recommended: true },
      { dir: 'left', label: '左侧邻近 D14 青云大道', level: 'intermediate', dest: '高坡控速善用 S 搓雪与走刃' },
    ],
    hudHint: '⚠ 进入 D9 九号道（高级黑道）！坡度陡峭，善用走刃压弯与 S 键搓雪控速，直冲奥体中心！',
  },
  {
    id: 'S-D16', code: 'D16', trailId: 'd16-beimei', name: '北美时光分流口（D16 / D17）', distM: 460,
    openSides: ['right'], splitterSide: 'right',
    ...pointAtTrailDist(byId['d16-beimei'], 460),
    signHeader: '北美时光分流口 · H/K索 vs J索',
    branches: [
      { dir: 'straight', label: 'D16 主道 → 北美时光 H索', level: 'intermediate', dest: '顺主道直达北美时光度假小镇', recommended: true },
      { dir: 'right', label: 'D17 分支 → H/K索核心区', level: 'intermediate', dest: '右切快速进入酒店群广场' },
    ],
    hudHint: '前方抵达北美时光山脚分流！直行沿 D16 冲进北美时光小镇，右切可走 D17。',
  },
  {
    id: 'S-H6', code: 'H6', trailId: 'h6-gangliang', name: 'H6 岗梁道 · 南楼山脊发车台', distM: 45,
    openSides: ['left', 'right'], splitterSide: 'right',
    ...pointAtTrailDist(byId['h6-gangliang'], 45),
    signHeader: '南楼山 D索上站 · 岗梁山脊 (1213m)',
    branches: [
      { dir: 'straight', label: '★ H6 岗梁道 (南楼山脊蓝道)', level: 'intermediate', dest: '雾凇山脊长弯 → C/D索平台', recommended: true },
      { dir: 'left', label: '南楼山 1404.8m 顶峰观景', level: 'lift', dest: '北大湖山脊雾凇全景带' },
    ],
    hudHint: '欢迎来到南楼山 H6 岗梁道！两侧雾凇山脊与大落差长弯，一路畅滑至 C/D索山腰平台！',
  },
  {
    id: 'S-H18', code: 'H18', trailId: 'h18-nanlou', name: 'H18 南楼大道 · 1404.8m 顶峰起滑', distM: 45,
    openSides: ['right'], splitterSide: 'right',
    ...pointAtTrailDist(byId['h18-nanlou'], 45),
    signHeader: '南楼山顶峰 1404.8m · B索上站',
    branches: [
      { dir: 'straight', label: '★ H18 南楼大道 (超长观光绿道)', level: 'easy', dest: '全山最高点盘山顺滑 → C索/阳光大道', recommended: true },
    ],
    hudHint: '你正站在北大湖最高峰南楼山（1404.8m）！沿 H18 南楼大道一路赏雾凇盘山而下！',
  },
  {
    id: 'S-YG', code: '阳光', trailId: 'yangguang', name: '阳光大道 · C索超宽刻滑道', distM: 45,
    openSides: ['right'], splitterSide: 'right',
    ...pointAtTrailDist(byId['yangguang'], 45),
    signHeader: 'C索上站平台 · 阳光大道 (712m)',
    branches: [
      { dir: 'straight', label: '★ 阳光大道 (超宽蓝道)', level: 'intermediate', dest: '直通奥体中心主广场', recommended: true },
      { dir: 'right', label: '⚡ 奥体地形公园入口', level: 'easy', dest: '3连跳台 + 2组箱子特技区' },
    ],
    hudHint: '欢迎来到阳光大道！超宽压雪面放肆大回转刻滑，右侧可接入奥体地形公园！',
  },
  {
    id: 'S-XG', code: '星光', trailId: 'xingguang', name: '星光大道 · E索高山起点', distM: 45,
    openSides: [], splitterSide: 'right',
    ...pointAtTrailDist(byId['xingguang'], 45),
    signHeader: '中部峰区 E索上站 · 星光大道 (831m)',
    branches: [
      { dir: 'straight', label: '★ 星光大道 (高山初级绿道)', level: 'easy', dest: '宽阔平缓笔直下行 → Base-1 奥体中心', recommended: true },
    ],
    hudHint: '欢迎来到星光大道（初级宽道）！视野笔直开阔，放心练连续换刃直通奥体中心！',
  },
];

// 5. 索道、山峰、四大山脚、四大标志性地标、树林粉雪区与地形公园精确参数
const exportedLifts = [];
for (const el of osm.elements) {
  if (el.type !== 'way' || !el.tags?.aerialway) continue;
  const type = el.tags.aerialway;
  if (type === 'station') continue;
  const rawPts = (el.nodes || []).map((id) => nodeMap.get(id)).filter(Boolean).map((nd) => llToXZ(nd.lat, nd.lon));
  if (rawPts.length < 2) continue;
  const pts = rawPts.map((p) => [+p.x.toFixed(1), +sampleGrid(bakedHeight, p.x, p.z).toFixed(2), +p.z.toFixed(1)]);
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
  { name: '中部峰区 1211m', ...llToXZ(43.4035, 126.6203), elev: 1211 },
  { name: '大顶子山 1200m / 顶门', ...llToXZ(43.3994, 126.6048), elev: 1207 },
].map((pk) => ({ name: pk.name, x: +pk.x.toFixed(1), y: +sampleGrid(bakedHeight, pk.x, pk.z).toFixed(1), z: +pk.z.toFixed(1), elev: pk.elev }));

const baseAreas = [
  { id: 'base-1', name: 'Base-1 奥体中心 (C/E/G索)', ...llToXZ(43.4173, 126.6140) },
  { id: 'base-2', name: 'Base-2 北美时光 (H/K索)', ...llToXZ(43.4196, 126.6085) },
  { id: 'base-3', name: 'Base-3 南侧酒店 (J索)', ...llToXZ(43.4235, 126.6019) },
  { id: 'base-4', name: 'Base-4 远端山谷 (M索)', ...llToXZ(43.4167, 126.5878) },
].map((b) => ({ id: b.id, name: b.name, x: +b.x.toFixed(1), y: +sampleGrid(bakedHeight, b.x, b.z).toFixed(1), z: +b.z.toFixed(1) }));

const landmarks = [
  { id: 'summit-chalet', name: '大顶子山顶门小木屋', ...llToXZ(43.3994, 126.6049) },
  { id: 'nanlou-deck', name: '南楼山 1404.8m 顶峰观景台', ...llToXZ(43.411858, 126.654279) },
  { id: 'olympic-lodge', name: '奥体中心滑雪综合服务中心', ...llToXZ(43.4179, 126.6147) },
  { id: 'beimei-village', name: '北美时光度假小镇', ...llToXZ(43.4198, 126.6088) },
].map((lm) => ({ id: lm.id, name: lm.name, x: +lm.x.toFixed(1), y: +sampleGrid(bakedHeight, lm.x, lm.z).toFixed(1), z: +lm.z.toFixed(1) }));

// 大顶子山顶树林粉雪区（位于顶门小木屋后侧/D14 与 D9 上段之间自然林带）
const powderCenter = llToXZ(43.4018, 126.6062);
const powderStart = llToXZ(43.4002, 126.6058);
const powderZone = {
  id: 'zone-powder',
  name: '🌲 大顶子山树林粉雪区',
  center: [+powderCenter.x.toFixed(1), +sampleGrid(bakedHeight, powderCenter.x, powderCenter.z).toFixed(1), +powderCenter.z.toFixed(1)],
  start: [+powderStart.x.toFixed(1), +sampleGrid(bakedHeight, powderStart.x, powderStart.z).toFixed(1), +powderStart.z.toFixed(1)],
  radiusX: 165,
  radiusZ: 210,
  yaw: Math.atan2(powderCenter.x - powderStart.x, powderCenter.z - powderStart.z),
};

// 奥体轻量地形公园（295m 独立走廊：3 连跳台 S/M/L + 2 组箱子 Flat / Rainbow）
const parkTrail = byId['zone-park'];
const parkPts = parkTrail.points;
const p0 = parkPts[0], pEnd = parkPts[parkPts.length - 1];
const parkDx = pEnd[0] - p0[0], parkDz = pEnd[2] - p0[2];
const parkLen = Math.hypot(parkDx, parkDz) || 1;
const parkDirX = parkDx / parkLen, parkDirZ = parkDz / parkLen;
const parkYaw = Math.atan2(parkDirX, parkDirZ);

function parkFeatureAt(distM) {
  const x = p0[0] + parkDirX * distM;
  const z = p0[2] + parkDirZ * distM;
  return { x: +x.toFixed(1), y: +sampleGrid(bakedHeight, x, z).toFixed(2), z: +z.toFixed(1), yaw: +parkYaw.toFixed(3) };
}

const parkZone = {
  id: 'zone-park',
  name: '⚡ 奥体轻量地形公园',
  trailId: 'zone-park',
  start: [p0[0], p0[1], p0[2]],
  end: [pEnd[0], pEnd[1], pEnd[2]],
  yaw: +parkYaw.toFixed(3),
  features: [
    { type: 'jump', size: 'S', label: '小跳台 S (18°)', height: 1.4, length: 6.5, width: 7.5, boostVel: 7.2, ...parkFeatureAt(48) },
    { type: 'box', style: 'flat', label: '平直宽箱 Flat Box', height: 0.55, length: 10.5, width: 2.3, ...parkFeatureAt(100) },
    { type: 'jump', size: 'M', label: '中跳台 M (22°)', height: 2.2, length: 8.5, width: 8.5, boostVel: 9.2, ...parkFeatureAt(152) },
    { type: 'box', style: 'rainbow', label: '彩虹弧箱 Rainbow Box', height: 1.15, length: 12.0, width: 2.1, ...parkFeatureAt(202) },
    { type: 'jump', size: 'L', label: '大跳台 L (26°)', height: 3.0, length: 10.5, width: 9.5, boostVel: 11.4, ...parkFeatureAt(248) },
  ],
};

// 6. 编码 heightmap.png, normalmap.png, splatmap.png
console.log('5/7 编码 2049×2049 高度图、1024×1024 烘焙法线阴影图与权重图...');
const hmRgb = new Uint8Array(HM_SIZE * HM_SIZE * 3);
for (let i = 0; i < HM_SIZE * HM_SIZE; i++) {
  const norm = Math.max(0, Math.min(1, (bakedHeight[i] - MIN_ELEV) / ELEV_RANGE));
  const u16 = (Math.round(norm * 8191) << 3) & 0xffff;
  hmRgb[i * 3] = (u16 >> 8) & 0xff;
  hmRgb[i * 3 + 1] = u16 & 0xff;
  hmRgb[i * 3 + 2] = 0;
}
writeFileSync(path.join(OUT_DIR, 'heightmap.png'), encodePng(HM_SIZE, HM_SIZE, hmRgb, 3));

const normRgba = new Uint8Array(NORMAL_SIZE * NORMAL_SIZE * 4);
const cellM = WORLD_SIZE / (HM_SIZE - 1);
const sunX = 0.62, sunY = 0.42, sunZ = 0.66;
const sunLen = Math.hypot(sunX, sunY, sunZ);
const sDirX = sunX / sunLen, sDirY = sunY / sunLen, sDirZ = sunZ / sunLen;

for (let gz = 0; gz < NORMAL_SIZE; gz++) {
  const hRow = Math.min(HM_SIZE - 2, Math.max(1, Math.round((gz / (NORMAL_SIZE - 1)) * (HM_SIZE - 1))));
  for (let gx = 0; gx < NORMAL_SIZE; gx++) {
    const hCol = Math.min(HM_SIZE - 2, Math.max(1, Math.round((gx / (NORMAL_SIZE - 1)) * (HM_SIZE - 1))));
    const idx = hRow * HM_SIZE + hCol;
    const hL = bakedHeight[idx - 1], hR = bakedHeight[idx + 1];
    const hU = bakedHeight[idx - HM_SIZE], hD = bakedHeight[idx + HM_SIZE];

    const dhdx = (hR - hL) / (2 * cellM);
    const dhdz = (hD - hU) / (2 * cellM);
    const boost = trailMask[idx] > 0.2 ? 1.0 : 1.52;
    let nx = -dhdx * boost, ny = 1.0, nz = -dhdz * boost;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen; ny /= nLen; nz /= nLen;

    const rBig = 6;
    const hAvg =
      (bakedHeight[Math.max(0, hRow - rBig) * HM_SIZE + hCol] +
        bakedHeight[Math.min(HM_SIZE - 1, hRow + rBig) * HM_SIZE + hCol] +
        bakedHeight[hRow * HM_SIZE + Math.max(0, hCol - rBig)] +
        bakedHeight[hRow * HM_SIZE + Math.min(HM_SIZE - 1, hCol + rBig)]) * 0.25;
    const cavity = Math.max(-1, Math.min(1, (bakedHeight[idx] - hAvg) / 13));
    const sunDot = Math.max(0, nx * sDirX + ny * sDirY + nz * sDirZ);
    const aoVal = Math.max(0.4, Math.min(1.0, 0.76 + cavity * 0.18 + (sunDot - 0.45) * 0.26));

    const ni = (gz * NORMAL_SIZE + gx) * 4;
    normRgba[ni] = Math.round((nx * 0.5 + 0.5) * 63) << 2;
    normRgba[ni + 1] = Math.round((-nz * 0.5 + 0.5) * 63) << 2;
    normRgba[ni + 2] = Math.round((ny * 0.5 + 0.5) * 63) << 2;
    normRgba[ni + 3] = Math.round(aoVal * 63) << 2;
  }
}
writeFileSync(path.join(OUT_DIR, 'normalmap.png'), encodePng(NORMAL_SIZE, NORMAL_SIZE, normRgba, 4));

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
    const rock = Math.max(0, Math.min(1, (slope - 0.46) * 2.5)) * (1 - pm);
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

// 7. 生成全山雾凇林 trees.bin（并在大顶子山树林粉雪区适度稀疏均匀分布白桦/雾凇树，确保穿林爽滑不堵死！）
console.log('6/7 生成 14,000 棵全山雾凇松林与树林粉雪穿林区...');
let seed = 20261223;
function rand() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
const treeRecords = [];

// 先在大顶子山树林粉雪区放置间距 14–22m 的可穿行粉雪林树（留出畅快穿林走线）
for (let k = 0; k < 220; k++) {
  const x = powderZone.center[0] + (rand() * 2 - 1) * powderZone.radiusX * 0.9;
  const z = powderZone.center[2] + (rand() * 2 - 1) * powderZone.radiusZ * 0.9;
  // 避开起滑点 18m 内
  if (Math.hypot(x - powderZone.start[0], z - powderZone.start[2]) < 18) continue;
  const gx = Math.round(((x + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1));
  const gz = Math.round(((z + HALF_WORLD) / WORLD_SIZE) * (HM_SIZE - 1));
  if (gx < 2 || gx >= HM_SIZE - 2 || gz < 2 || gz >= HM_SIZE - 2) continue;
  const idx = gz * HM_SIZE + gx;
  if (trailMask[idx] > 0.05 || distField[idx] < 6) continue;
  // 保证树间距 ≥ 11m，方便高速穿林
  let tooClose = false;
  for (let j = 0; j < treeRecords.length; j++) {
    if (Math.hypot(x - treeRecords[j].x, z - treeRecords[j].z) < 11.5) { tooClose = true; break; }
  }
  if (tooClose) continue;
  const y = sampleGrid(bakedHeight, x, z);
  const scale = Math.round((0.85 + rand() * 0.7) * 100);
  const rotByte = Math.floor(rand() * 256);
  const yQuant = Math.max(0, Math.min(65535, Math.round(((y - MIN_ELEV) / ELEV_RANGE) * 65535)));
  treeRecords.push({ x: Math.round(x), z: Math.round(z), yq: yQuant, scale, rot: rotByte });
}

const MAX_TREES = 14000;
let attempts = 0;
while (treeRecords.length < MAX_TREES && attempts < 170000) {
  attempts++;
  let x, z;
  if (rand() < 0.78) {
    x = -2600 + rand() * 5900;
    z = -1800 + rand() * 4000;
  } else {
    x = -3800 + rand() * 7600;
    z = -3800 + rand() * 7600;
  }
  // 避开粉雪区内重复密植（已由上面专门控制间距）
  if (
    Math.abs(x - powderZone.center[0]) < powderZone.radiusX &&
    Math.abs(z - powderZone.center[2]) < powderZone.radiusZ
  ) continue;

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

  const nearBoost = distField[idx] < 170 ? 0.94 : 0.42;
  if (rand() > nearBoost) continue;

  const scale = Math.round((0.75 + rand() * 0.92) * 100);
  const rotByte = Math.floor(rand() * 256);
  const yQuant = Math.max(0, Math.min(65535, Math.round(((y - MIN_ELEV) / ELEV_RANGE) * 65535)));
  treeRecords.push({ x: Math.round(x), z: Math.round(z), yq: yQuant, scale, rot: rotByte });
}

const treeBuf = Buffer.alloc(treeRecords.length * 8);
for (let i = 0; i < treeRecords.length; i++) {
  const t = treeRecords[i], off = i * 8;
  treeBuf.writeInt16LE(t.x, off);
  treeBuf.writeInt16LE(t.z, off + 2);
  treeBuf.writeUInt16LE(t.yq, off + 4);
  treeBuf.writeUInt8(t.scale, off + 6);
  treeBuf.writeUInt8(t.rot, off + 7);
}
writeFileSync(path.join(OUT_DIR, 'trees.bin'), treeBuf);

// 8. 4 条「全山跨道连滑」认路任务卡 + 12 个沙盘空降点
const missions = [
  {
    id: 'mission-aoti',
    name: '青云切逍遥回奥体',
    stars: '进阶必练 ★★☆',
    startTrailId: 'd14-qingyun',
    highlightTrailIds: ['d14-qingyun', 'd15-xiaoyao'],
    targetTrailId: 'd15-xiaoyao',
    targetBaseKeyword: 'Base-1',
    routeCue: '顶门 D14 → J1 直行避开 D9 → J3 右切 D15 逍遥大道 → 奥体大厅',
    offRouteHint: '你已偏离「青云切逍遥」路线！想回奥体中心大厅，按 R 可退回上一岔口切入 D15 逍遥绿道。',
  },
  {
    id: 'mission-rime',
    name: '南楼雾凇岗梁连滑',
    stars: '风景观光 ★★☆',
    startTrailId: 'h6-gangliang',
    highlightTrailIds: ['h6-gangliang', 'yangguang', 'xingguang'],
    targetTrailId: 'h6-gangliang',
    targetBaseKeyword: 'Base-1',
    routeCue: 'D索南楼观景台 → H6 岗梁道赏雾凇山脊 → 顺接阳光/星光回奥体',
    offRouteHint: '已偏离南楼回厅主线，注意前方片区切换路牌，按 R 可秒回上一岔口。',
  },
  {
    id: 'mission-d9',
    name: '顶门挑战 D9 九号道',
    stars: '高手硬核 ★★★',
    startTrailId: 'd14-qingyun',
    highlightTrailIds: ['d14-qingyun', 'd9-jiuhao'],
    targetTrailId: 'd9-jiuhao',
    targetBaseKeyword: 'Base-1',
    routeCue: '顶门 D14 起滑 → J1 主动右切 D9 九号道（黑）→ 高速控速直冲 G索',
    offRouteHint: '错过 J1 右侧 D9 黑道入口！按 R 秒退回 J1 岔口，体验 30° 真实硬核陡坡！',
  },
  {
    id: 'mission-beimei',
    name: '北美时光 vs M索防走错',
    stars: '认路实战 ★★★',
    startTrailId: 'd14-qingyun',
    highlightTrailIds: ['d14-qingyun', 'd16-beimei'],
    targetTrailId: 'd16-beimei',
    targetBaseKeyword: 'Base-2',
    routeCue: '顶门 D14 → J3 枢纽严防左切 D26(M索) → J4 左切 D16 → 北美时光',
    offRouteHint: '📍 踩坑体验！拐进 D26 会滑入 Base-4 M索远端山谷（无法平滑回大厅），按 R 秒退回 J3！',
  },
];

// 写出 trails.json, lifts.json, manifest.json
console.log('7/7 写出 V0.3 JSON 与元数据...');
const featuredIds = exportedTrails.filter((t) => t.isFeatured).map((t) => t.id);
writeFileSync(
  path.join(OUT_DIR, 'trails.json'),
  JSON.stringify({ heroTrailId: 'd14-qingyun', featuredTrailIds: featuredIds, trails: exportedTrails, d14Junctions }),
  'utf8'
);
writeFileSync(path.join(OUT_DIR, 'lifts.json'), JSON.stringify({ lifts: exportedLifts }), 'utf8');

const manifest = {
  version: '0.3.0',
  resort: '北大湖滑雪度假区',
  heroTrailId: 'd14-qingyun',
  featuredTrailIds: featuredIds,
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
  featuredCount: featuredIds.length,
  liftCount: exportedLifts.length,
  peaks,
  baseAreas,
  landmarks,
  powderZone,
  parkZone,
  missions,
  attribution: 'Terrain: AWS Terrain Tiles z14 (Terrarium) · Trails & Lifts: © OpenStreetMap contributors / OpenSkiMap (ODbL)',
};
writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

const outFiles = ['manifest.json', 'heightmap.png', 'normalmap.png', 'splatmap.png', 'trails.json', 'lifts.json', 'trees.bin'];
let totalBytes = 0;
console.log('\n✓ V0.3 全山 10+1 精修道、粉雪区与地形公园烘焙完成:');
for (const f of outFiles) {
  const sz = statSync(path.join(OUT_DIR, f)).size;
  totalBytes += sz;
  console.log(`  - ${f.padEnd(16)} ${(sz / 1024).toFixed(1).padStart(7)} KB`);
}
console.log(`  合计原始体积: ${(totalBytes / 1024).toFixed(1)} KB (树木 ${treeRecords.length} 棵 / 全山雪道 ${exportedTrails.length} 条 / 核心精修 ${featuredIds.length} 条 / 索道 ${exportedLifts.length} 条)`);
