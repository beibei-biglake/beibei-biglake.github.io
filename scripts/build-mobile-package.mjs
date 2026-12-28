#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const OUT = path.resolve(ROOT, '..', 'beidahu-mobile-build');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(path.join(PUBLIC, 'sim'), path.join(OUT, 'sim'), { recursive: true });
mkdirSync(path.join(OUT, 'data', 'sim'), { recursive: true });
cpSync(path.join(PUBLIC, 'data', 'sim', 'beidahu'), path.join(OUT, 'data', 'sim', 'beidahu'), { recursive: true });

const remove = (relative) => {
  const file = path.join(OUT, relative);
  if (existsSync(file)) rmSync(file, { force: true });
};

for (const file of [
  'data/sim/beidahu/winter-cover-4k.webp',
  'data/sim/beidahu/winter-normal-4k.webp',
  'data/sim/beidahu/canopy-gi-4k.webp',
  'data/sim/beidahu/mountain-normal-4k.webp',
  'data/sim/beidahu/mountain-albedo-detail-4k.webp',
  'data/sim/beidahu/mountain-lightmap-cycles-4k.webp',
  'data/sim/beidahu/mountain-normal-2k.webp',
  'data/sim/beidahu/mountain-albedo-detail-2k.webp',
  'data/sim/beidahu/mountain-lightmap-cycles-2k.webp',
  'data/sim/beidahu/relief.png',
  'data/sim/beidahu/woods.png',
]) remove(file);

const modelDir = path.join(OUT, 'sim', 'models');
const keepModels = new Set([
  'rider-snowboard.glb', 'guest-snowboard.glb', 'npc-snowboard.glb',
  'lift-tower.glb', 'lift-cabin.glb', 'lift-station.glb',
  'landmark-snowfox.glb', 'landmark-summit-gate.glb',
  'landmark-qingyun-stone.glb', 'landmark-nanlou-monument.glb',
  'distant-mountains.glb', 'prop-floodlight.glb',
  'slots.json', 'rig-spec.json', 'winter-sky.webp', 'opening.webp',
  'forest-crowns.webp', 'needles.webp', 'old-turns.webp',
  'airlight.png', 'cirrus.webp',
]);
const slotsFile = path.join(modelDir, 'slots.json');
const slots = JSON.parse(readFileSync(slotsFile, 'utf8'));
const keepSlotKeys = new Set([
  'riderSnowboard', 'guestSnowboard', 'npcSnowboard', 'liftTower', 'liftCabin',
  'liftStation', 'landmarkFox', 'landmarkSummitGate', 'landmarkQingyunStone',
  'landmarkNanlouMonument', 'distantMountains', 'propFloodlight',
]);
for (const key of Object.keys(slots)) if (!keepSlotKeys.has(key)) slots[key] = null;
writeFileSync(slotsFile, `${JSON.stringify(slots, null, 2)}\n`);

for (const entry of (await import('node:fs')).readdirSync(modelDir, { withFileTypes: true })) {
  if (entry.isFile() && !keepModels.has(entry.name)) remove(path.join('sim', 'models', entry.name));
}

const launcher = `<!doctype html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta http-equiv="refresh" content="0;url=./sim/index.html?quality=low&touch=1&autostart=1&trail=d14-qingyun&atmo=morning"><title>北大湖 · 手机试玩</title></head>
<body style="margin:0;background:#0b192c;color:#f1f7ff;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh"><p>正在进入手机轻量版…<br><a href="./sim/index.html?quality=low&touch=1&autostart=1&trail=d14-qingyun&atmo=morning" style="color:#7dd3fc">点击进入</a></p><script>location.replace('./sim/index.html?quality=low&touch=1&autostart=1&trail=d14-qingyun&atmo=morning')</script></body></html>\n`;
writeFileSync(path.join(OUT, 'index.html'), launcher);
writeFileSync(path.join(OUT, 'README.txt'), `北大湖手机轻量包\n\n这是低画质、触控默认开启的静态试玩包，重点保留单板滑行、平花、雪道、缆车和关键地标。\n\n使用方式\n1. 解压后用静态服务器打开，不要直接双击 index.html。\n2. 电脑可在此目录运行 python -m http.server 8000。\n3. 手机与电脑在同一 Wi-Fi 时，访问 http://电脑IP:8000/。\n4. 也可以把整个目录上传到任意静态托管服务。\n\n在线轻量试玩\nhttps://beibei-biglake.github.io/sim/?quality=low&touch=1&autostart=1&trail=d14-qingyun&atmo=morning\n`);
writeFileSync(path.join(OUT, 'mobile-url.txt'), 'https://beibei-biglake.github.io/sim/?quality=low&touch=1&autostart=1&trail=d14-qingyun&atmo=morning\n');

const { readdirSync, statSync } = await import('node:fs');
function bytes(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
    const file = path.join(dir, entry.name);
    return sum + (entry.isDirectory() ? bytes(file) : statSync(file).size);
  }, 0);
}
console.log(JSON.stringify({ output: OUT, bytes: bytes(OUT), files: count(OUT), models: readdirSync(modelDir).length }, null, 2));

function count(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => sum + (entry.isDirectory() ? count(path.join(dir, entry.name)) : 1), 0);
}
