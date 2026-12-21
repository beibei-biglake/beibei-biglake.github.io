import * as THREE from '../vendor/three.module.min.js';

/**
 * 加载北大湖离线烘焙静态数据包，提供：
 * - 精确 CPU 高度场 / 法线 / 雪质查询（物理与渲染 100% 同源）
 * - 8x8 分块风格化低多边形雪山网格（核心区加密、自带压雪条纹与雾凇色调）
 * - 11,000 棵吉林雾凇松树 InstancedMesh + 16m 空间碰撞网格
 * - 19 条真实索道缆车（含动态运行吊箱）
 * - 顶门小木屋、奥体终点拱门、雪道边桩与 J0-J5 高清 3D 方向路牌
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
  onProgress(10, '读取全山元数据与雪道拓扑...');
  const [manifest, trailsData, liftsData, treeBuf, hmImg, splatImg] = await Promise.all([
    fetch(`${baseUrl}/manifest.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trails.json`).then((r) => r.json()),
    fetch(`${baseUrl}/lifts.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trees.bin`).then((r) => r.arrayBuffer()),
    loadImage(`${baseUrl}/heightmap.png`),
    loadImage(`${baseUrl}/splatmap.png`),
  ]);

  onProgress(48, '解码 RG16 真实高程场与地表权重...');
  const hmPixels = getImagePixels(hmImg);
  const splatPixels = getImagePixels(splatImg);
  const hmSize = manifest.heightmapSize;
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
    const eps = 3.5;
    const hL = getHeight(x - eps, z);
    const hR = getHeight(x + eps, z);
    const hU = getHeight(x, z - eps);
    const hD = getHeight(x, z + eps);
    return out.set(hL - hR, 2 * eps, hU - hD).normalize();
  }

  function getSurfaceInfo(x, z) {
    const gx = Math.max(0, Math.min(splatSize - 1, Math.round(((x + halfWorld) / worldSize) * (splatSize - 1))));
    const gz = Math.max(0, Math.min(splatSize - 1, Math.round(((z + halfWorld) / worldSize) * (splatSize - 1))));
    const idx = (gz * splatSize + gx) * 4;
    return {
      piste: splatPixels.data[idx] / 255,
      forest: splatPixels.data[idx + 1] / 255,
      hero: splatPixels.data[idx + 2] / 255,
      corridor: splatPixels.data[idx + 3] / 255,
    };
  }

  // 解析 trees.bin 并构建 16m 空间哈希碰撞表
  const treeCount = treeBuf.byteLength / 8;
  const view = new DataView(treeBuf);
  const trees = new Float32Array(treeCount * 5); // x, y, z, scale, rot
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
    splatImg,
    getHeight,
    getNormal,
    getSurfaceInfo,
    queryNearbyTrees,
  };
}

/**
 * 构建整个北大湖 3D 场景视觉对象（地形分块、雾凇林、缆车、3D 路牌、地标与边桩）
 */
export function buildBeidahuSceneObjects(scene, world, onProgress = () => {}) {
  const { manifest, splatImg, getHeight, getNormal, getSurfaceInfo } = world;
  const worldSize = manifest.worldSizeM;
  const halfWorld = worldSize * 0.5;

  onProgress(65, '构建 8×8 分块风格化低多边形雪山...');
  const terrainGroup = new THREE.Group();

  // 生成轻柔压雪条纹程序纹理（重复平铺）
  const cordCanvas = document.createElement('canvas');
  cordCanvas.width = 128;
  cordCanvas.height = 128;
  const cctx = cordCanvas.getContext('2d');
  cctx.fillStyle = '#f8fbff';
  cctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 8) {
    cctx.fillStyle = 'rgba(186, 214, 240, 0.35)';
    cctx.fillRect(0, i, 128, 3);
  }
  const cordTex = new THREE.CanvasTexture(cordCanvas);
  cordTex.wrapS = cordTex.wrapT = THREE.RepeatWrapping;
  cordTex.repeat.set(360, 360);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.02,
    map: cordTex,
    flatShading: false,
  });

  // 8x8 分块：D14 核心片区给高密 48x48 网格，远景山脉给 20x20，严格共享边界零裂缝
  const CHUNKS = 8;
  const chunkSpan = worldSize / CHUNKS;
  const tmpN = new THREE.Vector3();

  for (let cz = 0; cz < CHUNKS; cz++) {
    for (let cx = 0; cx < CHUNKS; cx++) {
      const x0 = -halfWorld + cx * chunkSpan;
      const z0 = -halfWorld + cz * chunkSpan;
      const centerX = x0 + chunkSpan * 0.5;
      const centerZ = z0 + chunkSpan * 0.5;

      // 核心大顶子山/D14 区及相邻雪道区用高密度格网
      const nearHero = centerX > -2600 && centerX < 1200 && centerZ > -1800 && centerZ < 2400;
      const segs = nearHero ? 48 : 20;
      const vertsPerRow = segs + 1;
      const positions = new Float32Array(vertsPerRow * vertsPerRow * 3);
      const normals = new Float32Array(vertsPerRow * vertsPerRow * 3);
      const colors = new Float32Array(vertsPerRow * vertsPerRow * 3);
      const uvs = new Float32Array(vertsPerRow * vertsPerRow * 2);

      let vi = 0;
      for (let iz = 0; iz <= segs; iz++) {
        const tz = iz / segs;
        const wz = z0 + tz * chunkSpan;
        for (let ix = 0; ix <= segs; ix++) {
          const tx = ix / segs;
          const wx = x0 + tx * chunkSpan;
          const wy = getHeight(wx, wz);
          getNormal(wx, wz, tmpN);
          const surf = getSurfaceInfo(wx, wz);

          const p3 = vi * 3;
          positions[p3] = wx;
          positions[p3 + 1] = wy;
          positions[p3 + 2] = wz;

          normals[p3] = tmpN.x;
          normals[p3 + 1] = tmpN.y;
          normals[p3 + 2] = tmpN.z;

          uvs[vi * 2] = (wx + halfWorld) / worldSize;
          uvs[vi * 2 + 1] = (wz + halfWorld) / worldSize;

          // 风格化吉林冬日雪山配色：压雪主道暖白高对比、林间带冰青雪色、陡崖带岩灰
          const slope = 1 - tmpN.y;
          let r = 0.87, g = 0.93, b = 0.98; // 自然积雪底色（略带清透冰蓝）
          if (surf.piste > 0.08) {
            // 压雪雪道：明亮纯净暖白，让所有分支雪道轮廓一眼辨清
            const pm = Math.min(1, surf.piste * 1.35);
            const heroLift = surf.hero > 0.35 ? 0.03 : 0;
            r = r * (1 - pm) + (0.99 + heroLift) * pm;
            g = g * (1 - pm) + (0.995 + heroLift * 0.5) * pm;
            b = b * (1 - pm) + 1.0 * pm;
          } else if (surf.forest > 0.25) {
            // 森林地面积雪略带冷青阴影，与雪道形成清晰边界对比
            const fm = surf.forest * 0.65;
            r = r * (1 - fm) + 0.72 * fm;
            g = g * (1 - fm) + 0.84 * fm;
            b = b * (1 - fm) + 0.91 * fm;
          }
          // 陡坡岩石裸露
          if (slope > 0.22 && surf.piste < 0.15) {
            const rk = Math.min(1, (slope - 0.22) * 3.8);
            r = r * (1 - rk) + 0.42 * rk;
            g = g * (1 - rk) + 0.48 * rk;
            b = b * (1 - rk) + 0.56 * rk;
          }
          // 极轻微低多边形色阶颗粒感
          const grain = (((Math.sin(wx * 0.09 + wz * 0.07) * 43758.5453) % 1) - 0.5) * 0.025;
          colors[p3] = Math.min(1, Math.max(0, r + grain));
          colors[p3 + 1] = Math.min(1, Math.max(0, g + grain));
          colors[p3 + 2] = Math.min(1, Math.max(0, b + grain * 0.6));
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

  // 2. 11,000 棵吉林雾凇松树（仅 3 个 Draw Call：树干 + 针叶下层 + 雾凇霜顶）
  onProgress(78, '布置 11,000 棵吉林雾凇林...');
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.46, 3.2, 5);
  trunkGeo.translate(0, 1.6, 0);
  const pineGeo = new THREE.ConeGeometry(2.6, 7.2, 6);
  pineGeo.translate(0, 5.6, 0);
  const rimeGeo = new THREE.ConeGeometry(1.95, 5.4, 6);
  rimeGeo.translate(0, 8.2, 0);

  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c4636 });
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x3b6e68 }); // 寒地针叶冷松绿
  const rimeMat = new THREE.MeshLambertMaterial({ color: 0xeaf6ff }); // 吉林雾凇雪挂亮白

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

    // 树冠轻微冷暖色差，高海拔雾凇更偏亮白
    const altBoost = Math.max(0, Math.min(1, (ty - 650) / 550));
    colorTmp.setHSL(0.47 + (i % 7) * 0.008, 0.28 - altBoost * 0.14, 0.32 + altBoost * 0.26);
    pineInst.setColorAt(i, colorTmp);
    colorTmp.setHSL(0.56, 0.28, 0.90 + altBoost * 0.08);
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

  // 3. 19 条真实索道缆车 + 动态吊箱
  onProgress(86, '架设全山 19 条真实索道与动态缆车...');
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

    // 主干索道配运行吊箱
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
  // 全部索道塔架合并为 2 个 InstancedMesh，大幅降低 Draw Calls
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

  // 4. D14 青云大道沿线雪道边界标杆（提供强速度感与边缘视觉引导）
  const heroPts = world.heroTrail.points;
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.8, 5);
  poleGeo.translate(0, 1.4, 0);
  const poleMatL = new THREE.MeshLambertMaterial({ color: 0xf97316 }); // 橙色道标杆（左/西）
  const poleMatR = new THREE.MeshLambertMaterial({ color: 0x0284c7 }); // 蓝色中级道标杆（右/东）
  const polePositionsL = [];
  const polePositionsR = [];
  let accDist = 0;
  for (let i = 1; i < heroPts.length; i++) {
    const p0 = heroPts[i - 1], p1 = heroPts[i];
    const seg = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
    accDist += seg;
    if (accDist >= 62) {
      accDist = 0;
      const dx = (p1[0] - p0[0]) / (seg || 1);
      const dz = (p1[2] - p0[2]) / (seg || 1);
      // 滑行右侧向量 (-dz, dx)
      const rx = -dz, rz = dx;
      const hw = world.heroTrail.halfWidth - 2.5;
      const lx = p1[0] - rx * hw, lz = p1[2] - rz * hw;
      const rxp = p1[0] + rx * hw, rzp = p1[2] + rz * hw;
      polePositionsL.push([lx, getHeight(lx, lz), lz]);
      polePositionsR.push([rxp, getHeight(rxp, rzp), rzp]);
    }
  }
  const poleInstL = new THREE.InstancedMesh(poleGeo, poleMatL, polePositionsL.length);
  const poleInstR = new THREE.InstancedMesh(poleGeo, poleMatR, polePositionsR.length);
  polePositionsL.forEach((p, idx) => {
    dummy.position.set(p[0], p[1] - 0.1, p[2]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInstL.setMatrixAt(idx, dummy.matrix);
  });
  polePositionsR.forEach((p, idx) => {
    dummy.position.set(p[0], p[1] - 0.1, p[2]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInstR.setMatrixAt(idx, dummy.matrix);
  });
  poleInstL.instanceMatrix.needsUpdate = true;
  poleInstR.instanceMatrix.needsUpdate = true;
  scene.add(poleInstL, poleInstR);

  // 5. 顶门小木屋（起点地标）与奥体中心终点拱门
  const landmarkGroup = new THREE.Group();
  const startPt = heroPts[0];
  const chalet = createSummitChalet();
  chalet.position.set(startPt[0] + 28, getHeight(startPt[0] + 28, startPt[2] + 10) - 0.5, startPt[2] + 10);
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

  // 6. J0–J5 实景 3D 雪道指示路牌（带导览模式光柱）
  onProgress(93, '竖立 D14 沿线 6 处实景 3D 岔口路牌...');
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
      // 更新缆车吊箱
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
      // 导览模式脉冲光柱
      for (const b of beacons) {
        b.visible = guideEnabled;
        if (guideEnabled) {
          b.material.opacity = 0.16 + Math.sin(timeSec * 3.0) * 0.08;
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

  // 暖色木屋窗灯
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
  // 立于岔口前右侧雪道边（醒目不挡滑行主线）
  const rx = -junc.dz;
  const rz = junc.dx;
  const sideOffset = junc.id === 'J0' ? 14 : 18;
  const sx = junc.x + rx * sideOffset - junc.dx * 14;
  const sz = junc.z + rz * sideOffset - junc.dz * 14;
  const sy = getHeight(sx, sz);

  // 高清 Canvas 路牌贴图
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 384;
  const ctx = c.getContext('2d');

  // 牌面深蓝雪场金属底板
  ctx.fillStyle = '#0c1f3a';
  ctx.fillRect(0, 0, 640, 384);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 624, 368);

  // 顶部标题栏
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(14, 14, 612, 68);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 30px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(`${junc.code} · ${junc.signHeader}`, 28, 58);

  // 分支箭头条目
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

    // 左侧色块标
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

  // 双支柱置于牌面后侧，不遮挡任何路牌文字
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

  // 导览模式柔和光柱置于牌面后方，百米外定位岔口且不遮挡文字
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.3, 46, 8, 1, true), beaconMat);
  beacon.position.set(0, 23, -1.4);
  group.add(beacon);

  // 朝向迎面滑来的滑手
  const facingYaw = Math.atan2(-junc.dx, -junc.dz);
  group.position.set(sx, sy - 0.4, sz);
  group.rotation.y = facingYaw;

  return { group, beacon };
}
