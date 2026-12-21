import * as THREE from '../vendor/three.module.min.js';
import { buildHighResTrailMeshes, buildSafetyNetting } from './trail-assets.js';

/**
 * V0.1.5 加载北大湖 2049x2049 高精地形与法线阴影包：
 * - 精确 CPU 高度场 / 法线 / 雪质查询（4.0m 级精度，物理与渲染 100% 同源）
 * - 16×16 分块高精雪山网格（核心区 8m/格 + 全山 1024×1024 烘焙法线与山脊 AO 贴图）
 * - 独立 2.5m 细分压雪雪道网格（压雪机面条雪法线 + 道边雪埂）
 * - 高辨识度橙红防护拦网 B-Net（含 J0–J5 精准开口、V 型分流网与弹性碰撞）
 * - 12,000 棵吉林雾凇松树 InstancedMesh + 19 条真实索道 + 6 处高清 3D 方向路牌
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
  onProgress(10, '读取全山 2049 高精地形、法线阴影与 70 条雪道拓扑...');
  const [manifest, trailsData, liftsData, treeBuf, hmImg, normImg, splatImg] = await Promise.all([
    fetch(`${baseUrl}/manifest.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trails.json`).then((r) => r.json()),
    fetch(`${baseUrl}/lifts.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trees.bin`).then((r) => r.arrayBuffer()),
    loadImage(`${baseUrl}/heightmap.png`),
    loadImage(`${baseUrl}/normalmap.png`),
    loadImage(`${baseUrl}/splatmap.png`),
  ]);

  onProgress(45, '解码 2049×2049 RG16 真实高程场与烘焙山脊 AO...');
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
    const h00 = heights[i00];
    const h10 = heights[i00 + 1];
    const h01 = heights[i00 + hmSize];
    const h11 = heights[i00 + hmSize + 1];
    return (h00 + (h10 - h00) * fx) * (1 - fz) + (h01 + (h11 - h01) * fx) * fz;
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

  // 解析 trees.bin 并构建 16m 空间哈希碰撞表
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
    trees[ti] = tx;
    trees[ti + 1] = ty;
    trees[ti + 2] = tz;
    trees[ti + 3] = sc;
    trees[ti + 4] = rot;

    const key = `${Math.floor(tx / CELL)},${Math.floor(tz / CELL)}`;
    let bucket = treeGrid.get(key);
    if (!bucket) {
      bucket = [];
      treeGrid.set(key, bucket);
    }
    bucket.push(i);
  }

  function queryNearbyTrees(x, z, radius = 4.5) {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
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

  return {
    manifest,
    trails: trailsData.trails,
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

/**
 * 构建整个北大湖 V0.1.5 高精 3D 场景对象
 */
export function buildBeidahuSceneObjects(scene, world, onProgress = () => {}) {
  const { manifest, normImg, getHeight, getNormal, getBakedAO, getSurfaceInfo } = world;
  const worldSize = manifest.worldSizeM;
  const halfWorld = worldSize * 0.5;

  onProgress(60, '构建 16×16 高精雪山分块与烘焙全山法线阴影...');
  const terrainGroup = new THREE.Group();

  // 全山烘焙法线贴图（让远山脊与陡崖呈现锐利立体光影，告别塑料白块感）
  const mountainNormTex = new THREE.Texture(normImg);
  mountainNormTex.needsUpdate = true;
  mountainNormTex.flipY = false; // UV v = (wz + halfWorld) / worldSize 对应图像顶部 row 0
  mountainNormTex.anisotropy = 4;

  // 道外野雪细腻雪粒漫反射纹理
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 128;
  snowCanvas.height = 128;
  const sctx = snowCanvas.getContext('2d');
  sctx.fillStyle = '#f1f7fd';
  sctx.fillRect(0, 0, 128, 128);
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 1600; i++) {
    sctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.38)' : 'rgba(148,184,218,0.22)';
    sctx.fillRect(rnd() * 128, rnd() * 128, 2, 2);
  }
  const offPisteTex = new THREE.CanvasTexture(snowCanvas);
  offPisteTex.wrapS = offPisteTex.wrapT = THREE.RepeatWrapping;
  offPisteTex.repeat.set(1, 1);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.02,
    normalMap: mountainNormTex,
    normalScale: new THREE.Vector2(1.55, 1.55),
    map: offPisteTex,
    flatShading: false,
  });

  // 16×16 分块（每块 512m）：核心 D14 及大顶子山片区 64×64 (8m/格)，远山 28×28 (18m/格)
  const CHUNKS = 16;
  const chunkSpan = worldSize / CHUNKS;
  const tmpN = new THREE.Vector3();

  for (let cz = 0; cz < CHUNKS; cz++) {
    for (let cx = 0; cx < CHUNKS; cx++) {
      const x0 = -halfWorld + cx * chunkSpan;
      const z0 = -halfWorld + cz * chunkSpan;
      const centerX = x0 + chunkSpan * 0.5;
      const centerZ = z0 + chunkSpan * 0.5;

      const nearHero = centerX > -2400 && centerX < 600 && centerZ > -1400 && centerZ < 2000;
      const segs = nearHero ? 64 : 24;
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
          positions[p3] = wx;
          positions[p3 + 1] = wy;
          positions[p3 + 2] = wz;

          normals[p3] = tmpN.x;
          normals[p3 + 1] = tmpN.y;
          normals[p3 + 2] = tmpN.z;

          uvs[vi * 2] = (wx + halfWorld) / worldSize;
          uvs[vi * 2 + 1] = (wz + halfWorld) / worldSize;

          // 拉开「机压雪道暖白」与「道外冰蓝林雪 + 深灰岩脊」的高对比度层次
          const slope = 1 - tmpN.y;
          let r = 0.80, g = 0.88, b = 0.96; // 道外自然积雪偏冷冰蓝

          if (surf.piste > 0.08) {
            const pm = Math.min(1, surf.piste * 1.45);
            r = r * (1 - pm) + 0.995 * pm;
            g = g * (1 - pm) + 0.992 * pm;
            b = b * (1 - pm) + 0.985 * pm;
          } else if (surf.forest > 0.2) {
            const fm = surf.forest * 0.72;
            r = r * (1 - fm) + 0.62 * fm;
            g = g * (1 - fm) + 0.76 * fm;
            b = b * (1 - fm) + 0.87 * fm;
          }

          // 陡崖与高海拔山脊裸露深岩纹理（明显提升远山轮廓锐度）
          const rockFactor = Math.max(surf.rock, slope > 0.16 && surf.piste < 0.12 ? (slope - 0.16) * 3.4 : 0);
          if (rockFactor > 0.02 && surf.piste < 0.15) {
            const rk = Math.min(0.88, rockFactor);
            r = r * (1 - rk) + 0.34 * rk;
            g = g * (1 - rk) + 0.41 * rk;
            b = b * (1 - rk) + 0.51 * rk;
          }

          // 乘以离线烘焙的山脊曲率 AO 阴影（山谷更深邃、山脊更亮雪）
          const shade = 0.68 + ao * 0.36;
          colors[p3] = Math.min(1, Math.max(0, r * shade));
          colors[p3 + 1] = Math.min(1, Math.max(0, g * shade));
          colors[p3 + 2] = Math.min(1, Math.max(0, b * (0.72 + ao * 0.30)));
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

  // 2. 叠加 2.5m 细分高精度压雪雪道网格（带压雪机面条雪法线）
  onProgress(72, '铺设 2.5m 高精度压雪雪道与面条雪纹理...');
  buildHighResTrailMeshes(scene, world);

  // 3. 沿 D14 与交汇支道铺设高辨识度橙红防护拦网（B-Net）+ 岔口开口 + V 型分流网
  onProgress(78, '架设雪道双侧防护拦网与 J0–J5 岔口 V 型分流网...');
  const netSystem = buildSafetyNetting(scene, world);
  world.queryNearbyNets = netSystem.queryNearbyNets;
  world.netSegmentCount = netSystem.netSegmentCount;

  // 4. 12,000 棵吉林雾凇松树（3 个 Draw Call）
  onProgress(84, '布置 12,000 棵吉林雾凇松林...');
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.46, 3.2, 5);
  trunkGeo.translate(0, 1.6, 0);
  const pineGeo = new THREE.ConeGeometry(2.6, 7.2, 6);
  pineGeo.translate(0, 5.6, 0);
  const rimeGeo = new THREE.ConeGeometry(1.95, 5.4, 6);
  rimeGeo.translate(0, 8.2, 0);

  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c4636 });
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x2f5f5a });
  const rimeMat = new THREE.MeshLambertMaterial({ color: 0xedf7ff });

  const nTrees = world.treeCount;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, nTrees);
  const pineInst = new THREE.InstancedMesh(pineGeo, pineMat, nTrees);
  const rimeInst = new THREE.InstancedMesh(rimeGeo, rimeMat, nTrees);

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  for (let i = 0; i < nTrees; i++) {
    const ti = i * 5;
    const tx = world.trees[ti];
    const ty = world.trees[ti + 1];
    const tz = world.trees[ti + 2];
    const sc = world.trees[ti + 3];
    const rot = world.trees[ti + 4];

    dummy.position.set(tx, ty - 0.3, tz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(sc, sc * (0.9 + (i % 5) * 0.05), sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);
    pineInst.setMatrixAt(i, dummy.matrix);
    rimeInst.setMatrixAt(i, dummy.matrix);

    const altBoost = Math.max(0, Math.min(1, (ty - 650) / 550));
    colorTmp.setHSL(0.47 + (i % 7) * 0.008, 0.30 - altBoost * 0.14, 0.28 + altBoost * 0.24);
    pineInst.setColorAt(i, colorTmp);
    colorTmp.setHSL(0.56, 0.24, 0.90 + altBoost * 0.08);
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

  // 5. 19 条真实索道缆车 + 动态吊箱（塔架全部 InstancedMesh 合并）
  onProgress(90, '架设全山 19 条真实索道与动态缆车...');
  const liftGroup = new THREE.Group();
  const pylonGeo = new THREE.CylinderGeometry(0.45, 0.75, 16, 6);
  const crossGeo = new THREE.BoxGeometry(6.4, 0.65, 0.8);
  const pylonMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
  const cableMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
  const cabinGeo = new THREE.BoxGeometry(2.4, 2.2, 2.8);
  const cabinMatRed = new THREE.MeshLambertMaterial({ color: 0xe11d48 });
  const cabinMatBlue = new THREE.MeshLambertMaterial({ color: 0x0284c7 });

  const animatedCabins = [];
  const majorLiftRegex = /^(G|大G|K|H|J|M|E|D|C|A索|B)$/;
  const pylonTransforms = [];

  for (const lift of world.lifts) {
    if (lift.points.length < 2) continue;
    const a = lift.points[0];
    const b = lift.points[lift.points.length - 1];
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

    const lineGeo = new THREE.BufferGeometry().setFromPoints(cablePts);
    liftGroup.add(new THREE.Line(lineGeo, cableMat));

    if (majorLiftRegex.test(lift.name)) {
      const cabinCount = Math.min(8, Math.max(3, Math.floor(totalLen / 280)));
      const mat = lift.name.includes('G') || lift.name === 'M' ? cabinMatRed : cabinMatBlue;
      for (let c = 0; c < cabinCount; c++) {
        const cab = new THREE.Mesh(cabinGeo, mat);
        liftGroup.add(cab);
        animatedCabins.push({
          mesh: cab,
          pts: cablePts,
          t: c / cabinCount,
          speed: 0.009 + (c % 2) * 0.0005,
        });
      }
    }
  }

  if (pylonTransforms.length > 0) {
    const pylonInst = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonTransforms.length);
    const crossInst = new THREE.InstancedMesh(crossGeo, pylonMat, pylonTransforms.length);
    pylonTransforms.forEach((pt, idx) => {
      dummy.position.set(pt.x, pt.y + 7.5, pt.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pylonInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(pt.x, pt.y + 15.3, pt.z);
      dummy.rotation.set(0, pt.yaw, 0);
      dummy.updateMatrix();
      crossInst.setMatrixAt(idx, dummy.matrix);
    });
    pylonInst.instanceMatrix.needsUpdate = true;
    crossInst.instanceMatrix.needsUpdate = true;
    liftGroup.add(pylonInst, crossInst);
  }
  scene.add(liftGroup);

  // 6. 顶门小木屋与奥体中心终点拱门
  const heroPts = world.heroTrail.points;
  const landmarkGroup = new THREE.Group();
  const startPt = heroPts[0];
  const chalet = createSummitChalet();
  chalet.position.set(startPt[0] + 30, getHeight(startPt[0] + 30, startPt[2] + 8) - 0.5, startPt[2] + 8);
  chalet.rotation.y = 0.4;
  landmarkGroup.add(chalet);

  const endPt = heroPts[heroPts.length - 1];
  const endPrev = heroPts[heroPts.length - 2];
  const endYaw = Math.atan2(endPt[0] - endPrev[0], endPt[2] - endPrev[2]);
  const finishArch = createFinishArch('奥体中心 · G索下站 终点');
  finishArch.position.set(endPt[0], getHeight(endPt[0], endPt[2]), endPt[2]);
  finishArch.rotation.y = endYaw;
  landmarkGroup.add(finishArch);
  scene.add(landmarkGroup);

  // 7. J0–J5 高清 3D 方向路牌（与 V 型分流网协同摆放）
  onProgress(95, '竖立 D14 沿线 6 处实景 3D 岔口路牌...');
  const signpostGroup = new THREE.Group();
  const beacons = [];
  for (const junc of world.junctions) {
    const signObj = create3DJunctionSignpost(junc, getHeight);
    signpostGroup.add(signObj.group);
    if (signObj.beacon) beacons.push(signObj.beacon);
  }
  scene.add(signpostGroup);

  return {
    updateAnimated(dt, timeSec, guideEnabled) {
      const safeDt = Math.max(0, dt);
      for (const item of animatedCabins) {
        item.t = ((item.t + item.speed * safeDt) % 1 + 1) % 1;
        const pts = item.pts;
        const scaled = item.t * (pts.length - 1);
        const i0 = Math.max(0, Math.min(pts.length - 1, Math.floor(scaled)));
        const i1 = Math.min(pts.length - 1, i0 + 1);
        const f = scaled - i0;
        const p0 = pts[i0], p1 = pts[i1];
        item.mesh.position.set(
          p0.x + (p1.x - p0.x) * f,
          p0.y + (p1.y - p0.y) * f - 2.3,
          p0.z + (p1.z - p0.z) * f
        );
      }
      for (const b of beacons) {
        b.visible = guideEnabled;
        if (guideEnabled) {
          b.material.opacity = 0.14 + Math.sin(timeSec * 3.0) * 0.06;
        }
      }
    },
  };
}

function createSummitChalet() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(16, 6.5, 11),
    new THREE.MeshLambertMaterial({ color: 0x9a643d })
  );
  body.position.y = 3.25;
  g.add(body);

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(12.2, 5.5, 4),
    new THREE.MeshLambertMaterial({ color: 0xf1f8ff })
  );
  roof.position.y = 9.0;
  roof.rotation.y = Math.PI / 4;
  g.add(roof);

  const winMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  for (let i = -1; i <= 1; i++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 0.3), winMat);
    w.position.set(i * 4.5, 3.6, -5.55);
    g.add(w);
  }
  return g;
}

function createFinishArch(label) {
  const g = new THREE.Group();
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
  const leftP = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.5, 1.4), pillarMat);
  leftP.position.set(-14, 4.75, 0);
  const rightP = leftP.clone();
  rightP.position.x = 14;
  g.add(leftP, rightP);

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f294a';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 48);

  const tex = new THREE.CanvasTexture(c);
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(29.4, 3.4, 0.8),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  banner.position.set(0, 8.6, 0);
  g.add(banner);
  return g;
}

function create3DJunctionSignpost(junc, getHeight) {
  const group = new THREE.Group();
  const rx = -junc.dz;
  const rz = junc.dx;
  const sideSign = junc.splitterSide === 'left' ? -1 : 1;
  // J1–J4 紧贴 V 型分流岛后方中央，J0/J5 位于道边显眼位置
  const isSplitter = junc.id !== 'J0' && junc.id !== 'J5';
  const sx = isSplitter
    ? junc.x + rx * sideSign * 22 + junc.dx * 24
    : junc.x + rx * 17 - junc.dx * 12;
  const sz = isSplitter
    ? junc.z + rz * sideSign * 22 + junc.dz * 24
    : junc.z + rz * 17 - junc.dz * 12;
  const sy = getHeight(sx, sz);

  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 384;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0c1f3a';
  ctx.fillRect(0, 0, 640, 384);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 624, 368);

  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(14, 14, 612, 68);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 30px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(`${junc.code} · ${junc.signHeader}`, 28, 58);

  const levelColor = {
    easy: '#22c55e',
    intermediate: '#38bdf8',
    advanced: '#f43f5e',
    lift: '#a78bfa',
  };
  const dirIcon = { straight: '⬇', right: '➡', left: '⬅' };

  junc.branches.forEach((br, idx) => {
    const y = 104 + idx * 88;
    ctx.fillStyle = br.recommended ? 'rgba(56, 189, 248, 0.24)' : 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(24, y, 592, 74);

    ctx.fillStyle = levelColor[br.level] || '#38bdf8';
    ctx.fillRect(24, y, 14, 74);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 31px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(`${dirIcon[br.dir] || '⬇'} ${br.label}`, 52, y + 34);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '22px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(br.dest, 54, y + 63);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;

  const postMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 6.4, 6), postMat);
  pL.position.set(-4.0, 3.2, -0.32);
  const pR = pL.clone();
  pR.position.x = 4.0;
  group.add(pL, pR);

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 6.2, 0.35),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  board.position.set(0, 6.2, 0.08);
  group.add(board);

  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.3, 46, 8, 1, true), beaconMat);
  beacon.position.set(0, 23, -1.4);
  group.add(beacon);

  const facingYaw = Math.atan2(-junc.dx, -junc.dz);
  group.position.set(sx, sy - 0.4, sz);
  group.rotation.y = facingYaw;

  return { group, beacon };
}
