#!/usr/bin/env node
/**
 * 数据格式校验脚本（零依赖，Node >= 18）
 * 用法：node scripts/validate-data.mjs
 * 退出码：0 全部通过；1 存在错误
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const stats = { resorts: 0, trails: 0, gearCategories: 0, gearItems: 0, trips: 0 };

function fail(file, pathText, message) {
  errors.push(`${file} › ${pathText}：${message}`);
}

function readJson(file) {
  const full = path.join(ROOT, 'data', file);
  if (!existsSync(full)) {
    fail(file, '(文件)', '文件不存在');
    return null;
  }
  try {
    // 去掉部分 Windows 编辑器可能写入的 UTF-8 BOM，避免误报
    return JSON.parse(readFileSync(full, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    fail(file, '(整体)', `JSON 解析失败：${err.message}`);
    return null;
  }
}

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const isPositiveNumber = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isNonNegativeNumber = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isInteger = (v) => typeof v === 'number' && Number.isInteger(v);

function isValidDate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function checkRequiredString(obj, keys, file, pathText) {
  for (const key of keys) {
    if (!isNonEmptyString(obj[key])) fail(file, `${pathText}.${key}`, '必填字段，不能为空');
  }
}

/* ---------- 1. resorts.json ---------- */

const levelsDefault = ['初级', '中级', '高级', '专家'];
const resortsData = readJson('resorts.json');
const resortIds = new Set();
const trailIds = new Set();

if (resortsData) {
  const file = 'resorts.json';
  const levels = Array.isArray(resortsData.levels) && resortsData.levels.length
    ? resortsData.levels
    : levelsDefault;

  if (!Array.isArray(resortsData.resorts) || resortsData.resorts.length === 0) {
    fail(file, 'resorts', '必须是非空数组');
  } else {
    resortsData.resorts.forEach((resort, ri) => {
      const rp = `resorts[${ri}]`;
      stats.resorts += 1;
      if (!resort || typeof resort !== 'object') {
        fail(file, rp, '必须是对象');
        return;
      }
      checkRequiredString(resort, ['id', 'name', 'region', 'tagline'], file, rp);

      if (isNonEmptyString(resort.id)) {
        if (resortIds.has(resort.id)) fail(file, `${rp}.id`, `雪场 id 重复：${resort.id}`);
        resortIds.add(resort.id);
      }

      if (resort.stats !== undefined) {
        const sn = ['peakElevation', 'baseElevation', 'verticalDrop', 'trailCount', 'liftCount', 'longestTrail'];
        sn.forEach((k) => {
          if (resort.stats[k] !== undefined && !isNonNegativeNumber(resort.stats[k])) {
            fail(file, `${rp}.stats.${k}`, '必须是非负数字');
          }
        });
      }

      if (resort.highlights !== undefined) {
        if (!Array.isArray(resort.highlights)) {
          fail(file, `${rp}.highlights`, '必须是数组');
        } else {
          resort.highlights.forEach((h, hi) => {
            const hp = `${rp}.highlights[${hi}]`;
            if (!h || typeof h !== 'object') {
              fail(file, hp, '必须是 { title, desc } 对象');
              return;
            }
            checkRequiredString(h, ['title', 'desc'], file, hp);
          });
        }
      }

      if (!Array.isArray(resort.trails) || resort.trails.length === 0) {
        fail(file, `${rp}.trails`, '必须是非空数组');
        return;
      }

      resort.trails.forEach((trail, ti) => {
        const tp = `${rp}.trails[${ti}]`;
        stats.trails += 1;
        if (!trail || typeof trail !== 'object') {
          fail(file, tp, '必须是对象');
          return;
        }
        checkRequiredString(trail, ['id', 'name', 'area', 'level', 'snowType'], file, tp);

        if (isNonEmptyString(trail.id)) {
          if (trailIds.has(trail.id)) fail(file, `${tp}.id`, `雪道 id 重复：${trail.id}`);
          trailIds.add(trail.id);
        }
        if (isNonEmptyString(trail.level) && !levels.includes(trail.level)) {
          fail(file, `${tp}.level`, `难度必须是 ${levels.join(' / ')} 之一，当前为「${trail.level}」`);
        }
        ['lengthM', 'verticalM', 'maxSlopeDeg'].forEach((k) => {
          if (!isPositiveNumber(trail[k])) fail(file, `${tp}.${k}`, '必须是大于 0 的数字');
        });
        if (typeof trail.open !== 'boolean') {
          fail(file, `${tp}.open`, '必须是 true 或 false');
        }
        if (trail.tip !== undefined && typeof trail.tip !== 'string') {
          fail(file, `${tp}.tip`, '必须是字符串');
        }
      });
    });
  }
}

/* ---------- 2. gear-checklist.json ---------- */

const gearData = readJson('gear-checklist.json');
if (gearData) {
  const file = 'gear-checklist.json';
  if (!Array.isArray(gearData.categories) || gearData.categories.length === 0) {
    fail(file, 'categories', '必须是非空数组');
  } else {
    const catIds = new Set();
    const itemIds = new Set();
    gearData.categories.forEach((cat, ci) => {
      const cp = `categories[${ci}]`;
      stats.gearCategories += 1;
      if (!cat || typeof cat !== 'object') {
        fail(file, cp, '必须是对象');
        return;
      }
      checkRequiredString(cat, ['id', 'name'], file, cp);
      if (isNonEmptyString(cat.id)) {
        if (catIds.has(cat.id)) fail(file, `${cp}.id`, `分类 id 重复：${cat.id}`);
        catIds.add(cat.id);
      }
      if (!Array.isArray(cat.items) || cat.items.length === 0) {
        fail(file, `${cp}.items`, '必须是非空数组');
        return;
      }
      cat.items.forEach((item, ii) => {
        const ip = `${cp}.items[${ii}]`;
        stats.gearItems += 1;
        if (!item || typeof item !== 'object') {
          fail(file, ip, '必须是对象');
          return;
        }
        checkRequiredString(item, ['id', 'name'], file, ip);
        if (isNonEmptyString(item.id)) {
          if (itemIds.has(item.id)) fail(file, `${ip}.id`, `装备 id 重复：${item.id}`);
          itemIds.add(item.id);
        }
        if (typeof item.essential !== 'boolean') {
          fail(file, `${ip}.essential`, '必须是 true 或 false');
        }
        if (item.note !== undefined && typeof item.note !== 'string') {
          fail(file, `${ip}.note`, '必须是字符串');
        }
      });
    });
  }
}

/* ---------- 3. trips.json ---------- */

const tripsData = readJson('trips.json');
if (tripsData) {
  const file = 'trips.json';
  if (!Array.isArray(tripsData.trips) || tripsData.trips.length === 0) {
    fail(file, 'trips', '必须是非空数组');
  } else {
    const tripIds = new Set();
    tripsData.trips.forEach((trip, ti) => {
      const tp = `trips[${ti}]`;
      stats.trips += 1;
      if (!trip || typeof trip !== 'object') {
        fail(file, tp, '必须是对象');
        return;
      }
      checkRequiredString(trip, ['id', 'title', 'owner', 'contact', 'status'], file, tp);

      if (isNonEmptyString(trip.id)) {
        if (tripIds.has(trip.id)) fail(file, `${tp}.id`, `约滑 id 重复：${trip.id}`);
        tripIds.add(trip.id);
      }

      if (!isValidDate(trip.startDate)) {
        fail(file, `${tp}.startDate`, '必须是合法日期，格式 YYYY-MM-DD');
      }
      if (!isValidDate(trip.endDate)) {
        fail(file, `${tp}.endDate`, '必须是合法日期，格式 YYYY-MM-DD');
      } else if (isValidDate(trip.startDate) && trip.endDate < trip.startDate) {
        fail(file, `${tp}.endDate`, '不能早于 startDate');
      }

      if (!isNonEmptyString(trip.resortId)) {
        fail(file, `${tp}.resortId`, '必填字段，不能为空');
      } else if (resortIds.size && !resortIds.has(trip.resortId)) {
        fail(file, `${tp}.resortId`, `在 resorts.json 中找不到雪场 id「${trip.resortId}」`);
      }

      if (!isInteger(trip.slots) || trip.slots < 1) {
        fail(file, `${tp}.slots`, '必须是大于等于 1 的整数');
      }
      if (!isInteger(trip.joined) || trip.joined < 0) {
        fail(file, `${tp}.joined`, '必须是大于等于 0 的整数');
      }
      if (isInteger(trip.slots) && isInteger(trip.joined) && trip.joined > trip.slots) {
        fail(file, `${tp}.joined`, '不能超过 slots（总名额）');
      }

      ['transport', 'price', 'note', 'style', 'level'].forEach((k) => {
        if (trip[k] !== undefined && typeof trip[k] !== 'string') {
          fail(file, `${tp}.${k}`, '必须是字符串');
        }
      });
    });
  }
}

/* ---------- 4. sim/beidahu 3D 数据轻校验 ---------- */

const simManifestPath = path.join(ROOT, 'data', 'sim', 'beidahu', 'manifest.json');
if (existsSync(simManifestPath)) {
  const simManifest = readJson('sim/beidahu/manifest.json');
  const simTrails = readJson('sim/beidahu/trails.json');
  const simLifts = readJson('sim/beidahu/lifts.json');
  if (simManifest) {
    if (!isPositiveNumber(simManifest.worldSizeM)) fail('sim/beidahu/manifest.json', 'worldSizeM', '必须是正数');
    if (!isNonEmptyString(simManifest.heroTrailId)) fail('sim/beidahu/manifest.json', 'heroTrailId', '不能为空');
  }
  if (simTrails) {
    if (!Array.isArray(simTrails.trails) || simTrails.trails.length === 0) {
      fail('sim/beidahu/trails.json', 'trails', '必须是非空数组');
    }
    if (!Array.isArray(simTrails.d14Junctions) || simTrails.d14Junctions.length === 0) {
      fail('sim/beidahu/trails.json', 'd14Junctions', '必须是非空数组');
    }
  }
  if (simLifts && (!Array.isArray(simLifts.lifts) || simLifts.lifts.length === 0)) {
    fail('sim/beidahu/lifts.json', 'lifts', '必须是非空数组');
  }
  for (const binFile of [
    'heightmap.png',
    'normalmap.png',
    'splatmap.png',
    'trees.bin',
    'relief.png', 'woods.png', 'range.png', 'range-normal.webp',
    'horizon.webp', 'granite.webp', 'granite-normal.webp',
    'canopy-gi-4k.webp', 'canopy-gi-2k.webp',
    'winter-cover-4k.webp', 'winter-cover-2k.webp',
    'winter-normal-4k.webp', 'winter-normal-2k.webp',
    'mountain-normal-4k.webp',
    'mountain-normal-2k.webp',
    'mountain-lightmap-cycles-4k.webp',
    'mountain-lightmap-cycles-2k.webp',
    'mountain-albedo-detail-4k.webp',
    'mountain-albedo-detail-2k.webp',
  ]) {
    if (!existsSync(path.join(ROOT, 'data', 'sim', 'beidahu', binFile))) {
      fail(`sim/beidahu/${binFile}`, '(文件)', '缺少 3D 模拟所需静态资源');
    }
  }
}

/* ---------- 输出结果 ---------- */

console.log('北北的大湖 · 数据校验');
console.log(
  `读取：雪场 ${stats.resorts} 家 / 雪道 ${stats.trails} 条 / 装备分类 ${stats.gearCategories} 个（${stats.gearItems} 项）/ 约滑 ${stats.trips} 局`
);

if (errors.length) {
  console.error(`\n✗ 发现 ${errors.length} 个问题：`);
  errors.forEach((e, i) => console.error(`  ${i + 1}. ${e}`));
  process.exit(1);
}

console.log('\n✓ 全部通过，data/*.json 格式正确');
