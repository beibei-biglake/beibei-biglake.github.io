#!/usr/bin/env node
/**
 * 拉取北大湖开源高程瓦片（AWS Terrain Tiles · Terrarium）与 OpenStreetMap 雪道/索道数据，
 * 以及自托管的 Three.js ES Module。
 * 原始下载缓存保存在 .local-ref/raw-cache/（已 gitignore，不进公开仓库）。
 * 用法：node scripts/terrain/fetch-data.mjs
 */
import { existsSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE_DIR = path.join(ROOT, '.local-ref', 'raw-cache');
const TILES_DIR = path.join(CACHE_DIR, 'terrarium-z14');
const VENDOR_DIR = path.join(ROOT, 'sim', 'vendor');

mkdirSync(TILES_DIR, { recursive: true });
mkdirSync(VENDOR_DIR, { recursive: true });

// 北大湖全山裁剪范围（覆盖南楼山 1404.8m、大顶子山 1200m 与外围远景山脊）
const BBOX = {
  south: 43.380,
  north: 43.460,
  west: 126.570,
  east: 126.670,
};

function lonLatToTile(lon, lat, z) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 25000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchOsm() {
  const outPath = path.join(CACHE_DIR, 'osm-beidahu.json');
  if (existsSync(outPath) && statSync(outPath).size > 5000) {
    console.log('✓ 复用已缓存 OSM 数据:', outPath);
    return;
  }
  const query = `[out:json][timeout:30];
(
  way["piste:type"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  relation["piste:type"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  way["aerialway"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  node["aerialway"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  node["natural"="peak"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
  way["landuse"="winter_sports"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
);
out body;
>;
out skel qt;`;

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  ];

  let lastErr = null;
  for (const ep of endpoints) {
    try {
      console.log('拉取 OSM 数据:', ep);
      const res = await fetchWithTimeout(
        ep,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'beibei-big-lake-sim-builder/0.1',
          },
          body: 'data=' + encodeURIComponent(query),
        },
        30000
      );
      const text = await res.text();
      const parsed = JSON.parse(text);
      writeFileSync(outPath, text, 'utf8');
      console.log(`✓ OSM 拉取成功，elements=${parsed.elements?.length ?? 0}`);
      return;
    } catch (err) {
      lastErr = err;
      console.warn('  备用切换，原因:', err.message);
    }
  }
  throw new Error('OSM Overpass 所有节点均失败: ' + lastErr?.message);
}

async function fetchTerrariumTiles() {
  const z = 14;
  const nw = lonLatToTile(BBOX.west, BBOX.north, z);
  const se = lonLatToTile(BBOX.east, BBOX.south, z);
  const meta = { z, xMin: nw.x, xMax: se.x, yMin: nw.y, yMax: se.y, tiles: [] };

  console.log(`拉取 Terrarium z=${z} 高精瓦片: x=${nw.x}..${se.x}, y=${nw.y}..${se.y}`);
  const jobs = [];
  for (let y = nw.y; y <= se.y; y++) {
    for (let x = nw.x; x <= se.x; x++) {
      const fname = `${z}_${x}_${y}.png`;
      const outPath = path.join(TILES_DIR, fname);
      meta.tiles.push({ z, x, y, file: fname });
      if (existsSync(outPath) && statSync(outPath).size > 500) {
        continue;
      }
      jobs.push({ x, y, outPath });
    }
  }
  // 并发 6 路拉取提速
  const concurrency = 6;
  let cursor = 0;
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${job.x}/${job.y}.png`;
      const res = await fetchWithTimeout(url, {}, 20000);
      const buf = Buffer.from(await res.arrayBuffer());
      writeFileSync(job.outPath, buf);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, () => worker()));
  writeFileSync(path.join(TILES_DIR, 'tiles.json'), JSON.stringify(meta, null, 2), 'utf8');
  console.log(`✓ Terrarium z=${z} 瓦片就绪，共 ${meta.tiles.length} 张`);
}

async function fetchThreeJs() {
  const outPath = path.join(VENDOR_DIR, 'three.module.min.js');
  if (existsSync(outPath) && statSync(outPath).size > 200000) {
    console.log('✓ 复用本地 Three.js:', outPath);
    return;
  }
  // 使用 r168 单文件 ESM 版本，无外部相对依赖，纯静态即插即用
  const urls = [
    'https://cdn.jsdelivr.net/npm/three@0.168.0/build/three.module.min.js',
    'https://unpkg.com/three@0.168.0/build/three.module.min.js',
  ];
  let lastErr = null;
  for (const url of urls) {
    try {
      console.log('拉取自托管 Three.js r168:', url);
      const res = await fetchWithTimeout(url, {}, 25000);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 200000) throw new Error(`文件异常偏小: ${buf.length} bytes`);
      writeFileSync(outPath, buf);
      console.log(`✓ Three.js 已自托管至 sim/vendor/three.module.min.js (${(buf.length / 1024).toFixed(1)} KB)`);
      return;
    } catch (err) {
      lastErr = err;
      console.warn('  备用切换，原因:', err.message);
    }
  }
  throw new Error('Three.js 下载失败: ' + lastErr?.message);
}

try {
  await Promise.all([fetchTerrariumTiles(), fetchThreeJs(), fetchOsm()]);
  console.log('✓ 全部外部基础数据拉取完成');
} catch (err) {
  console.error('✗ 拉取失败:', err.message);
  process.exit(1);
}
