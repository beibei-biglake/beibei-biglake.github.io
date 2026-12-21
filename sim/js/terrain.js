import * as THREE from '../vendor/three.module.min.js';
import { buildHighResTrailMeshes, buildSafetyNetting } from './trail-assets.js';

/**
 * V0.2 加载北大湖全山 2049×2049 高精地形、法线阴影、6 条招牌道、13,500 雾凇林、19 条索道与四大标志地标
 */

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`图片加载失败: ${url}`));
    img.src = url;
  });
}

function getImagePixels(img) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, img.width, img.height);
}

export async function loadBeidahuWorld(baseUrl, onProgress = () => {}) {
  onProgress(10, '读取全山 2049 高精地形、6 条招牌道与 70 条全山拓扑...');
  const [manifest, trailsData, liftsData, treeBuf, hmImg, normImg, splatImg] = await Promise.all([
    fetch(`${baseUrl}/manifest.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trails.json`).then((r) => r.json()),
    fetch(`${baseUrl}/lifts.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trees.bin`).then((r) => r.arrayBuffer()),
    loadImage(`${baseUrl}/heightmap.png`),
    loadImage(`${baseUrl}/normalmap.png`),
    loadImage(`${baseUrl}/splatmap.png`),
  ]);

  onProgress(42, '解码 2049×2049 RG16 真实高程场与烘焙山脊 AO...');
  const hmPixels = getImagePixels(hmImg);
  const normPixels = getImagePixels(normImg);
  const splatPixels = getImagePixels(splatImg);

  const hmSize = manifest.heightmapSize;
  const normSize = normImg.width;
  const splatSize = manifest.splatmapSize;
  const worldSize = manifest.worldSizeM;
  const halfWorld = worldSize * 0.5;
  const minElev = manifest.minElevM;
  const elevRange = manifest.maxElevM - minElev;

  const heights = new Float32Array(hmSize * hmSize);
  for (let i = 0; i < heights.length; i++) {
    const p = i * 4;
    const u16 = (hmPixels.data[p] << 8) | hmPixels.data[p + 1];
    heights[i] = minElev + (u16 / 65535) * elevRange;
  }

  function getHeight(x, z) {
    const u = ((x + halfWorld) / worldSize) * (hmSize - 1);
    const v = ((z + halfWorld) / worldSize) * (hmSize - 1);
    const ix = Math.max(0, Math.min(hmSize - 2, Math.floor(u)));
    const iz = Math.max(0, Math.min(hmSize - 2, Math.floor(v)));
    const fx = Math.max(0, Math.min(1, u - ix));
    const fz = Math.max(0, Math.min(1, v - iz));
    const i00 = iz * hmSize + ix;
    return (
      (heights[i00] + (heights[i00 + 1] - heights[i00]) * fx) * (1 - fz) +
      (heights[i00 + hmSize] + (heights[i00 + hmSize + 1] - heights[i00 + hmSize]) * fx) * fz
    );
  }

  function getNormal(x, z, out = new THREE.Vector3()) {
    const eps = 2.5;
    const hL = getHeight(x - eps, z);
    const hR = getHeight(x + eps, z);
    const hU = getHeight(x, z - eps);
    const hD = getHeight(x, z + eps);
    return out.set(hL - hR, 2 * eps, hU - hD).normalize();
  }

  function getBakedAO(x, z) {
    const gx = Math.max(0, Math.min(normSize - 1, Math.round(((x + halfWorld) / worldSize) * (normSize - 1))));
    const gz = Math.max(0, Math.min(normSize - 1, Math.round(((z + halfWorld) / worldSize) * (normSize - 1))));
    return normPixels.data[(gz * normSize + gx) * 4 + 3] / 255;
  }

  function getSurfaceInfo(x, z) {
    const gx = Math.max(0, Math.min(splatSize - 1, Math.round(((x + halfWorld) / worldSize) * (splatSize - 1))));
    const gz = Math.max(0, Math.min(splatSize - 1, Math.round(((z + halfWorld) / worldSize) * (splatSize - 1))));
    const idx = (gz * splatSize + gx) * 4;
    return {
      piste: splatPixels.data[idx] / 255,
      forest: splatPixels.data[idx + 1] / 255,
      rock: splatPixels.data[idx + 2] / 255,
      corridor: splatPixels.data[idx + 3] / 255,
    };
  }

  const treeCount = treeBuf.byteLength / 8;
  const view = new DataView(treeBuf);
  const trees = new Float32Array(treeCount * 5);
  const CELL = 16;
  const treeGrid = new Map();
  for (let i = 0; i < treeCount; i++) {
    const off = i * 8;
    const tx = view.getInt16(off, true);
    const tz = view.getInt16(off + 2, true);
    const yq = view.getUint16(off + 4, true);
    const sc = view.getUint8(off + 6) / 100;
    const rot = (view.getUint8(off + 7) / 255) * Math.PI * 2;
    const ty = minElev + (yq / 65535) * elevRange;
    const ti = i * 5;
    trees[ti] = tx; trees[ti + 1] = ty; trees[ti + 2] = tz; trees[ti + 3] = sc; trees[ti + 4] = rot;

    const key = `${Math.floor(tx / CELL)},${Math.floor(tz / CELL)}`;
    let bucket = treeGrid.get(key);
    if (!bucket) { bucket = []; treeGrid.set(key, bucket); }
    bucket.push(i);
  }

  function queryNearbyTrees(x, z, radius = 4.5) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const hits = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = treeGrid.get(`${cx + dx},${cz + dz}`);
        if (!bucket) continue;
        for (const idx of bucket) {
          const ti = idx * 5;
          const d = Math.hypot(x - trees[ti], z - trees[ti + 2]);
          if (d < radius) {
            hits.push({ x: trees[ti], y: trees[ti + 1], z: trees[ti + 2], scale: trees[ti + 3], dist: d });
          }
        }
      }
    }
    return hits;
  }

  const featuredTrails = trailsData.trails.filter((t) => t.isFeatured);
  return {
    manifest,
    trails: trailsData.trails,
    featuredTrails,
    heroTrail: trailsData.trails.find((t) => t.id === trailsData.heroTrailId) || trailsData.trails[0],
    junctions: trailsData.d14Junctions,
    lifts: liftsData.lifts,
    trees,
    treeCount,
    normImg,
    splatImg,
    getHeight,
    getNormal,
    getBakedAO,
    getSurfaceInfo,
    queryNearbyTrees,
    queryNearbyNets: () => [],
    netSegmentCount: 0,
  };
}

export function buildBeidahuSceneObjects(scene, world, onProgress = () => {}, modelSlots = null) {
  const { manifest, normImg, getHeight, getNormal, getBakedAO, getSurfaceInfo } = world;
  const worldSize = manifest.worldSizeM;
  const halfWorld = worldSize * 0.5;

  onProgress(56, '构建 16×16 全三区高精雪山（南楼山 + 中区 + 大顶子山）...');
  const terrainGroup = new THREE.Group();

  const mountainNormTex = new THREE.Texture(normImg);
  mountainNormTex.needsUpdate = true;
  mountainNormTex.flipY = false;
  mountainNormTex.anisotropy = 4;

  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 128; snowCanvas.height = 128;
  const sctx = snowCanvas.getContext('2d');
  sctx.fillStyle = '#f1f7fd';
  sctx.fillRect(0, 0, 128, 128);
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 1600; i++) {
    sctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.38)' : 'rgba(148,184,218,0.24)';
    sctx.fillRect(rnd() * 128, rnd() * 128, 2, 2);
  }
  const offPisteTex = new THREE.CanvasTexture(snowCanvas);
  offPisteTex.wrapS = offPisteTex.wrapT = THREE.RepeatWrapping;

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.02,
    normalMap: mountainNormTex,
    normalScale: new THREE.Vector2(1.7, 1.7),
    map: offPisteTex,
    flatShading: false,
  });

  // 8×8 分块（每块 1024m）：三大雪道区 96×96 高密加密（10.6m/格），外围远山 32×32，严控 Draw Calls < 95
  const CHUNKS = 8;
  const chunkSpan = worldSize / CHUNKS;
  const tmpN = new THREE.Vector3();

  for (let cz = 0; cz < CHUNKS; cz++) {
    for (let cx = 0; cx < CHUNKS; cx++) {
      const x0 = -halfWorld + cx * chunkSpan;
      const z0 = -halfWorld + cz * chunkSpan;
      const centerX = x0 + chunkSpan * 0.5;
      const centerZ = z0 + chunkSpan * 0.5;

      const inSkiZone = centerX > -2600 && centerX < 3400 && centerZ > -1600 && centerZ < 2200;
      const segs = inSkiZone ? 96 : 32;
      const vertsPerRow = segs + 1;
      const positions = new Float32Array(vertsPerRow * vertsPerRow * 3);
      const normals = new Float32Array(vertsPerRow * vertsPerRow * 3);
      const colors = new Float32Array(vertsPerRow * vertsPerRow * 3);
      const uvs = new Float32Array(vertsPerRow * vertsPerRow * 2);

      let vi = 0;
      for (let iz = 0; iz <= segs; iz++) {
        const wz = z0 + (iz / segs) * chunkSpan;
        for (let ix = 0; ix <= segs; ix++) {
          const wx = x0 + (ix / segs) * chunkSpan;
          const wy = getHeight(wx, wz);
          getNormal(wx, wz, tmpN);
          const surf = getSurfaceInfo(wx, wz);
          const ao = getBakedAO(wx, wz);

          const p3 = vi * 3;
          positions[p3] = wx; positions[p3 + 1] = wy; positions[p3 + 2] = wz;
          normals[p3] = tmpN.x; normals[p3 + 1] = tmpN.y; normals[p3 + 2] = tmpN.z;
          uvs[vi * 2] = (wx + halfWorld) / worldSize;
          uvs[vi * 2 + 1] = (wz + halfWorld) / worldSize;

          const slope = 1 - tmpN.y;
          let r = 0.88, g = 0.94, b = 1.0; // 通透明亮雪山基底

          if (surf.piste > 0.08) {
            const pm = Math.min(1, surf.piste * 1.45);
            r = r * (1 - pm) + 1.0 * pm;
            g = g * (1 - pm) + 0.995 * pm;
            b = b * (1 - pm) + 0.99 * pm;
          } else if (surf.forest > 0.2) {
            const fm = surf.forest * 0.72;
            r = r * (1 - fm) + 0.68 * fm;
            g = g * (1 - fm) + 0.81 * fm;
            b = b * (1 - fm) + 0.92 * fm;
          }

          // 陡崖与山脊裸露花岗岩深灰青色
          const rockFactor = Math.max(surf.rock, slope > 0.14 && surf.piste < 0.12 ? (slope - 0.14) * 3.8 : 0);
          if (rockFactor > 0.02 && surf.piste < 0.14) {
            const rk = Math.min(0.92, rockFactor);
            r = r * (1 - rk) + 0.34 * rk;
            g = g * (1 - rk) + 0.42 * rk;
            b = b * (1 - rk) + 0.53 * rk;
          }

          const shade = 0.72 + ao * 0.34;
          colors[p3] = Math.min(1, Math.max(0, r * shade));
          colors[p3 + 1] = Math.min(1, Math.max(0, g * shade));
          colors[p3 + 2] = Math.min(1, Math.max(0, b * (0.76 + ao * 0.28)));
          vi++;
        }
      }

      const indices = [];
      for (let iz = 0; iz < segs; iz++) {
        for (let ix = 0; ix < segs; ix++) {
          const a = iz * vertsPerRow + ix;
          const b = a + 1;
          const c = (iz + 1) * vertsPerRow + ix;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeBoundingSphere();

      const mesh = new THREE.Mesh(geo, terrainMat);
      mesh.receiveShadow = true;
      terrainGroup.add(mesh);
    }
  }
  scene.add(terrainGroup);

  // 2. 全部 6 条核心招牌道高精度压雪道面
  onProgress(68, '铺设 6 条招牌道 2.5m 高精度压雪道面...');
  buildHighResTrailMeshes(scene, world);

  // 3. 全线橙红防护拦网 B-Net + 岔口开口 + V 型分流网 + D9 黑道警示门
  onProgress(76, '架设全 6 条招牌道防护拦网与岔口分流网...');
  const netSystem = buildSafetyNetting(scene, world);
  world.queryNearbyNets = netSystem.queryNearbyNets;
  world.netSegmentCount = netSystem.netSegmentCount;

  // 4. 全山吉林雾凇松林 + 核心雪道拦网外侧（8m–35m）近景加密林带（完全复用 sim/models/ GLB 槽位，0 额外 Draw Call）
  onProgress(82, '布置全山与核心道两侧近景雾凇松林...');
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // 沿 D14 与核心精修道两侧拦网外 8m–35m 补充确定性近景林带（严格避开所有雪道面与岔口开口）
  const extraTrees = [];
  let tSeed = 20261221;
  const tRnd = () => ((tSeed = (tSeed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const junctions = world.junctions || [];

  for (const tr of world.featuredTrails) {
    if (tr.isPark || !tr.points || tr.points.length < 2) continue;
    const isHero = tr.id === 'd14-qingyun';
    const spacing = isHero ? 11 : 17;
    const rowsPerSide = isHero ? 3 : 2;
    let carry = 0;

    for (let i = 1; i < tr.points.length; i++) {
      const a = tr.points[i - 1], b = tr.points[i];
      const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (seg < 0.5) continue;
      const dx = (b[0] - a[0]) / seg, dz = (b[2] - a[2]) / seg;
      const rx = -dz, rz = dx;

      let d = spacing - carry;
      while (d <= seg) {
        const t = d / seg;
        const cx = a[0] + (b[0] - a[0]) * t;
        const cz = a[2] + (b[2] - a[2]) * t;

        for (const side of [-1, 1]) {
          for (let r = 0; r < rowsPerSide; r++) {
            const lat = tr.halfWidth + 8.5 + r * 8.5 + tRnd() * 7.5; // 严格落在拦网外侧 8.5m–35m
            const along = (tRnd() - 0.5) * spacing * 0.75;
            const tx = cx + rx * side * lat + dx * along;
            const tz = cz + rz * side * lat + dz * along;

            // 严禁落入任何雪道面（含邻道/引线）或岔口开口区
            const surf = world.getSurfaceInfo(tx, tz);
            if (surf.piste > 0.05) continue;
            let nearJunc = false;
            for (const j of junctions) {
              const jx = tx - j.x, jz = tz - j.z;
              if (jx * jx + jz * jz < 30 * 30) { nearJunc = true; break; }
            }
            if (nearJunc) continue;

            const ty = getHeight(tx, tz);
            const sc = (r === 0 ? 0.92 : 1.05) + tRnd() * 0.45;
            const rot = tRnd() * Math.PI * 2;
            extraTrees.push(tx, ty, tz, sc, rot);
          }
        }
        d += spacing;
      }
      carry = seg - (d - spacing);
    }
  }

  const totalTreeCount = world.treeCount + extraTrees.length / 5;
  const allTrees = new Float32Array(totalTreeCount * 5);
  allTrees.set(world.trees, 0);
  if (extraTrees.length > 0) allTrees.set(extraTrees, world.trees.length);

  const glbPines = [modelSlots?.pine1Parts, modelSlots?.pine2Parts].filter(Boolean);
  if (glbPines.length > 0) {
    // 使用 Tripo/Blender GLB 精模实例化渲染全山 + 道边加密雾凇林
    const buckets = glbPines.map(() => []);
    for (let i = 0; i < totalTreeCount; i++) buckets[i % glbPines.length].push(i);
    glbPines.forEach((parts, bIdx) => {
      const indices = buckets[bIdx];
      for (const part of parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, indices.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        indices.forEach((treeIdx, k) => {
          const ti = treeIdx * 5;
          const sc = allTrees[ti + 3];
          dummy.position.set(allTrees[ti], allTrees[ti + 1] - 0.3, allTrees[ti + 2]);
          dummy.rotation.set(0, allTrees[ti + 4], 0);
          dummy.scale.set(sc, sc * (0.9 + (treeIdx % 5) * 0.05), sc);
          dummy.updateMatrix();
          inst.setMatrixAt(k, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        scene.add(inst);
      }
    });
  } else {
    // V0.4 升级版程序化 4 层层叠锯齿雪檐雾凇松树（相比 V0.3 简单双圆锥更具松枝轮廓与逼真树影！）
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 3.6, 5);
    trunkGeo.translate(0, 1.8, 0);

    // 合并 4 层错落旋转的深绿针叶下层 + 4 层覆厚雪雾凇上层（保持仅 3 个 Draw Call！）
    const mergeCones = (specs) => {
      const pos = [], norm = [], idx = [];
      let base = 0;
      for (const [r, h, y, rotY, radSeg] of specs) {
        const g = new THREE.ConeGeometry(r, h, radSeg);
        g.rotateY(rotY);
        g.translate(0, y, 0);
        const p = g.attributes.position.array;
        const n = g.attributes.normal.array;
        for (let k = 0; k < p.length; k++) { pos.push(p[k]); norm.push(n[k]); }
        if (g.index) {
          for (let k = 0; k < g.index.count; k++) idx.push(g.index.array[k] + base);
        }
        base += g.attributes.position.count;
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      out.setIndex(idx);
      return out;
    };

    const pineGeo = mergeCones([
      [3.1, 3.6, 4.0, 0.0, 7],
      [2.6, 3.3, 6.2, 0.45, 7],
      [2.05, 3.0, 8.2, 0.9, 7],
      [1.35, 2.6, 10.0, 0.2, 6],
    ]);
    const rimeGeo = mergeCones([
      [2.95, 2.3, 4.7, 0.0, 7],
      [2.48, 2.2, 6.85, 0.45, 7],
      [1.92, 2.0, 8.8, 0.9, 7],
      [1.22, 2.2, 10.45, 0.2, 6],
    ]);

    const trunkInst = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4e3929, roughness: 0.95 }), totalTreeCount);
    const pineInst = new THREE.InstancedMesh(pineGeo, new THREE.MeshStandardMaterial({ color: 0x264d4b, roughness: 0.88 }), totalTreeCount);
    const rimeInst = new THREE.InstancedMesh(rimeGeo, new THREE.MeshStandardMaterial({ color: 0xf4faff, roughness: 0.62 }), totalTreeCount);
    trunkInst.castShadow = true;
    pineInst.castShadow = true;
    rimeInst.castShadow = true;
    pineInst.receiveShadow = true;
    rimeInst.receiveShadow = true;

    for (let i = 0; i < totalTreeCount; i++) {
      const ti = i * 5;
      const tx = allTrees[ti], ty = allTrees[ti + 1], tz = allTrees[ti + 2];
      const sc = allTrees[ti + 3], rot = allTrees[ti + 4];
      dummy.position.set(tx, ty - 0.35, tz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(sc, sc * (0.9 + (i % 5) * 0.05), sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      pineInst.setMatrixAt(i, dummy.matrix);
      rimeInst.setMatrixAt(i, dummy.matrix);

      const altBoost = Math.max(0, Math.min(1, (ty - 650) / 550));
      colorTmp.setHSL(0.49 + (i % 7) * 0.007, 0.30 - altBoost * 0.14, 0.24 + altBoost * 0.20);
      pineInst.setColorAt(i, colorTmp);
      colorTmp.setHSL(0.57, 0.20, 0.92 + altBoost * 0.07);
      rimeInst.setColorAt(i, colorTmp);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    pineInst.instanceMatrix.needsUpdate = true;
    rimeInst.instanceMatrix.needsUpdate = true;
    pineInst.instanceColor.needsUpdate = true;
    rimeInst.instanceColor.needsUpdate = true;
    trunkInst.frustumCulled = false;
    pineInst.frustumCulled = false;
    rimeInst.frustumCulled = false;
    scene.add(trunkInst, pineInst, rimeInst);
  }

  // 5. 19 条真实索道缆车 + 动态吊箱（塔架与吊箱全部 InstancedMesh，极大压缩 Draw Calls）
  onProgress(88, '架设全山 19 条索道塔架与动态吊厢...');
  const liftGroup = new THREE.Group();
  const pylonGeo = new THREE.CylinderGeometry(0.45, 0.75, 16, 6);
  const crossGeo = new THREE.BoxGeometry(6.4, 0.65, 0.8);
  const pylonMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const cableMat = new THREE.LineBasicMaterial({ color: 0x1e293b });

  const animatedCabins = [];
  const majorLiftRegex = /^(G|大G|K|H|J|M|E|D|C|A索|B)$/;
  const pylonTransforms = [];

  for (const lift of world.lifts) {
    if (lift.points.length < 2) continue;
    const a = lift.points[0], b = lift.points[lift.points.length - 1];
    const totalLen = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (totalLen < 120) continue;

    const cablePts = [];
    const pylonCount = Math.max(3, Math.min(14, Math.floor(totalLen / 180)));
    const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
    for (let k = 0; k <= pylonCount; k++) {
      const t = k / pylonCount;
      const px = a[0] + (b[0] - a[0]) * t;
      const pz = a[2] + (b[2] - a[2]) * t;
      const py = getHeight(px, pz);
      cablePts.push(new THREE.Vector3(px, py + 15.5, pz));
      pylonTransforms.push({ x: px, y: py, z: pz, yaw });
    }
    liftGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cablePts), cableMat));

    if (majorLiftRegex.test(lift.name)) {
      const cabinCount = Math.min(8, Math.max(3, Math.floor(totalLen / 280)));
      const isRed = lift.name.includes('G') || lift.name === 'M' || lift.name === 'D';
      for (let c = 0; c < cabinCount; c++) {
        animatedCabins.push({
          pts: cablePts,
          t: c / cabinCount,
          speed: 0.009 + (c % 2) * 0.0005,
          isRed,
        });
      }
    }
  }

  if (pylonTransforms.length > 0) {
    if (modelSlots?.liftTowerParts) {
      for (const part of modelSlots.liftTowerParts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, pylonTransforms.length);
        inst.castShadow = true;
        pylonTransforms.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y, pt.z);
          dummy.rotation.set(0, pt.yaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        liftGroup.add(inst);
      }
    } else {
      const pylonInst = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonTransforms.length);
      const crossInst = new THREE.InstancedMesh(crossGeo, pylonMat, pylonTransforms.length);
      const basePadInst = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.95, 1.05, 2.2, 8),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65 }),
        pylonTransforms.length
      );
      pylonInst.castShadow = true;
      crossInst.castShadow = true;
      basePadInst.castShadow = true;
      pylonTransforms.forEach((pt, idx) => {
        dummy.position.set(pt.x, pt.y + 7.5, pt.z);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        pylonInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(pt.x, pt.y + 1.1, pt.z);
        dummy.updateMatrix();
        basePadInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(pt.x, pt.y + 15.3, pt.z);
        dummy.rotation.set(0, pt.yaw, 0); dummy.updateMatrix();
        crossInst.setMatrixAt(idx, dummy.matrix);
      });
      pylonInst.instanceMatrix.needsUpdate = true;
      crossInst.instanceMatrix.needsUpdate = true;
      basePadInst.instanceMatrix.needsUpdate = true;
      liftGroup.add(pylonInst, crossInst, basePadInst);
    }
  }

  // 所有动态吊厢合并为 InstancedMesh（支持 Tripo lift-cabin.glb 热替换）
  const cabinPart = modelSlots?.liftCabinParts?.[0] || null;
  const cabinGeo = cabinPart ? cabinPart.geometry : new THREE.BoxGeometry(2.5, 2.3, 3.0);
  const cabinMat = cabinPart ? cabinPart.material : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.2 });
  const cabinInst = new THREE.InstancedMesh(cabinGeo, cabinMat, Math.max(1, animatedCabins.length));
  cabinInst.castShadow = true;
  if (!cabinPart) {
    animatedCabins.forEach((cab, idx) => {
      colorTmp.setHex(cab.isRed ? 0xe11d48 : 0x0284c7);
      cabinInst.setColorAt(idx, colorTmp);
    });
    if (cabinInst.instanceColor) cabinInst.instanceColor.needsUpdate = true;
  }
  cabinInst.frustumCulled = false;
  liftGroup.add(cabinInst);
  scene.add(liftGroup);

  // 6. 四大北大湖标志性地标（1:1 真实经纬度坐标）+ 终点拱门
  onProgress(93, '搭建北大湖四大标志性地标与 10 处 3D 方向路牌...');
  const landmarkGroup = new THREE.Group();
  const lmMap = Object.fromEntries((manifest.landmarks || []).map((l) => [l.id, l]));

  // (1) 大顶子山顶门小木屋
  const chaletPos = lmMap['summit-chalet'] || { x: world.heroTrail.points[0][0] + 30, z: world.heroTrail.points[0][2] + 8 };
  const chalet = createSummitChalet();
  chalet.position.set(chaletPos.x + 28, getHeight(chaletPos.x + 28, chaletPos.z + 6) - 0.4, chaletPos.z + 6);
  chalet.rotation.y = 0.42;
  landmarkGroup.add(chalet);

  // (2) 南楼山 1404.8m 顶峰观景台
  const nanlouPos = lmMap['nanlou-deck'];
  if (nanlouPos) {
    const deck = createNanlouViewingDeck();
    deck.position.set(nanlouPos.x, getHeight(nanlouPos.x, nanlouPos.z) - 0.3, nanlouPos.z);
    landmarkGroup.add(deck);
  }

  // (3) 奥体中心滑雪综合服务中心（现代大跨度雪具大厅）
  const olympicPos = lmMap['olympic-lodge'];
  if (olympicPos) {
    const lodge = createOlympicSkiLodge();
    lodge.position.set(olympicPos.x + 36, getHeight(olympicPos.x + 36, olympicPos.z - 28) - 0.4, olympicPos.z - 28);
    lodge.rotation.y = -0.35;
    landmarkGroup.add(lodge);
  }

  // (4) 北美时光度假小镇建筑群（Base-2 H/K索核心区）
  const beimeiPos = lmMap['beimei-village'];
  if (beimeiPos) {
    const village = createBeimeiVillage(getHeight, beimeiPos.x, beimeiPos.z);
    landmarkGroup.add(village);
  }

  // D14 & 星光共同汇入的奥体中心终点拱门
  const endPt = world.heroTrail.points[world.heroTrail.points.length - 1];
  const endPrev = world.heroTrail.points[world.heroTrail.points.length - 2];
  const finishArch = createFinishArch('奥体中心 · G索下站 终点');
  finishArch.position.set(endPt[0], getHeight(endPt[0], endPt[2]), endPt[2]);
  finishArch.rotation.y = Math.atan2(endPt[0] - endPrev[0], endPt[2] - endPrev[2]);
  landmarkGroup.add(finishArch);

  scene.add(landmarkGroup);

  // 7. 全部 3D 方向路牌（S-D9 已用黑黄高危警示门架替代普通路牌，避免重叠）
  const signpostGroup = new THREE.Group();
  const beacons = [];
  for (const junc of world.junctions) {
    if (junc.isWarningGate) continue;
    const signObj = create3DJunctionSignpost(junc, getHeight);
    signpostGroup.add(signObj.group);
    if (signObj.beacon) beacons.push(signObj.beacon);
  }
  scene.add(signpostGroup);

  return {
    updateAnimated(dt, timeSec, guideEnabled) {
      const safeDt = Math.max(0, dt);
      for (let idx = 0; idx < animatedCabins.length; idx++) {
        const item = animatedCabins[idx];
        item.t = ((item.t + item.speed * safeDt) % 1 + 1) % 1;
        const pts = item.pts;
        const scaled = item.t * (pts.length - 1);
        const i0 = Math.max(0, Math.min(pts.length - 1, Math.floor(scaled)));
        const i1 = Math.min(pts.length - 1, i0 + 1);
        const f = scaled - i0;
        const p0 = pts[i0], p1 = pts[i1];
        dummy.position.set(
          p0.x + (p1.x - p0.x) * f,
          p0.y + (p1.y - p0.y) * f - 2.3,
          p0.z + (p1.z - p0.z) * f
        );
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cabinInst.setMatrixAt(idx, dummy.matrix);
      }
      if (animatedCabins.length > 0) cabinInst.instanceMatrix.needsUpdate = true;

      for (const b of beacons) {
        b.visible = guideEnabled;
        if (guideEnabled) b.material.opacity = 0.14 + Math.sin(timeSec * 3.0) * 0.06;
      }
    },
  };
}

function createSummitChalet() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x8b5a34 });
  const snowRoofMat = new THREE.MeshLambertMaterial({ color: 0xf4f9ff });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

  const body = new THREE.Mesh(new THREE.BoxGeometry(18, 7.2, 12), woodMat);
  body.position.y = 3.6;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(13.8, 6.2, 4), snowRoofMat);
  roof.position.y = 10.1; roof.rotation.y = Math.PI / 4;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(22, 0.8, 16), new THREE.MeshLambertMaterial({ color: 0x6b4423 }));
  deck.position.y = 0.4;
  g.add(body, roof, deck);

  for (let i = -1; i <= 1; i++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.0, 0.3), winMat);
    w.position.set(i * 4.8, 4.0, -6.05);
    g.add(w);
  }
  return g;
}

function createNanlouViewingDeck() {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x7c5334 });
  const stone = new THREE.MeshLambertMaterial({ color: 0x64748b });
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(13, 14, 1.4, 8), wood);
  platform.position.y = 0.7;
  const monument = new THREE.Mesh(new THREE.BoxGeometry(4.5, 6.5, 1.2), stone);
  monument.position.set(0, 4.2, 0);

  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f294a'; ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 248, 120);
  ctx.fillStyle = '#fef08a'; ctx.font = 'bold 30px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.fillText('南楼山顶峰', 128, 52);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 28px sans-serif'; ctx.fillText('1404.8 M', 128, 96);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
  plaque.position.set(0, 4.8, -0.65); plaque.rotation.y = Math.PI;
  g.add(platform, monument, plaque);
  return g;
}

function createOlympicSkiLodge() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
  const glassMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x1e3a5f });
  const snowMat = new THREE.MeshLambertMaterial({ color: 0xf8fbff });

  const mainHall = new THREE.Mesh(new THREE.BoxGeometry(48, 11, 24), wallMat);
  mainHall.position.y = 5.5;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(52, 2.2, 27), roofMat);
  roof.position.y = 12.1;
  const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(51, 0.9, 26), snowMat);
  roofSnow.position.y = 13.6;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(40, 6.2, 0.5), glassMat);
  glass.position.set(0, 5.2, 12.1);

  const c = document.createElement('canvas');
  c.width = 512; c.height = 80;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c1f3a'; ctx.fillRect(0, 0, 512, 80);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 30px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('奥体中心 · 滑雪综合服务中心', 256, 40);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(28, 3.2, 0.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
  sign.position.set(0, 10.6, 12.4);

  g.add(mainHall, roof, roofSnow, glass, sign);
  return g;
}

function createBeimeiVillage(getHeight, bx, bz) {
  const g = new THREE.Group();
  const wallCols = [0xd6b89c, 0xcbd5e1, 0xe7d3ba];
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const offsets = [
    [-34, -22, 18, 10, 14, 0.2],
    [28, -28, 22, 11, 15, -0.15],
    [-22, 24, 16, 9, 13, 0.4],
    [34, 18, 20, 10, 14, -0.3],
  ];
  offsets.forEach(([ox, oz, w, h, d, rot], idx) => {
    const house = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: wallCols[idx % wallCols.length] }));
    body.position.y = h / 2;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 5.2, 4), roofMat);
    roof.position.y = h + 2.6; roof.rotation.y = Math.PI / 4;
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, h * 0.35, d + 0.3), winMat);
    win.position.y = h * 0.55;
    house.add(body, roof, win);
    const wx = bx + ox, wz = bz + oz;
    house.position.set(wx, getHeight(wx, wz) - 0.5, wz);
    house.rotation.y = rot;
    g.add(house);
  });
  return g;
}

function createFinishArch(label) {
  const g = new THREE.Group();
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
  const leftP = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.5, 1.4), pillarMat);
  leftP.position.set(-14, 4.75, 0);
  const rightP = leftP.clone(); rightP.position.x = 14;
  g.add(leftP, rightP);

  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f294a'; ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 34px "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 48);

  const banner = new THREE.Mesh(new THREE.BoxGeometry(29.4, 3.4, 0.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
  banner.position.set(0, 8.6, 0);
  g.add(banner);
  return g;
}

function create3DJunctionSignpost(junc, getHeight) {
  const group = new THREE.Group();
  const rx = -junc.dz, rz = junc.dx;
  const sideSign = junc.splitterSide === 'left' ? -1 : 1;
  const isSplitter = ['J1', 'J2', 'J3', 'J4', 'S-D16'].includes(junc.id);
  const sx = isSplitter ? junc.x + rx * sideSign * 22 + junc.dx * 24 : junc.x + rx * 17 - junc.dx * 12;
  const sz = isSplitter ? junc.z + rz * sideSign * 22 + junc.dz * 24 : junc.z + rz * 17 - junc.dz * 12;
  const sy = getHeight(sx, sz);

  const c = document.createElement('canvas');
  c.width = 640; c.height = 384;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c1f3a'; ctx.fillRect(0, 0, 640, 384);
  ctx.strokeStyle = junc.isWarningGate ? '#facc15' : '#38bdf8';
  ctx.lineWidth = 10; ctx.strokeRect(8, 8, 624, 368);

  ctx.fillStyle = '#1e3a5f'; ctx.fillRect(14, 14, 612, 68);
  ctx.fillStyle = '#fde047'; ctx.font = 'bold 30px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(`${junc.code} · ${junc.signHeader}`, 28, 58);

  const levelColor = { easy: '#22c55e', intermediate: '#38bdf8', advanced: '#f43f5e', lift: '#a78bfa' };
  const dirIcon = { straight: '⬇', right: '➡', left: '⬅' };

  junc.branches.forEach((br, idx) => {
    const y = 104 + idx * 88;
    ctx.fillStyle = br.recommended ? 'rgba(56, 189, 248, 0.24)' : 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(24, y, 592, 74);
    ctx.fillStyle = levelColor[br.level] || '#38bdf8';
    ctx.fillRect(24, y, 14, 74);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 31px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(`${dirIcon[br.dir] || '⬇'} ${br.label}`, 52, y + 34);
    ctx.fillStyle = '#cbd5e1'; ctx.font = '22px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(br.dest, 54, y + 63);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;

  const postMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 6.4, 6), postMat);
  pL.position.set(-4.0, 3.2, -0.32);
  const pR = pL.clone(); pR.position.x = 4.0;
  group.add(pL, pR);

  const board = new THREE.Mesh(new THREE.BoxGeometry(10.5, 6.2, 0.35), new THREE.MeshBasicMaterial({ map: tex }));
  board.position.set(0, 6.2, 0.08);
  board.castShadow = true;
  pL.castShadow = true;
  pR.castShadow = true;
  group.add(board);

  const beaconMat = new THREE.MeshBasicMaterial({
    color: junc.isWarningGate ? 0xfacc15 : 0x38bdf8,
    transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.3, 46, 8, 1, true), beaconMat);
  beacon.position.set(0, 23, -1.4);
  group.add(beacon);

  group.position.set(sx, sy - 0.4, sz);
  group.rotation.y = Math.atan2(-junc.dx, -junc.dz);
  return { group, beacon };
}
