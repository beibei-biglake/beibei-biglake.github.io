import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.1.5 高精度压雪道面（2.5m 细分 + 压雪机面条雪法线）与高辨识度雪道防护拦网（B-Net + 岔口开口 + V 型分流网）
 */

function resampleDense(points, stepM = 2.5) {
  if (!points || points.length < 2) return [];
  const out = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (seg < 0.05) continue;
    let d = stepM - carry;
    while (d <= seg) {
      const t = d / seg;
      out.push([
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ]);
      d += stepM;
    }
    carry = seg - (d - stepM);
  }
  const last = points[points.length - 1];
  const prev = out[out.length - 1];
  if (Math.hypot(last[0] - prev[0], last[2] - prev[2]) > 0.5) out.push(last);
  return out;
}

/**
 * 生成沿雪道方向对齐的高清压雪机「面条雪 (Corduroy)」漫反射与法线贴图
 */
function createCorduroyTextures() {
  const size = 512;

  // 1. 漫反射贴图：温暖纯净压雪中心 + 细密面条雪条纹 + 两侧略冷压实边界带
  const dCanvas = document.createElement('canvas');
  dCanvas.width = size;
  dCanvas.height = size;
  const dctx = dCanvas.getContext('2d');
  dctx.fillStyle = '#fbfdff';
  dctx.fillRect(0, 0, size, size);

  // 纵向压雪机条纹（沿 V 轴，即顺雪道滑行方向，清晰呈现压雪车面条雪纹理与车道接缝）
  for (let x = 0; x < size; x += 6) {
    const isLaneSeam = (x % 64) === 0;
    const isStrong = (x % 18) === 0;
    dctx.fillStyle = isLaneSeam
      ? 'rgba(130, 178, 222, 0.55)'
      : isStrong
      ? 'rgba(154, 194, 232, 0.42)'
      : 'rgba(182, 212, 240, 0.28)';
    dctx.fillRect(x, 0, isLaneSeam ? 3 : isStrong ? 2 : 1, size);
  }

  // 雪面微雪晶颗粒
  let s = 918273;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 4500; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const bright = rnd() > 0.45;
    dctx.fillStyle = bright ? 'rgba(255,255,255,0.45)' : 'rgba(165,198,230,0.22)';
    dctx.fillRect(x, y, 2, 2);
  }

  // 2. 法线贴图：垂直于滑行方向的细密波浪棱（斜阳光照射下呈现逼真压雪反光）
  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nctx = nCanvas.getContext('2d');
  const imgData = nctx.createImageData(size, size);
  const data = imgData.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 高频压雪槽 + 极轻纵向压雪车辙起伏
      const groove = Math.sin((x / size) * Math.PI * 2 * 64) * 0.42;
      const track = Math.sin((x / size) * Math.PI * 2 * 8) * 0.14;
      const microY = Math.sin((y / size) * Math.PI * 2 * 18 + x * 0.05) * 0.06;
      const nx = groove + track;
      const ny = microY;
      const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  nctx.putImageData(imgData, 0, 0);

  const diffTex = new THREE.CanvasTexture(dCanvas);
  diffTex.wrapS = diffTex.wrapT = THREE.RepeatWrapping;
  diffTex.anisotropy = 4;

  const normTex = new THREE.CanvasTexture(nCanvas);
  normTex.wrapS = normTex.wrapT = THREE.RepeatWrapping;
  normTex.anisotropy = 4;

  return { diffTex, normTex };
}

/**
 * 构建独立高密度压雪雪道网格（纵向 2.5m × 横向 12 段），覆盖 D14 主道及主要交汇支道
 */
export function buildHighResTrailMeshes(scene, world) {
  const { diffTex, normTex } = createCorduroyTextures();
  const group = new THREE.Group();

  const trailMat = new THREE.MeshStandardMaterial({
    map: diffTex,
    normalMap: normTex,
    normalScale: new THREE.Vector2(1.35, 1.35),
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // 合并所有精雕雪道为一个 BufferGeometry（仅 1 个 Draw Call！）
  const targetTrails = world.trails.filter((t) => t.isHero || t.isBranch);
  const allPos = [];
  const allNorm = [];
  const allUv = [];
  const allCol = [];
  const allIdx = [];
  let vertBase = 0;

  const tmpN = new THREE.Vector3();
  const CROSS_SEGS = 12; // 横向 12 段（约 4.5m 一段，含左右道边微弧雪埂）

  for (const tr of targetTrails) {
    const dense = resampleDense(tr.points, tr.isHero ? 2.6 : 4.5);
    if (dense.length < 2) continue;

    // 支道最多延伸 650m 覆盖完整可见与试滑段，D14 全程 2,911m 完整精雕
    let cumDist = 0;
    const hw = tr.halfWidth;
    const fullHalf = hw + 3.2; // 含两侧雪埂过渡裙边

    for (let i = 0; i < dense.length; i++) {
      const p = dense[i];
      if (i > 0) {
        cumDist += Math.hypot(p[0] - dense[i - 1][0], p[2] - dense[i - 1][2]);
      }
      const prev = dense[Math.max(0, i - 1)];
      const next = dense[Math.min(dense.length - 1, i + 1)];
      let dx = next[0] - prev[0];
      let dz = next[2] - prev[2];
      const dLen = Math.hypot(dx, dz) || 1;
      dx /= dLen;
      dz /= dLen;
      // 右向单位向量
      const rx = -dz;
      const rz = dx;

      for (let c = 0; c <= CROSS_SEGS; c++) {
        const u = c / CROSS_SEGS;          // 0..1
        const s = u * 2 - 1;               // -1..+1
        const absS = Math.abs(s);
        const offset = s * fullHalf;
        const wx = p[0] + rx * offset;
        const wz = p[2] + rz * offset;
        let wy = world.getHeight(wx, wz);

        // 精细横断面造型：主道面微抬贴地无穿插，边缘 0.85..0.95 形成柔和压雪边埂，最外沿贴入基底
        if (absS < 0.84) {
          wy += 0.12;
        } else if (absS < 0.96) {
          const b = Math.sin(((absS - 0.84) / 0.12) * Math.PI);
          wy += 0.12 + b * 0.24;
        } else {
          wy -= 0.18;
        }

        world.getNormal(wx, wz, tmpN);
        allPos.push(wx, wy, wz);
        allNorm.push(tmpN.x, tmpN.y, tmpN.z);
        allUv.push(u * (hw / 5.5), cumDist / 16);

        // 顶点色拉开主道压雪与两侧边界清晰度：主道暖白亮洁，道边带清爽冰蓝折影
        let r = 1.0, g = 1.0, b = 1.0;
        if (absS > 0.78) {
          const edgeT = Math.min(1, (absS - 0.78) / 0.22);
          r = 1.0 - edgeT * 0.16;
          g = 1.0 - edgeT * 0.08;
          b = 1.0 - edgeT * 0.01;
        } else if (tr.isHero) {
          // D14 主道微偏阳光暖白，与周围冷蓝林雪拉开清晰对比
          r = 1.0;
          g = 0.992;
          b = 0.975;
        } else if (tr.difficulty === 'advanced') {
          // 高级黑道略偏冷硬雪质感
          r = 0.93;
          g = 0.96;
          b = 1.0;
        }
        allCol.push(r, g, b);
      }
    }

    const cols = CROSS_SEGS + 1;
    for (let i = 0; i < dense.length - 1; i++) {
      for (let c = 0; c < CROSS_SEGS; c++) {
        const a = vertBase + i * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        allIdx.push(a, d, b, b, d, e);
      }
    }
    vertBase += dense.length * cols;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(allPos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(allNorm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(allUv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(allCol, 3));
  geo.setIndex(allIdx);
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, trailMat);
  mesh.receiveShadow = true;
  group.add(mesh);
  scene.add(group);
  return group;
}

/**
 * 生成高辨识度橙红色雪道防护网（B-Net）透明网格贴图
 */
function createBNetTexture() {
  const w = 256, h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // 微微半透明橙红底雾，确保 150m 远眺时网面轮廓依然醒目清晰
  ctx.fillStyle = 'rgba(235, 58, 12, 0.30)';
  ctx.fillRect(0, 26, w, h - 42);

  // 粗实菱形/方格高可见编织网线
  ctx.strokeStyle = 'rgba(230, 44, 8, 0.98)';
  ctx.lineWidth = 6;
  const step = 32;
  for (let x = -h; x < w + h; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 26);
    ctx.lineTo(x + h, h - 16);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x, h - 16);
    ctx.lineTo(x + h, 26);
    ctx.stroke();
  }

  // 中部高反光荧光警戒横带
  ctx.fillStyle = 'rgba(255, 138, 0, 0.92)';
  ctx.fillRect(0, 120, w, 16);
  ctx.fillStyle = 'rgba(255, 245, 220, 0.85)';
  for (let x = 0; x < w; x += 48) {
    ctx.fillRect(x, 124, 22, 8);
  }

  // 顶部亮橙荧光拉绳带（远视最显眼的雪道轮廓线）
  ctx.fillStyle = '#ff5200';
  ctx.fillRect(0, 0, w, 28);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(0, 8, w, 10);

  // 底部加固雪裙
  ctx.fillStyle = 'rgba(180, 42, 8, 0.9)';
  ctx.fillRect(0, h - 18, w, 18);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 构建全线高辨识度雪道防护拦网（B-Net）+ 岔路口精准开口 + V 型分流网与防撞护垫
 * 返回空间哈希化的 netColliders 供 60Hz 弹性回弹物理使用
 */
export function buildSafetyNetting(scene, world) {
  const hero = world.heroTrail;
  const branches = world.trails.filter((t) => t.isBranch);
  const junctions = world.junctions;

  const netPositions = [];
  const netNormals = [];
  const netUvs = [];
  const netIndices = [];
  let netVertBase = 0;

  const poleMatrices = []; // { x, y, z, isAccent }
  const colliders = [];    // { x1, z1, x2, z2, nx, nz }

  const NET_H = 1.95;

  function pushNetQuad(x1, z1, x2, z2, inNx, inNz, addCollider = true) {
    const segLen = Math.hypot(x2 - x1, z2 - z1);
    if (segLen < 0.8) return;
    const y1 = world.getHeight(x1, z1) - 0.12;
    const y2 = world.getHeight(x2, z2) - 0.12;
    const uSpan = segLen / 2.2;

    const v0 = netVertBase;
    netPositions.push(
      x1, y1, z1,
      x2, y2, z2,
      x1, y1 + NET_H, z1,
      x2, y2 + NET_H, z2
    );
    netNormals.push(
      inNx, 0, inNz,
      inNx, 0, inNz,
      inNx, 0, inNz,
      inNx, 0, inNz
    );
    netUvs.push(
      0, 0,
      uSpan, 0,
      0, 1,
      uSpan, 1
    );
    netIndices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
    netVertBase += 4;

    if (addCollider) {
      colliders.push({ x1, z1, x2, z2, nx: inNx, nz: inNz });
    }
  }

  function pointDistToTrail(x, z, trail) {
    let minD = Infinity;
    const pts = trail.points;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(x - pts[i][0], z - pts[i][2]);
      if (d < minD) minD = d;
    }
    return minD;
  }

  // 1. D14 青云大道双侧连续防护拦网（在 J0–J5 及所有交汇支道入口处自动精准开口！）
  const d14Dense = resampleDense(hero.points, 6.8);
  const d14NetOffset = hero.halfWidth - 0.8; // 26.2m 紧贴雪道边缘雪埂内侧

  for (const side of [-1, 1]) {
    const sideName = side === -1 ? 'left' : 'right';
    let prevEdge = null;
    let cumD = 0;

    for (let i = 0; i < d14Dense.length; i++) {
      const p = d14Dense[i];
      if (i > 0) cumD += Math.hypot(p[0] - d14Dense[i - 1][0], p[2] - d14Dense[i - 1][2]);
      const pPrev = d14Dense[Math.max(0, i - 1)];
      const pNext = d14Dense[Math.min(d14Dense.length - 1, i + 1)];
      let dx = pNext[0] - pPrev[0];
      let dz = pNext[2] - pPrev[2];
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      const rx = -dz; // 滑行右侧
      const rz = dx;

      const ex = p[0] + rx * side * d14NetOffset;
      const ez = p[2] + rz * side * d14NetOffset;

      // 判断该点是否处于开口区（起点发车台 / 终点广场 / J0-J5 声明的开口侧 / 任意支道交汇入口）
      let isOpen = cumD < 32 || cumD > hero.lengthM - 65;

      if (!isOpen) {
        for (const j of junctions) {
          if (j.openSides && j.openSides.includes(sideName)) {
            if (Math.hypot(ex - j.x, ez - j.z) < 58) {
              isOpen = true;
              break;
            }
          }
        }
      }

      if (!isOpen) {
        for (const br of branches) {
          if (pointDistToTrail(ex, ez, br) < br.halfWidth + 5) {
            isOpen = true;
            break;
          }
        }
      }

      if (isOpen) {
        prevEdge = null;
        continue;
      }

      const inNx = -rx * side;
      const inNz = -rz * side;
      poleMatrices.push({ x: ex, y: world.getHeight(ex, ez), z: ez, isAccent: i % 4 === 0 });

      if (prevEdge) {
        pushNetQuad(prevEdge.x, prevEdge.z, ex, ez, inNx, inNz, true);
      }
      prevEdge = { x: ex, z: ez };
    }
  }

  // 2. 各大交汇支道入口段（前 220m）双侧防护拦网，让岔口分叉通道一目了然
  for (const br of branches) {
    const brDense = resampleDense(br.points, 8.0);
    const maxPts = Math.min(brDense.length, 32); // 约 250m 可见分叉导流段
    const brOff = br.halfWidth - 0.8;

    for (const side of [-1, 1]) {
      let prevEdge = null;
      for (let i = 1; i < maxPts; i++) {
        const p = brDense[i];
        const pPrev = brDense[i - 1];
        const pNext = brDense[Math.min(maxPts - 1, i + 1)];
        let dx = pNext[0] - pPrev[0];
        let dz = pNext[2] - pPrev[2];
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;
        const rx = -dz, rz = dx;

        const ex = p[0] + rx * side * brOff;
        const ez = p[2] + rz * side * brOff;

        // 跳过落在 D14 主道内部或其它支道交叉口内部的网段，绝不挡道！
        let blocked = pointDistToTrail(ex, ez, hero) < hero.halfWidth + 2;
        if (!blocked) {
          for (const other of branches) {
            if (other.id === br.id) continue;
            if (pointDistToTrail(ex, ez, other) < other.halfWidth + 2) {
              blocked = true;
              break;
            }
          }
        }
        if (blocked) {
          prevEdge = null;
          continue;
        }

        const inNx = -rx * side;
        const inNz = -rz * side;
        poleMatrices.push({ x: ex, y: world.getHeight(ex, ez), z: ez, isAccent: false });
        if (prevEdge) {
          pushNetQuad(prevEdge.x, prevEdge.z, ex, ez, inNx, inNz, true);
        }
        prevEdge = { x: ex, z: ez };
      }
    }
  }

  // 3. 在 J0–J5 岔口分叉尖端放置「V 型分流防护网 + 亮橙黄防撞护垫柱」
  const padGroup = new THREE.Group();
  const padBodyMat = new THREE.MeshLambertMaterial({ color: 0xff6b00 });
  const padStripeMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const padGeo = new THREE.CylinderGeometry(0.95, 1.05, 2.5, 10);
  const stripeGeo = new THREE.CylinderGeometry(1.02, 1.02, 0.42, 10);

  for (const j of junctions) {
    if (j.id === 'J0' || j.id === 'J5') continue; // J1-J4 核心分岔口架设 V 型分流岛
    const sideSign = j.splitterSide === 'left' ? -1 : 1;
    const rx = -j.dz;
    const rz = j.dx;
    // 分流岛尖端位于岔口下沿偏分叉侧（紧邻 3D 路牌前方，形成醒目分流三角岛）
    const apexX = j.x + rx * sideSign * 22 + j.dx * 16;
    const apexZ = j.z + rz * sideSign * 22 + j.dz * 16;
    const apexY = world.getHeight(apexX, apexZ);

    // 亮橙黄圆柱防撞护垫
    const pad = new THREE.Mesh(padGeo, padBodyMat);
    pad.position.set(apexX, apexY + 1.2, apexZ);
    const st1 = new THREE.Mesh(stripeGeo, padStripeMat);
    st1.position.set(apexX, apexY + 1.85, apexZ);
    const st2 = new THREE.Mesh(stripeGeo, padStripeMat);
    st2.position.set(apexX, apexY + 0.75, apexZ);
    padGroup.add(pad, st1, st2);

    // V 型两翼防护网（向山脚方向展开 32° 张角，各长 18m）
    const baseAngle = Math.atan2(j.dx, j.dz);
    for (const wingDir of [-1, 1]) {
      const ang = baseAngle + wingDir * 0.42;
      const wx1 = apexX + Math.sin(ang) * 1.1;
      const wz1 = apexZ + Math.cos(ang) * 1.1;
      const wx2 = apexX + Math.sin(ang) * 19.0;
      const wz2 = apexZ + Math.cos(ang) * 19.0;
      const midX = (wx1 + wx2) * 0.5;
      const midZ = (wz1 + wz2) * 0.5;
      // 法线朝外（推开主道和支道两侧滑手）
      const outNx = Math.cos(ang) * wingDir;
      const outNz = -Math.sin(ang) * wingDir;

      pushNetQuad(wx1, wz1, midX, midZ, outNx, outNz, true);
      pushNetQuad(midX, midZ, wx2, wz2, outNx, outNz, true);
      poleMatrices.push({ x: midX, y: world.getHeight(midX, midZ), z: midZ, isAccent: true });
      poleMatrices.push({ x: wx2, y: world.getHeight(wx2, wz2), z: wz2, isAccent: true });
    }
  }
  scene.add(padGroup);

  // 生成合并后的 B-Net 网面 Mesh（仅 1 个 Draw Call！）
  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(netPositions, 3));
  netGeo.setAttribute('normal', new THREE.Float32BufferAttribute(netNormals, 3));
  netGeo.setAttribute('uv', new THREE.Float32BufferAttribute(netUvs, 2));
  netGeo.setIndex(netIndices);
  netGeo.computeBoundingSphere();

  const netTex = createBNetTexture();
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    alphaTest: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const netMesh = new THREE.Mesh(netGeo, netMat);
  scene.add(netMesh);

  // 生成合并后的 B-Net 支撑杆 InstancedMesh（1 个 Draw Call！）
  const poleGeo = new THREE.CylinderGeometry(0.085, 0.1, 2.35, 5);
  poleGeo.translate(0, 1.12, 0);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0xea580c });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, poleMatrices.length);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  poleMatrices.forEach((p, idx) => {
    dummy.position.set(p.x, p.y - 0.15, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, p.isAccent ? 1.15 : 1.0, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);
    cTmp.setHex(p.isAccent ? 0xfacc15 : 0xf97316);
    poleInst.setColorAt(idx, cTmp);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  if (poleInst.instanceColor) poleInst.instanceColor.needsUpdate = true;
  poleInst.frustumCulled = false;
  scene.add(poleInst);

  // 构建 32m 空间网格哈希表供物理引擎 O(1) 查询拦网碰撞
  const CELL = 32;
  const grid = new Map();
  for (let i = 0; i < colliders.length; i++) {
    const seg = colliders[i];
    const x0 = Math.floor(Math.min(seg.x1, seg.x2) / CELL);
    const x1 = Math.floor(Math.max(seg.x1, seg.x2) / CELL);
    const z0 = Math.floor(Math.min(seg.z1, seg.z2) / CELL);
    const z1 = Math.floor(Math.max(seg.z1, seg.z2) / CELL);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const key = `${cx},${cz}`;
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(i);
      }
    }
  }

  function queryNearbyNets(x, z) {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const seen = new Set();
    const res = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = grid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const idx of list) {
          if (seen.has(idx)) continue;
          seen.add(idx);
          res.push(colliders[idx]);
        }
      }
    }
    return res;
  }

  return {
    netSegmentCount: colliders.length,
    poleCount: poleMatrices.length,
    queryNearbyNets,
  };
}
