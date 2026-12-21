import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.2 全 6 条核心招牌道高精度压雪道面（2.5m 细分 + 压雪机面条雪法线）
 * 与全线高辨识度雪道防护拦网（B-Net + 岔口精准开口 + V 型分流网 + D9 黑道警示门）
 */

function resampleDense(points, stepM = 2.6) {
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

function createCorduroyTextures() {
  const size = 512;
  const dCanvas = document.createElement('canvas');
  dCanvas.width = size;
  dCanvas.height = size;
  const dctx = dCanvas.getContext('2d');
  dctx.fillStyle = '#ffffff';
  dctx.fillRect(0, 0, size, size);

  // V0.4.1 细腻清晨机压「面条雪」纹理：高频细梳齿 + 柔和暖白明度，消除粗条“瓦楞板感”
  const imgDiff = dctx.createImageData(size, size);
  const dd = imgDiff.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = x / size;
      // 20 道细密压雪梳齿 + 极轻柔压雪板宽带过渡
      const rib = Math.sin(fx * Math.PI * 2 * 20);
      const broad = Math.sin(fx * Math.PI * 2 * 2) * 0.16;
      const seam = Math.pow(Math.max(0, -Math.cos(fx * Math.PI * 2)), 24) * 0.18;
      const shade = Math.max(0, Math.min(1, 0.62 + rib * 0.24 + broad - seam));
      // 整体高明度纯白微暖，暗槽仅轻淡冰蓝（6% 柔和反差）
      const r = Math.round(238 + shade * 17);
      const g = Math.round(244 + shade * 11);
      const b = Math.round(250 + shade * 5);
      const idx = (y * size + x) * 4;
      dd[idx] = r; dd[idx + 1] = g; dd[idx + 2] = b; dd[idx + 3] = 255;
    }
  }
  dctx.putImageData(imgDiff, 0, 0);

  let s = 918273;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 5200; i++) {
    dctx.fillStyle = rnd() > 0.42 ? 'rgba(255,255,255,0.55)' : 'rgba(205,224,242,0.16)';
    dctx.fillRect(rnd() * size, rnd() * size, 2, 2);
  }

  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nctx = nCanvas.getContext('2d');
  const imgData = nctx.createImageData(size, size);
  const data = imgData.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 细腻柔和平滑的压雪梳齿法线（20 道细棱，振幅柔和防远距摩尔纹）
      const groove = Math.cos((x / size) * Math.PI * 2 * 20) * 0.36;
      const fineN = Math.cos((x / size) * Math.PI * 2 * 40) * 0.08;
      const microY = Math.sin((y / size) * Math.PI * 2 * 20 + x * 0.04) * 0.03;
      const nx = Math.max(-0.55, Math.min(0.55, groove + fineN));
      const ny = microY;
      const nz = Math.sqrt(Math.max(0.4, 1 - nx * nx - ny * ny));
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
  diffTex.colorSpace = THREE.SRGBColorSpace;
  diffTex.anisotropy = 16;

  const normTex = new THREE.CanvasTexture(nCanvas);
  normTex.wrapS = normTex.wrapT = THREE.RepeatWrapping;
  normTex.anisotropy = 16;

  return { diffTex, normTex };
}

/**
 * 构建全部 6 条核心招牌道 + 主要交汇支道的高精度压雪道面（合并为 1 个 Draw Call！）
 */
export function buildHighResTrailMeshes(scene, world) {
  const { diffTex, normTex } = createCorduroyTextures();
  const group = new THREE.Group();

  const trailMat = new THREE.MeshStandardMaterial({
    map: diffTex,
    normalMap: normTex,
    normalScale: new THREE.Vector2(0.42, 0.42),
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.01,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  // 注入视角相关雪晶微闪烁（Snow Micro-Sparkle）+ 远距平滑洁白过渡（杜绝摩尔纹与粗条杠）
  trailMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvSnowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowWorldPos;')
      .replace(
        '#include <normal_fragment_maps>',
        `
        #include <normal_fragment_maps>
        float camDistNorm = length(cameraPosition - vSnowWorldPos);
        float cordFade = 1.0 - smoothstep(14.0, 48.0, camDistNorm);
        normal = normalize(mix(nonPerturbedNormal, normal, cordFade));
        `
      )
      .replace(
        '#include <dithering_fragment>',
        `
        float camDistSp = length(cameraPosition - vSnowWorldPos);
        vec3 sViewDir = normalize(cameraPosition - vSnowWorldPos);
        vec2 cell = floor(vSnowWorldPos.xz * 9.0);
        float rnd1 = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
        float rnd2 = fract(sin(dot(cell, vec2(269.5, 183.3))) * 43758.5453);
        vec3 microN = normalize(vec3((rnd1 - 0.5) * 0.58, 1.0, (rnd2 - 0.5) * 0.58));
        vec3 sunDir = normalize(vec3(0.86, 0.34, 0.38));
        float glint = pow(max(dot(reflect(-sunDir, microN), sViewDir), 0.0), 46.0);
        float distFade = 1.0 - smoothstep(8.0, 58.0, camDistSp);
        gl_FragColor.rgb += vec3(0.98, 0.99, 1.0) * glint * distFade * 0.55;
        #include <dithering_fragment>
        `
      );
  };

  const targetTrails = world.trails.filter((t) => t.isFeatured || t.isBranch);
  const allPos = [], allNorm = [], allUv = [], allCol = [], allIdx = [];
  let vertBase = 0;

  const tmpN = new THREE.Vector3();
  const CROSS_SEGS = 12;

  for (const tr of targetTrails) {
    const dense = resampleDense(tr.points, tr.isFeatured ? 2.8 : 5.5);
    if (dense.length < 2) continue;

    let cumDist = 0;
    const hw = tr.halfWidth;
    const fullHalf = hw + 3.2;

    for (let i = 0; i < dense.length; i++) {
      const p = dense[i];
      if (i > 0) cumDist += Math.hypot(p[0] - dense[i - 1][0], p[2] - dense[i - 1][2]);
      const prev = dense[Math.max(0, i - 1)];
      const next = dense[Math.min(dense.length - 1, i + 1)];
      let dx = next[0] - prev[0], dz = next[2] - prev[2];
      const dLen = Math.hypot(dx, dz) || 1;
      dx /= dLen; dz /= dLen;
      const rx = -dz, rz = dx;

      for (let c = 0; c <= CROSS_SEGS; c++) {
        const u = c / CROSS_SEGS;
        const s = u * 2 - 1;
        const absS = Math.abs(s);
        const offset = s * fullHalf;
        const wx = p[0] + rx * offset;
        const wz = p[2] + rz * offset;
        let wy = world.getHeight(wx, wz);

        if (absS < 0.84) wy += 0.28;
        else if (absS < 0.96) wy += 0.28 + Math.sin(((absS - 0.84) / 0.12) * Math.PI) * 0.24;
        else wy -= 0.35;

        world.getNormal(wx, wz, tmpN);
        allPos.push(wx, wy, wz);
        allNorm.push(tmpN.x, tmpN.y, tmpN.z);
        allUv.push(u * (hw / 1.18), cumDist / 14);

        let r = 1.0, g = 1.0, b = 1.0;
        if (absS > 0.78) {
          const edgeT = Math.min(1, (absS - 0.78) / 0.22);
          r = 1.0 - edgeT * 0.16;
          g = 1.0 - edgeT * 0.08;
          b = 1.0 - edgeT * 0.01;
        } else if (tr.difficulty === 'advanced') {
          r = 0.93; g = 0.96; b = 1.0;
        } else if (tr.difficulty === 'easy') {
          r = 0.99; g = 1.0; b = 0.98;
        } else {
          r = 1.0; g = 0.992; b = 0.978;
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
        allIdx.push(a, b, d, b, e, d);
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

function createBNetTexture() {
  const w = 256, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(235, 58, 12, 0.30)';
  ctx.fillRect(0, 26, w, h - 42);

  ctx.strokeStyle = 'rgba(230, 44, 8, 0.98)';
  ctx.lineWidth = 6;
  const step = 32;
  for (let x = -h; x < w + h; x += step) {
    ctx.beginPath(); ctx.moveTo(x, 26); ctx.lineTo(x + h, h - 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, h - 16); ctx.lineTo(x + h, 26); ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 138, 0, 0.92)';
  ctx.fillRect(0, 120, w, 16);
  ctx.fillStyle = 'rgba(255, 245, 220, 0.85)';
  for (let x = 0; x < w; x += 48) ctx.fillRect(x, 124, 22, 8);

  ctx.fillStyle = '#ff5200';
  ctx.fillRect(0, 0, w, 28);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(0, 8, w, 10);

  ctx.fillStyle = 'rgba(180, 42, 8, 0.9)';
  ctx.fillRect(0, h - 18, w, 18);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 构建全 6 条招牌道 + 交汇支道的橙红 B-Net 防护拦网、岔口精准开口、V 型分流网与 D9 黑道警示拱门
 */
export function buildSafetyNetting(scene, world) {
  const featured = world.trails.filter((t) => t.isFeatured);
  const branches = world.trails.filter((t) => t.isBranch);
  const allOpenable = [...featured, ...branches];
  const junctions = world.junctions;

  const netPositions = [], netNormals = [], netUvs = [], netIndices = [];
  let netVertBase = 0;
  const poleMatrices = [];
  const colliders = [];
  const NET_H = 1.95;

  function pushNetQuad(x1, z1, x2, z2, inNx, inNz, addCollider = true) {
    const segLen = Math.hypot(x2 - x1, z2 - z1);
    if (segLen < 0.8) return;
    const y1 = world.getHeight(x1, z1) - 0.12;
    const y2 = world.getHeight(x2, z2) - 0.12;
    const uSpan = segLen / 2.2;

    const v0 = netVertBase;
    netPositions.push(x1, y1, z1, x2, y2, z2, x1, y1 + NET_H, z1, x2, y2 + NET_H, z2);
    netNormals.push(inNx, 0, inNz, inNx, 0, inNz, inNx, 0, inNz, inNx, 0, inNz);
    netUvs.push(0, 0, uSpan, 0, 0, 1, uSpan, 1);
    netIndices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
    netVertBase += 4;
    if (addCollider) colliders.push({ x1, z1, x2, z2, nx: inNx, nz: inNz });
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

  // 1. 全部 6 条核心招牌道双侧连续 B-Net 防护网（与任意其它精修道/支道交汇自动开口！）
  for (const tr of featured) {
    const dense = resampleDense(tr.points, 7.2);
    const netOff = tr.halfWidth - 0.8;

    for (const side of [-1, 1]) {
      const sideName = side === -1 ? 'left' : 'right';
      let prevEdge = null;
      let cumD = 0;

      for (let i = 0; i < dense.length; i++) {
        const p = dense[i];
        if (i > 0) cumD += Math.hypot(p[0] - dense[i - 1][0], p[2] - dense[i - 1][2]);
        const pPrev = dense[Math.max(0, i - 1)];
        const pNext = dense[Math.min(dense.length - 1, i + 1)];
        let dx = pNext[0] - pPrev[0], dz = pNext[2] - pPrev[2];
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;
        const rx = -dz, rz = dx;

        const ex = p[0] + rx * side * netOff;
        const ez = p[2] + rz * side * netOff;

        let isOpen = cumD < 32 || cumD > tr.lengthM - 55;

        if (!isOpen) {
          for (const j of junctions) {
            if (j.trailId === tr.id && j.openSides && j.openSides.includes(sideName)) {
              if (Math.hypot(ex - j.x, ez - j.z) < 56) {
                isOpen = true;
                break;
              }
            }
          }
        }
        if (!isOpen) {
          for (const other of allOpenable) {
            if (other.id === tr.id) continue;
            if (pointDistToTrail(ex, ez, other) < other.halfWidth + 4.5) {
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
        if (prevEdge) pushNetQuad(prevEdge.x, prevEdge.z, ex, ez, inNx, inNz, true);
        prevEdge = { x: ex, z: ez };
      }
    }
  }

  // 2. 交汇支道入口前 180m 双侧导流网
  for (const br of branches) {
    const brDense = resampleDense(br.points, 8.5);
    const maxPts = Math.min(brDense.length, 24);
    const brOff = br.halfWidth - 0.8;

    for (const side of [-1, 1]) {
      let prevEdge = null;
      for (let i = 1; i < maxPts; i++) {
        const p = brDense[i];
        const pPrev = brDense[i - 1];
        const pNext = brDense[Math.min(maxPts - 1, i + 1)];
        let dx = pNext[0] - pPrev[0], dz = pNext[2] - pPrev[2];
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;
        const rx = -dz, rz = dx;
        const ex = p[0] + rx * side * brOff;
        const ez = p[2] + rz * side * brOff;

        let blocked = false;
        for (const other of allOpenable) {
          if (other.id === br.id) continue;
          if (pointDistToTrail(ex, ez, other) < other.halfWidth + 2.5) {
            blocked = true;
            break;
          }
        }
        if (blocked) {
          prevEdge = null;
          continue;
        }
        const inNx = -rx * side, inNz = -rz * side;
        poleMatrices.push({ x: ex, y: world.getHeight(ex, ez), z: ez, isAccent: false });
        if (prevEdge) pushNetQuad(prevEdge.x, prevEdge.z, ex, ez, inNx, inNz, true);
        prevEdge = { x: ex, z: ez };
      }
    }
  }

  // 3. V 型分流防护网 + 亮橙黄防撞护垫柱（J1–J4 & S-D16），以及 D9 黑道入口警示门架
  const padGroup = new THREE.Group();
  const padBodyMat = new THREE.MeshLambertMaterial({ color: 0xff6b00 });
  const padStripeMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const padGeo = new THREE.CylinderGeometry(0.95, 1.05, 2.5, 10);
  const stripeGeo = new THREE.CylinderGeometry(1.02, 1.02, 0.42, 10);

  for (const j of junctions) {
    if (j.isWarningGate) {
      // D9 九号道入口：高对比黑黄「高级陡坡」警示门架
      const gate = createBlackRunWarningGate('⚠ D9 九号道 · 高级陡坡 · 注意控速');
      gate.position.set(j.x, world.getHeight(j.x, j.z), j.z);
      gate.rotation.y = Math.atan2(j.dx, j.dz);
      padGroup.add(gate);
      continue;
    }

    if (!['J1', 'J2', 'J3', 'J4', 'S-D16'].includes(j.id)) continue;
    const sideSign = j.splitterSide === 'left' ? -1 : 1;
    const rx = -j.dz, rz = j.dx;
    const apexX = j.x + rx * sideSign * 26 + j.dx * 22;
    const apexZ = j.z + rz * sideSign * 26 + j.dz * 22;
    const apexY = world.getHeight(apexX, apexZ);

    const pad = new THREE.Mesh(padGeo, padBodyMat);
    pad.position.set(apexX, apexY + 1.2, apexZ);
    const st1 = new THREE.Mesh(stripeGeo, padStripeMat);
    st1.position.set(apexX, apexY + 1.85, apexZ);
    const st2 = new THREE.Mesh(stripeGeo, padStripeMat);
    st2.position.set(apexX, apexY + 0.75, apexZ);
    padGroup.add(pad, st1, st2);

    const baseAngle = Math.atan2(j.dx, j.dz);
    for (const wingDir of [-1, 1]) {
      const ang = baseAngle + wingDir * 0.36;
      const wx1 = apexX + Math.sin(ang) * 1.1;
      const wz1 = apexZ + Math.cos(ang) * 1.1;
      const wx2 = apexX + Math.sin(ang) * 13.5;
      const wz2 = apexZ + Math.cos(ang) * 13.5;
      const midX = (wx1 + wx2) * 0.5, midZ = (wz1 + wz2) * 0.5;
      const outNx = Math.cos(ang) * wingDir;
      const outNz = -Math.sin(ang) * wingDir;

      pushNetQuad(wx1, wz1, midX, midZ, outNx, outNz, true);
      pushNetQuad(midX, midZ, wx2, wz2, outNx, outNz, true);
      poleMatrices.push({ x: midX, y: world.getHeight(midX, midZ), z: midZ, isAccent: true });
      poleMatrices.push({ x: wx2, y: world.getHeight(wx2, wz2), z: wz2, isAccent: true });
    }
  }
  scene.add(padGroup);

  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(netPositions, 3));
  netGeo.setAttribute('normal', new THREE.Float32BufferAttribute(netNormals, 3));
  netGeo.setAttribute('uv', new THREE.Float32BufferAttribute(netUvs, 2));
  netGeo.setIndex(netIndices);
  netGeo.computeBoundingSphere();

  const netMesh = new THREE.Mesh(
    netGeo,
    new THREE.MeshBasicMaterial({
      map: createBNetTexture(),
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  scene.add(netMesh);

  const poleGeo = new THREE.CylinderGeometry(0.085, 0.1, 2.35, 5);
  poleGeo.translate(0, 1.12, 0);
  const poleInst = new THREE.InstancedMesh(poleGeo, new THREE.MeshLambertMaterial({ color: 0xea580c }), poleMatrices.length);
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
  poleInst.castShadow = true;
  poleInst.frustumCulled = false;
  scene.add(poleInst);

  // 32m 空间网格哈希碰撞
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
        if (!list) { list = []; grid.set(key, list); }
        list.push(i);
      }
    }
  }

  function queryNearbyNets(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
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

  return { netSegmentCount: colliders.length, poleCount: poleMatrices.length, queryNearbyNets };
}

function createBlackRunWarningGate(label) {
  const g = new THREE.Group();
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const padMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
  const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 7.6, 8), pillarMat);
  pL.position.set(-14.5, 3.8, 0);
  const pR = pL.clone(); pR.position.x = 14.5;
  const padL = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 2.4, 8), padMat);
  padL.position.set(-14.5, 1.2, 0);
  const padR = padL.clone(); padR.position.x = 14.5;
  g.add(pL, pR, padL, padR);

  const c = document.createElement('canvas');
  c.width = 640; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 640, 96);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 632, 88);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 32px "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 320, 48);

  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(30, 2.8, 0.5),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) })
  );
  banner.position.set(0, 7.0, 0);
  g.add(banner);
  return g;
}
