#!/usr/bin/env node
/**
 * 「北北的大湖」V0.4 轻量化 3D GLB 精模生成脚本（Tripo OpenAPI）
 *
 * 密钥仅从环境变量读取（DSH_SECRET_TRIPO_API_KEY 或 TRIPO_API_KEY），严禁打印或落盘。
 * 用法：
 *   node scripts/gen-tripo-models.mjs                # 查余额 + 并发生成 5 个 GLB（跳过已有合法 GLB）
 *   node scripts/gen-tripo-models.mjs --check-only   # 仅测试连通性与余额
 *   node scripts/gen-tripo-models.mjs --force        # 强制重新生成全部 5 个模型
 *   node scripts/gen-tripo-models.mjs --only=pine-1.glb,pine-2.glb
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'sim', 'models');

let API_KEY = (process.env.DSH_SECRET_TRIPO_API_KEY || process.env.TRIPO_API_KEY || '').trim();
if ((API_KEY.startsWith('"') && API_KEY.endsWith('"')) || (API_KEY.startsWith("'") && API_KEY.endsWith("'"))) {
  API_KEY = API_KEY.slice(1, -1).trim();
}
if (/^bearer\s+/i.test(API_KEY)) {
  API_KEY = API_KEY.replace(/^bearer\s+/i, '').trim();
}
if (!API_KEY) {
  console.error('✗ 未检测到环境变量 DSH_SECRET_TRIPO_API_KEY（或 TRIPO_API_KEY），已终止。');
  process.exit(2);
}
if (API_KEY.includes('DSH_SECRET_') || API_KEY.startsWith('$')) {
  console.error('✗ 环境变量读取到了字面量占位符而非真实密钥（请检查是否误用单引号），已终止。');
  process.exit(2);
}

const args = process.argv.slice(2);
const CHECK_ONLY = args.includes('--check-only');
const FORCE = args.includes('--force');
const onlyArg = args.find((a) => a.startsWith('--only='));
const ONLY_SET = onlyArg
  ? new Set(onlyArg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean))
  : null;

const MODELS = [
  {
    file: 'rider-snowboard.glb',
    label: '珊瑚红单板滑手',
    faceLimit: 4500,
    prompt:
      'Stylized realistic snowboarder standing on a sleek teal-and-coral snowboard in a natural slightly bent-knee carving stance, wearing a coral red hooded ski jacket, dark charcoal snow pants, white ski helmet with dark reflective goggles, black gloves and snowboard boots strapped onto the board, compact dark backpack, clean game-ready 3D character asset with PBR textures, no ground base, no snow pile, no pedestal',
  },
  {
    file: 'pine-1.glb',
    label: '东北雾凇积雪冷杉 A',
    faceLimit: 1800,
    prompt:
      'Northeast China rime-frosted snow-covered spruce fir tree, natural layered conical evergreen branches heavily blanketed with fluffy white snow and winter frost, organic slightly asymmetrical silhouette, clean game-ready 3D environment asset with PBR textures, standalone trunk bottom, no ground base, no snow mound, no pedestal',
  },
  {
    file: 'pine-2.glb',
    label: '高挑修长雾凇松树 B',
    faceLimit: 1800,
    prompt:
      'Tall slender alpine rime-frosted pine tree with narrow slim silhouette and layered frosted branches covered in crisp winter snow and ice rime, noticeably taller and narrower proportions than a wide spruce, clean game-ready 3D environment asset with PBR textures, standalone trunk bottom, no ground base, no snow mound, no pedestal',
  },
  {
    file: 'lift-tower.glb',
    label: '钢构桁架索道塔架',
    faceLimit: 3000,
    prompt:
      'Modern alpine ski resort galvanized steel truss gondola lift support tower, clean structural lattice mast with bright safety orange foam impact padding wrapped around the lower base, wide top crossbeam with double-sided sheave wheel assemblies, clean game-ready 3D architectural asset with PBR textures, no ground slab, no snow base, no pedestal',
  },
  {
    file: 'lift-cabin.glb',
    label: '深色玻璃封闭吊厢',
    faceLimit: 2200,
    prompt:
      'Modern 8-person ski resort enclosed gondola lift cabin, sleek red-and-white aerodynamic body with dark tinted panoramic glass windows, sturdy curved steel hanger arm and top rope grip clamp, clean game-ready 3D vehicle asset with PBR textures, floating standalone cabin, no ground base, no pedestal',
  },
];

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function inspectGlbBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 20) {
    return { valid: false, reason: '文件过小（< 20 字节）' };
  }
  const magic = buf.subarray(0, 4).toString('ascii');
  if (magic !== 'glTF') {
    return { valid: false, reason: `魔数异常（期望 glTF，实际 ${JSON.stringify(magic)}）` };
  }
  const version = buf.readUInt32LE(4);
  const declaredLen = buf.readUInt32LE(8);
  if (version !== 2) {
    return { valid: false, reason: `GLB 版本异常（期望 2，实际 ${version}）` };
  }
  if (declaredLen !== buf.length) {
    return { valid: false, reason: `长度不匹配（头声明 ${declaredLen}，实际 ${buf.length}）` };
  }
  let meshes = null;
  let materials = null;
  let images = null;
  let triangles = null;
  try {
    const chunk0Len = buf.readUInt32LE(12);
    const chunk0Type = buf.readUInt32LE(16);
    if (chunk0Type === 0x4e4f534a && 20 + chunk0Len <= buf.length) {
      const gltf = JSON.parse(buf.subarray(20, 20 + chunk0Len).toString('utf8'));
      meshes = Array.isArray(gltf.meshes) ? gltf.meshes.length : 0;
      materials = Array.isArray(gltf.materials) ? gltf.materials.length : 0;
      images = Array.isArray(gltf.images) ? gltf.images.length : 0;
      let tri = 0;
      const accessors = gltf.accessors || [];
      for (const m of gltf.meshes || []) {
        for (const p of m.primitives || []) {
          if (typeof p.indices === 'number' && accessors[p.indices]) {
            tri += Math.floor((accessors[p.indices].count || 0) / 3);
          } else if (p.attributes && typeof p.attributes.POSITION === 'number' && accessors[p.attributes.POSITION]) {
            tri += Math.floor((accessors[p.attributes.POSITION].count || 0) / 3);
          }
        }
      }
      triangles = tri;
    }
  } catch {
    // JSON chunk 解析失败不影响魔数判定，但会在下方留空统计
  }
  return { valid: true, bytes: buf.length, version, meshes, materials, images, triangles };
}

function inspectGlbFile(filePath) {
  if (!existsSync(filePath)) return { valid: false, reason: '文件不存在' };
  try {
    const st = statSync(filePath);
    if (st.size < 20) return { valid: false, reason: '文件过小' };
    return inspectGlbBuffer(readFileSync(filePath));
  } catch (err) {
    return { valid: false, reason: err.message };
  }
}

async function fetchJson(url, options = {}, timeoutMs = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text: text.slice(0, 400) };
  } catch (err) {
    return { ok: false, status: 0, json: null, text: err.name === 'AbortError' ? '请求超时' : err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function detectApiAndBalance() {
  const candidates = [
    {
      version: 'v3-com',
      balanceUrl: 'https://openapi.tripo3d.com/v3/account/balance',
      submitUrl: 'https://openapi.tripo3d.com/v3/generation/text-to-model',
      taskUrl: (id) => `https://openapi.tripo3d.com/v3/tasks/${id}`,
      buildBody: (m) => ({
        prompt: m.prompt,
        face_limit: m.faceLimit,
        texture: true,
        pbr: true,
      }),
    },
    {
      version: 'v2-com',
      balanceUrl: 'https://api.tripo3d.com/v2/openapi/user/balance',
      submitUrl: 'https://api.tripo3d.com/v2/openapi/task',
      taskUrl: (id) => `https://api.tripo3d.com/v2/openapi/task/${id}`,
      buildBody: (m) => ({
        type: 'text_to_model',
        prompt: m.prompt,
        face_limit: m.faceLimit,
        texture: true,
        pbr: true,
      }),
    },
    {
      version: 'v3-ai',
      balanceUrl: 'https://openapi.tripo3d.ai/v3/account/balance',
      submitUrl: 'https://openapi.tripo3d.ai/v3/generation/text-to-model',
      taskUrl: (id) => `https://openapi.tripo3d.ai/v3/tasks/${id}`,
      buildBody: (m) => ({
        prompt: m.prompt,
        face_limit: m.faceLimit,
        texture: true,
        pbr: true,
      }),
    },
    {
      version: 'v2-ai',
      balanceUrl: 'https://api.tripo3d.ai/v2/openapi/user/balance',
      submitUrl: 'https://api.tripo3d.ai/v2/openapi/task',
      taskUrl: (id) => `https://api.tripo3d.ai/v2/openapi/task/${id}`,
      buildBody: (m) => ({
        type: 'text_to_model',
        prompt: m.prompt,
        face_limit: m.faceLimit,
        texture: true,
        pbr: true,
      }),
    },
  ];

  const failures = [];
  for (const api of candidates) {
    const r = await fetchJson(api.balanceUrl, { method: 'GET' }, 20000);
    if (r.ok && r.json && (r.json.code === 0 || r.json.data)) {
      const data = r.json.data || r.json;
      return { api, balanceData: data };
    }
    failures.push(`${api.version}: HTTP ${r.status} ${r.json?.message || r.text}`);
  }
  throw new Error(`Tripo 余额探测失败 -> ${failures.join(' | ')}`);
}

function extractModelUrl(data) {
  if (!data || typeof data !== 'object') return null;
  const out = data.output || {};
  const res = data.result || {};
  const candidates = [
    out.pbr_model,
    out.model_url,
    out.model,
    out.base_model,
    res.pbr_model?.url,
    res.model?.url,
    res.base_model?.url,
    data.pbr_model,
    data.model_url,
  ];
  for (const u of candidates) {
    if (typeof u === 'string' && u.startsWith('http')) return u;
  }
  return null;
}

async function submitTask(api, spec) {
  let body = api.buildBody(spec);
  let r = await fetchJson(api.submitUrl, { method: 'POST', body: JSON.stringify(body) }, 30000);
  // 兼容 v3 可能强制要求 model 参数的情况
  if ((!r.ok || (r.json && r.json.code !== 0)) && api.version.startsWith('v3') && !body.model) {
    const msg = `${r.json?.message || r.text || ''}`.toLowerCase();
    if (msg.includes('model')) {
      body = { ...body, model: 'v3.1-20260211' };
      r = await fetchJson(api.submitUrl, { method: 'POST', body: JSON.stringify(body) }, 30000);
    }
  }
  if (!r.ok || !r.json || (typeof r.json.code === 'number' && r.json.code !== 0)) {
    throw new Error(`提交失败 HTTP ${r.status}: ${r.json?.message || r.text}`);
  }
  const taskId = r.json.data?.task_id || r.json.task_id;
  if (!taskId) {
    throw new Error(`返回缺少 task_id: ${r.text}`);
  }
  return taskId;
}

async function downloadGlb(url, destPath) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}`);
    const arr = await res.arrayBuffer();
    const buf = Buffer.from(arr);
    const check = inspectGlbBuffer(buf);
    if (!check.valid) throw new Error(`GLB 校验失败：${check.reason}`);
    writeFileSync(destPath, buf);
    return check;
  } finally {
    clearTimeout(timer);
  }
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });

  console.log('1) 探测 Tripo API 连通性与余额...');
  const { api, balanceData } = await detectApiAndBalance();
  const balanceNum = Number(balanceData.balance ?? balanceData.balance_amount ?? NaN);
  const frozenNum = Number(balanceData.frozen ?? balanceData.frozen_amount ?? 0);
  console.log(
    `✓ 连通成功（接口 ${api.version}）：balance=${Number.isFinite(balanceNum) ? balanceNum : JSON.stringify(balanceData)} frozen=${frozenNum}`
  );

  if (CHECK_ONLY) {
    process.exit(0);
  }
  if (Number.isFinite(balanceNum) && balanceNum <= 0) {
    console.error('✗ 账户余额为 0，已停止提交生成任务。');
    process.exit(3);
  }

  const targets = ONLY_SET ? MODELS.filter((m) => ONLY_SET.has(m.file)) : MODELS;
  const results = new Map();
  const pending = [];

  for (const spec of targets) {
    const dest = path.join(OUT_DIR, spec.file);
    if (!FORCE) {
      const existing = inspectGlbFile(dest);
      if (existing.valid) {
        console.log(`↷ 跳过已有合法模型：${spec.file} (${formatMB(existing.bytes)}, ${existing.triangles ?? '?'} tris)`);
        results.set(spec.file, { status: 'skipped_existing', ...existing });
        continue;
      }
    }
    pending.push(spec);
  }

  if (pending.length === 0) {
    console.log('✓ 目标模型均已存在且校验合法。');
    printSummary(targets, results);
    return;
  }

  console.log(`2) 并发提交 ${pending.length} 个 text_to_model 生成任务...`);
  const active = [];
  await Promise.all(
    pending.map(async (spec) => {
      try {
        const taskId = await submitTask(api, spec);
        console.log(`  + 已提交 ${spec.file} (face_limit=${spec.faceLimit}) -> task_id=${taskId}`);
        active.push({ spec, taskId, lastStatus: 'submitted', lastProgress: -1 });
      } catch (err) {
        console.error(`  ✗ 提交失败 ${spec.file}: ${err.message}`);
        results.set(spec.file, { status: 'submit_failed', error: err.message });
      }
    })
  );

  if (active.length === 0) {
    printSummary(targets, results);
    process.exit(1);
  }

  console.log(`3) 轮询 ${active.length} 个任务进度（单轮上限 6 分钟）...`);
  const deadline = Date.now() + 360_000;
  let remaining = [...active];
  let round = 0;

  while (remaining.length > 0 && Date.now() < deadline) {
    await sleep(round === 0 ? 3000 : 5000);
    round += 1;
    const nextRemaining = [];

    await Promise.all(
      remaining.map(async (item) => {
        const r = await fetchJson(api.taskUrl(item.taskId), { method: 'GET' }, 25000);
        if (!r.ok || !r.json) {
          console.warn(`  ! 轮询异常 ${item.spec.file}: HTTP ${r.status} ${r.text}`);
          nextRemaining.push(item);
          return;
        }
        const data = r.json.data || r.json;
        const st = String(data.status || 'unknown').toLowerCase();
        const prog = typeof data.progress === 'number' ? data.progress : -1;
        if (st !== item.lastStatus || (prog >= 0 && prog !== item.lastProgress && round % 2 === 0)) {
          item.lastStatus = st;
          item.lastProgress = prog;
          console.log(`  · ${item.spec.file}: ${st}${prog >= 0 ? ` (${prog}%)` : ''}`);
        }

        if (st === 'success' || st === 'succeeded' || st === 'completed') {
          const url = extractModelUrl(data);
          if (!url) {
            const keys = Object.keys(data.output || data.result || {});
            console.error(`  ✗ ${item.spec.file} 已完成但未找到模型下载链接，output keys=${JSON.stringify(keys)}`);
            results.set(item.spec.file, { status: 'no_url', error: `output keys=${keys.join(',')}` });
            return;
          }
          try {
            const dest = path.join(OUT_DIR, item.spec.file);
            const info = await downloadGlb(url, dest);
            console.log(
              `  ✓ 已落盘并校验 ${item.spec.file}: ${formatMB(info.bytes)}, ${info.triangles ?? '?'} tris, meshes=${info.meshes}, mats=${info.materials}, imgs=${info.images}`
            );
            results.set(item.spec.file, { status: 'ok', taskId: item.taskId, ...info });
          } catch (err) {
            console.error(`  ✗ 下载/校验失败 ${item.spec.file}: ${err.message}`);
            results.set(item.spec.file, { status: 'download_failed', taskId: item.taskId, error: err.message });
          }
          return;
        }

        if (st === 'failed' || st === 'cancelled' || st === 'canceled' || st === 'expired' || st === 'banned') {
          const reason = data.message || data.error || st;
          console.error(`  ✗ 任务失败 ${item.spec.file}: ${reason}`);
          results.set(item.spec.file, { status: st, taskId: item.taskId, error: String(reason) });
          return;
        }

        nextRemaining.push(item);
      })
    );

    remaining = nextRemaining;
  }

  for (const item of remaining) {
    console.error(`  ✗ 任务超时未完成 ${item.spec.file} (最后状态 ${item.lastStatus}, task_id=${item.taskId})`);
    results.set(item.spec.file, { status: 'timeout', taskId: item.taskId, lastStatus: item.lastStatus });
  }

  printSummary(targets, results);

  const anyFailed = targets.some((t) => {
    const r = results.get(t.file);
    return !r || (r.status !== 'ok' && r.status !== 'skipped_existing');
  });
  if (anyFailed) process.exit(1);
}

function printSummary(targets, results) {
  console.log('\n=== 生成汇总 ===');
  let totalBytes = 0;
  let okCount = 0;
  for (const t of targets) {
    const r = results.get(t.file) || { status: 'missing' };
    if (r.bytes) totalBytes += r.bytes;
    if (r.status === 'ok' || r.status === 'skipped_existing') okCount += 1;
    const sizeStr = r.bytes ? `${formatMB(r.bytes)} (${r.bytes} B)` : '-';
    const triStr = r.triangles != null ? `${r.triangles} tris` : '-';
    console.log(`- ${t.file} [${t.label}]: ${r.status} | ${sizeStr} | ${triStr}${r.error ? ` | ${r.error}` : ''}`);
  }
  console.log(`完成：${okCount}/${targets.length}，总体积：${formatMB(totalBytes)}`);
}

main().catch((err) => {
  console.error(`✗ 执行异常：${err.message}`);
  process.exit(1);
});
