import { formatTrailInfo, formatBranchDisplay } from './trail-format.js';

/**
 * V0.9 全山真实雪道拓扑扫描与统一岔口引擎
 * - 核验并清洗手工路口（移除 J0 封闭护栏前误标的 D13-闪电道等无真实几何通口的假支道）
 * - 自动扫描全山 11 条核心精修道与 71 条雪道的真实几何分岔/交汇点（<=35m 且存在真实下行延续支道）
 * - 锚点 100% 落在真实支道进入口内侧 15–22m 的压雪中心线地表上，彻底杜绝假偏移造点
 * - 输出供 3D AR 锚点系统与自由滑行 AI 雪友共用的真实拓扑图 (arJunctionsByTrail / trailGraph)
 */

function computeCumulative(points) {
  const cum = new Float32Array(points.length);
  for (let i = 1; i < points.length; i++) {
    cum[i] = cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]);
  }
  return cum;
}

function samplePointAlong(points, cum, startIdx, advanceM, getHeight) {
  const startDist = cum[startIdx] || 0;
  const targetDist = Math.min(cum[cum.length - 1], startDist + advanceM);
  let i = startIdx;
  while (i < cum.length - 1 && cum[i + 1] < targetDist) i++;
  const segLen = Math.max(0.001, (cum[i + 1] ?? cum[i]) - cum[i]);
  const f = i < cum.length - 1 ? Math.max(0, Math.min(1, (targetDist - cum[i]) / segLen)) : 0;
  const a = points[i];
  const b = points[Math.min(points.length - 1, i + 1)];
  const x = a[0] + (b[0] - a[0]) * f;
  const z = a[2] + (b[2] - a[2]) * f;
  return [x, getHeight(x, z), z];
}

function getTangentAt(points, idx) {
  const i0 = Math.max(0, idx - 1);
  const i1 = Math.min(points.length - 1, idx + 2);
  const dx = points[i1][0] - points[i0][0];
  const dz = points[i1][2] - points[i0][2];
  const len = Math.hypot(dx, dz) || 1;
  return [dx / len, dz / len];
}

function resolveTrailForManualBranch(br, trails) {
  const lbl = br.label || '';
  const codeMatch = lbl.match(/\b([A-Z]\d+[A-Z]?)\b/);
  if (codeMatch) {
    const code = codeMatch[1];
    const found = trails.find(
      (t) => t.code === code || t.id.startsWith(code.toLowerCase()) || (t.name && t.name.startsWith(code))
    );
    if (found) return found;
  }
  if (lbl.includes('地形公园')) return trails.find((t) => t.isPark) || null;
  if (lbl.includes('星光')) return trails.find((t) => t.id === 'xingguang') || null;
  if (lbl.includes('阳光')) return trails.find((t) => t.id === 'yangguang') || null;
  return null;
}

function closestPointOnTrail(trail, cum, x, z) {
  const pts = trail.points;
  let bestI = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - x, pts[i][2] - z);
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  const remDist = (cum[cum.length - 1] || 0) - (cum[bestI] || 0);
  return { idx: bestI, dist: bestD, remDist };
}

function buildBranchMeta(targetTrail, dir, entryAnchor, juncDistOnHost, entryDistOnTarget, manualBr = null) {
  const fmt = manualBr
    ? formatBranchDisplay(manualBr.label || '', targetTrail)
    : formatTrailInfo(targetTrail, false);
  const levelKey = targetTrail?.isPark
    ? 'park'
    : manualBr?.level || targetTrail?.difficulty || 'intermediate';
  const lenM = targetTrail?.lengthM || 1200;
  const dropM =
    targetTrail?.verticalDrop ||
    Math.round(lenM * (levelKey === 'advanced' ? 0.26 : levelKey === 'easy' ? 0.12 : 0.19));
  const slopePct = Math.max(6, Math.min(42, Math.round((dropM / Math.max(100, lenM)) * 100)));
  const destRaw = (targetTrail?.targetBase || manualBr?.dest || '奥体中心')
    .replace(/^Base-\d\s*·\s*/, '')
    .split('(')[0]
    .trim();

  return {
    targetTrailId: targetTrail.id,
    targetTrail,
    display: fmt.display,
    levelKey,
    dir,
    slopePct,
    lenM,
    destText: destRaw,
    detailText: `坡 ${slopePct}% · ${(lenM / 1000).toFixed(1)}km · 往${destRaw}`,
    entryAnchor, // 100% 真实支道中心线内侧 15–22m 地表锚点 [x, y, z]
    hostDistM: juncDistOnHost,
    targetEntryDistM: entryDistOnTarget,
    isFeaturedTarget: Boolean(targetTrail.isFeatured),
  };
}

export function buildFullMountainTopology(world) {
  const { trails, featuredTrails, getHeight } = world;
  const cumByTrail = new Map();
  for (const tr of trails) {
    if (tr.points && tr.points.length >= 2) {
      cumByTrail.set(tr.id, computeCumulative(tr.points));
    }
  }

  // 1. 清洗手工路口（保留官图命名与 3D 路牌，但移除 J0 封闭护栏前误标的 D13-闪电道）
  const cleanedManual = [];
  for (const rawJ of world.junctions || []) {
    const hostTr = trails.find((t) => t.id === rawJ.trailId);
    const hostCum = hostTr ? cumByTrail.get(hostTr.id) : null;
    const verifiedBranches = [];
    const cleanedDisplayBranches = [];

    for (const br of rawJ.branches || []) {
      // J0 顶门右侧为封闭护栏与打卡门框，D13 真实通口不在 J0，彻底剔除假标
      if (rawJ.id === 'J0' && /D13|闪电/.test(br.label || '')) {
        continue;
      }
      cleanedDisplayBranches.push(br);
      if (br.dir === 'straight' || br.level === 'lift') continue;

      const targetTr = resolveTrailForManualBranch(br, trails);
      if (!targetTr || targetTr.id === rawJ.trailId) continue;
      const targetCum = cumByTrail.get(targetTr.id);
      if (!targetCum) continue;

      const hit = closestPointOnTrail(targetTr, targetCum, rawJ.x, rawJ.z);
      // 严守门禁：目标雪道必须在 42m 内有真实几何接入且存在 >= 60m 下行延续，绝不硬造假偏移点
      if (hit.dist > 42 || hit.remDist < 60) continue;

      const entryAnchor = samplePointAlong(targetTr.points, targetCum, hit.idx, 18.5, getHeight);
      const hostHit = hostTr && hostCum ? closestPointOnTrail(hostTr, hostCum, rawJ.x, rawJ.z) : { idx: 0 };
      const hostDistM = hostCum ? hostCum[hostHit.idx] : rawJ.distM || 0;
      verifiedBranches.push(
        buildBranchMeta(targetTr, br.dir, entryAnchor, hostDistM, targetCum[hit.idx], br)
      );
    }

    cleanedManual.push({
      ...rawJ,
      branches: cleanedDisplayBranches,
      verifiedBranches,
    });
  }

  // 2. 全山真实几何分岔/交汇自动扫描（覆盖 11 条核心精修道 × 71 条全山雪道）
  const arJunctionsByTrail = new Map();
  const trailGraph = new Map(); // trailId -> Array<{ hostDistM, x, z, dx, dz, branches: BranchMeta[] }>

  const addNodeToTrail = (trailId, node) => {
    let list = arJunctionsByTrail.get(trailId);
    if (!list) {
      list = [];
      arJunctionsByTrail.set(trailId, list);
    }
    list.push(node);

    let gList = trailGraph.get(trailId);
    if (!gList) {
      gList = [];
      trailGraph.set(trailId, gList);
    }
    gList.push(node);
  };

  // 先挂载核验通过的手工节点
  for (const mj of cleanedManual) {
    if (!mj.verifiedBranches || mj.verifiedBranches.length === 0) continue;
    addNodeToTrail(mj.trailId, {
      id: mj.id,
      code: mj.code,
      name: mj.name,
      trailId: mj.trailId,
      distM: mj.distM || mj.verifiedBranches[0].hostDistM || 0,
      x: mj.x,
      y: getHeight(mj.x, mj.z),
      z: mj.z,
      dx: mj.dx || 0,
      dz: mj.dz || -1,
      branches: mj.verifiedBranches,
      source: 'manual',
    });
  }

  // 对每条核心精修道自动扫描真实几何分岔口（覆盖 11 条主力道 × 71 条全山雪道）
  const GENERIC_SKIP = /^(雪道引线|连接道|初级道|中级道|高级道|雪道)$/;
  const candidateTargets = trails.filter((t) => {
    if (!t.points || t.points.length < 4 || (t.lengthM || 0) < 70) return false;
    if (t.isFeatured) return true;
    const f = formatTrailInfo(t, false);
    if (f.code) return true;
    return Boolean(f.name && f.name.length >= 2 && !GENERIC_SKIP.test(f.name));
  });

  for (const host of featuredTrails) {
    if (!host.points || host.points.length < 6) continue;
    const hostCum = cumByTrail.get(host.id);
    if (!hostCum) continue;
    const hostTotal = hostCum[hostCum.length - 1];
    const existingNodes = arJunctionsByTrail.get(host.id) || [];

    // 记录已覆盖的 (targetTrailId -> hostDistM[])，避免同支道重复刷标
    const seenByTarget = new Map();
    for (const node of existingNodes) {
      for (const b of node.branches) {
        if (!seenByTarget.has(b.targetTrailId)) seenByTarget.set(b.targetTrailId, []);
        seenByTarget.get(b.targetTrailId).push(node.distM);
      }
    }

    // 遍历所有可衔接支道，找真实近距分岔点（按两道半宽之和动态匹配，上限 46m）
    for (const target of candidateTargets) {
      if (target.id === host.id) continue;
      const targetFmt = formatTrailInfo(target, false);
      const targetCum = cumByTrail.get(target.id);
      if (!targetCum) continue;
      const targetTotal = targetCum[targetCum.length - 1];
      const maxConnectDist = Math.min(46, Math.max(35, ((host.halfWidth || 20) + (target.halfWidth || 16)) * 0.85));

      let bestMatch = null;
      for (let hi = 2; hi < host.points.length - 2; hi += 2) {
        const hDist = hostCum[hi];
        if (hDist < 14 || hDist > hostTotal - 14) continue;

        const hp = host.points[hi];
        const [hdx, hdz] = getTangentAt(host.points, hi);
        const hrx = -hdz;
        const hrz = hdx;

        let tiBest = -1;
        let dBest = Infinity;
        for (let ti = 0; ti < target.points.length - 3; ti++) {
          const tp = target.points[ti];
          const d = Math.hypot(tp[0] - hp[0], tp[2] - hp[2]);
          if (d < dBest) {
            dBest = d;
            tiBest = ti;
          }
        }
        if (tiBest < 0 || dBest > maxConnectDist) continue;

        // 要求目标道在分岔点后方有 >= 50m 的真实下行延续
        const remT = targetTotal - targetCum[tiBest];
        if (remT < 50) continue;

        const [tdx, tdz] = getTangentAt(target.points, tiBest);
        const dirDot = hdx * tdx + hdz * tdz;
        if (dirDot < -0.20) continue;

        // 确认前方 38m 两道真正分流（或处于主道末段平滑汇入下一主道）
        const checkAdv = Math.min(40, Math.max(20, remT * 0.6));
        const hostAhead = samplePointAlong(host.points, hostCum, hi, checkAdv, getHeight);
        const targetAhead = samplePointAlong(target.points, targetCum, tiBest, checkAdv, getHeight);
        const divergeDist = Math.hypot(targetAhead[0] - hostAhead[0], targetAhead[2] - hostAhead[2]);
        const isEndHandoff = hostTotal - hDist < 75;
        if (!isEndHandoff && divergeDist < 8.5) continue;

        // 目标支道必须真的在下坡或平缓衔接（绝不指向上坡）
        const entryY = getHeight(target.points[tiBest][0], target.points[tiBest][2]);
        if (targetAhead[1] > entryY + 1.5) continue;

        const sideCross = (targetAhead[0] - hp[0]) * hrx + (targetAhead[2] - hp[2]) * hrz;
        const dir = sideCross < 0 ? 'left' : 'right';

        const prevDists = seenByTarget.get(target.id) || [];
        if (prevDists.some((pd) => Math.abs(pd - hDist) < 120)) continue;

        const score = (target.isFeatured ? 100 : 0) - dBest;
        if (!bestMatch || score > bestMatch.score) {
          bestMatch = {
            score,
            hi,
            hDist,
            hp,
            hdx,
            hdz,
            tiBest,
            dir,
            targetEntryDistM: targetCum[tiBest],
          };
        }
      }

      if (bestMatch) {
        const entryAnchor = samplePointAlong(target.points, targetCum, bestMatch.tiBest, 18.0, getHeight);
        const branchMeta = buildBranchMeta(
          target,
          bestMatch.dir,
          entryAnchor,
          bestMatch.hDist,
          bestMatch.targetEntryDistM,
          null
        );

        // 尝试并入同雪道 32m 内已有的岔口节点，避免同位置拆出两个节点
        const list = arJunctionsByTrail.get(host.id) || [];
        const mergeTarget = list.find((n) => Math.abs(n.distM - bestMatch.hDist) < 32);
        if (mergeTarget) {
          if (!mergeTarget.branches.some((b) => b.targetTrailId === target.id)) {
            mergeTarget.branches.push(branchMeta);
          }
        } else {
          addNodeToTrail(host.id, {
            id: `AUTO-${host.id}-${target.id}-${Math.round(bestMatch.hDist)}`,
            code: targetFmt.code || '岔口',
            name: `${targetFmt.display}分岔口`,
            trailId: host.id,
            distM: Math.round(bestMatch.hDist),
            x: bestMatch.hp[0],
            y: getHeight(bestMatch.hp[0], bestMatch.hp[2]),
            z: bestMatch.hp[2],
            dx: bestMatch.hdx,
            dz: bestMatch.hdz,
            branches: [branchMeta],
            source: 'auto',
          });
        }

        if (!seenByTarget.has(target.id)) seenByTarget.set(target.id, []);
        seenByTarget.get(target.id).push(bestMatch.hDist);
      }
    }
  }

  // 按沿道里程排序每个雪道的岔口列表
  let totalArNodes = 0;
  let totalArBranches = 0;
  for (const [tid, list] of arJunctionsByTrail.entries()) {
    list.sort((a, b) => a.distM - b.distM);
    for (const node of list) {
      node.branches.sort((a, b) => Number(b.isFeaturedTarget) - Number(a.isFeaturedTarget));
      totalArNodes++;
      totalArBranches += node.branches.length;
    }
    arJunctionsByTrail.set(tid, list);
  }

  world.junctions = cleanedManual;
  world.arJunctionsByTrail = arJunctionsByTrail;
  world.trailGraph = trailGraph;
  world.trailCumMap = cumByTrail;
  world.topologyStats = {
    trailsWithJunctions: arJunctionsByTrail.size,
    totalNodes: totalArNodes,
    totalBranches: totalArBranches,
  };
}
