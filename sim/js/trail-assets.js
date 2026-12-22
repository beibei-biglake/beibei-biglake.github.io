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

  // Keep wear patches periodic at the texture seams. Bake them once on the CPU.
  const tau = Math.PI * 2;
  const wear = (u, v) => .67 + .21*Math.cos(tau*(u*2+v)) + .12*Math.sin(tau*(u-3*v));
  const imgDiff = dctx.createImageData(size, size);
  const dd = imgDiff.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = x / size;
      const fy = y / size;
      const rib = Math.sin(fx * tau * 20) * wear(fx, fy);
      const broad = Math.sin(fx * Math.PI * 2 * 2) * 0.10;
      const chopped = Math.sin(tau*(fx*6+fy*3)) * Math.cos(tau*(fx*4-fy*5)) * 0.18;
      const shade = Math.max(0, Math.min(1, 0.66 + rib * 0.14 + broad + chopped));
      const r = Math.round(234 + shade * 21);
      const g = Math.round(241 + shade * 14);
      const b = Math.round(248 + shade * 7);
      const idx = (y * size + x) * 4;
      dd[idx] = r; dd[idx + 1] = g; dd[idx + 2] = b; dd[idx + 3] = 255;
    }
  }
  dctx.putImageData(imgDiff, 0, 0);

  let s = 918273;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  // 叠加自然交错的白天雪友刻滑弧线，打破完美人造网格感
  dctx.lineCap = 'round';
  for (let t = 0; t < 28; t++) {
    const sx0 = rnd() * size;
    const ctrlShift = (rnd() - 0.5) * 90;
    dctx.strokeStyle = t % 2 === 0 ? 'rgba(182, 206, 230, 0.22)' : 'rgba(255, 255, 255, 0.42)';
    dctx.lineWidth = 1.6 + rnd() * 2.8;
    dctx.beginPath();
    dctx.moveTo(sx0, 0);
    dctx.bezierCurveTo(sx0 + ctrlShift, size * 0.33, sx0 - ctrlShift, size * 0.66, sx0 + (rnd() - 0.5) * 45, size);
    dctx.stroke();
  }
  for (let i = 0; i < 6400; i++) {
    dctx.fillStyle = rnd() > 0.42 ? 'rgba(255,255,255,0.52)' : 'rgba(196,216,236,0.18)';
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
      const u = x/size, v = y/size;
      const groove = Math.cos(u * tau * 20) * .21 * wear(u,v);
      const choppedX = Math.cos(tau*(u*7+v*5)) * .105;
      const choppedY = Math.sin(tau*(v*6-u*4)) * .10;
      const nx = Math.max(-0.45, Math.min(0.45, groove + choppedX));
      const ny = choppedY;
      const nz = Math.sqrt(Math.max(0.5, 1 - nx * nx - ny * ny));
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
export function buildHighResTrailMeshes(scene, world, mountainLight) {
  const { diffTex, normTex } = createCorduroyTextures();
  const group = new THREE.Group();

  const trailMat = new THREE.MeshStandardMaterial({
    map: diffTex,
    normalMap: normTex,
    normalScale: new THREE.Vector2(0.26, 0.29),
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.01,
    polygonOffset: true,
    // A large slope bias occludes decals on the snow in the low chase camera.
    polygonOffsetFactor: -0.6,
    polygonOffsetUnits: -3,
  });

  // 注入视角相关雪晶微闪烁（Snow Micro-Sparkle）+ 全道宽近中景细腻面条雪延伸（杜绝远距摩尔纹）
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
        float cordFade = 1.0 - smoothstep(11.0, 53.0, camDistNorm);
        normal = normalize(mix(nonPerturbedNormal, normal, cordFade));
        `
      )
      .replace(
        '#include <dithering_fragment>',
        `
        float camDistSp = camDistNorm;
        vec3 sViewDir = normalize(cameraPosition - vSnowWorldPos);
        vec2 cell = floor(vSnowWorldPos.xz * 78.0);
        float rnd1 = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
        float rnd2 = fract(sin(dot(cell, vec2(269.5, 183.3))) * 43758.5453);
        vec3 microN = normalize(vec3((rnd1 - 0.5) * 0.52, 1.0, (rnd2 - 0.5) * 0.52));
        vec3 sunDir = uSunVector;
        float glint = pow(max(dot(reflect(-sunDir, microN), sViewDir), 0.0), 96.0);
        float distFade = 1.0 - smoothstep(5.0, 34.0, camDistSp);
        gl_FragColor.rgb += vec3(1.0, 0.99, 0.97) * glint * distFade * 0.14 * smoothstep(.1,.7,gl_FragColor.b);
        #include <dithering_fragment>
        `
      );
    mountainLight.patch(shader,'vSnowWorldPos','piste');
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
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // V0.85 北大湖实拍同款鲜亮正红高密菱形编织防护网（高辨识度又清透不闷）
  const topBand = 38;
  const botSkirt = h - 54;
  const step = 24;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, topBand, w, botSkirt - topBand + 24);
  ctx.clip();

  // 高密鲜亮正红尼龙编织丝
  ctx.strokeStyle = 'rgba(224, 24, 34, 0.95)';
  ctx.lineWidth = 4.6;
  for (let x = -h; x < w + h; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, topBand);
    ctx.lineTo(x + (botSkirt - topBand), botSkirt + 20);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x, botSkirt + 20);
    ctx.lineTo(x + (botSkirt - topBand), topBand);
    ctx.stroke();
  }

  // 网绳交叉编织节点微深提立体感
  ctx.fillStyle = 'rgba(162, 14, 22, 0.88)';
  for (let y = topBand + 12; y < botSkirt; y += step) {
    const rowShift = ((Math.round((y - topBand) / step)) % 2) * (step * 0.5);
    for (let x = rowShift; x < w; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 顶部鲜红 + 炭黑双色高强收边织带与白色反光段
  ctx.fillStyle = '#e11d2a';
  ctx.fillRect(0, 0, w, 26);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 26, w, 10);
  ctx.fillStyle = 'rgba(255, 250, 245, 0.94)';
  for (let x = 12; x < w; x += 64) {
    ctx.fillRect(x, 8, 28, 8);
  }

  // 中部鲜红细张紧绳
  ctx.fillStyle = 'rgba(239, 35, 48, 0.88)';
  ctx.fillRect(0, Math.round(h * 0.50), w, 6);

  // 底部柔化透明渐隐（自然融入明亮雪面，背光侧绝不发黑发褐）
  const fadeGrad = ctx.createLinearGradient(0, botSkirt - 10, 0, h);
  fadeGrad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  fadeGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.35)');
  fadeGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fadeGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * V0.4.5 分级雪道防护系统：
 * - 高危急弯外侧 / 黑道（D9）/ 陡坡外缘 / 岔口分流区：高透光菱形 B-Net（带杆间自然垂弧 + 底部雪裙 + 柔性彩帽杆 + 防撞垫 + 三角警示旗）
 * - 宽阔平缓直道内侧与新手宽道：通透难度色雪道标杆 + 编号顶牌（视野开阔不遮雪景，仅 B-Net 段启用弹性碰撞）
 */
export function buildSafetyNetting(scene, world) {
  const featured = world.trails.filter((t) => t.isFeatured);
  const branches = world.trails.filter((t) => t.isBranch);
  const allOpenable = [...featured, ...branches];
  const junctions = world.junctions;

  const netPositions = [], netNormals = [], netUvs = [], netIndices = [];
  let netVertBase = 0;
  const flagPositions = [], flagColors = [];
  const netPoles = [];
  const markerPoles = [];
  const impactPads = [];
  const colliders = [];
  const NET_H = 1.95;

  // 带杆间轻微自然悬链线垂弧（Catenary Sag）+ 逐细分贴地的透光 B-Net 网片
  function pushNetSpan(x1, z1, x2, z2, inNx, inNz, addCollider = true, withPennant = false) {
    const segLen = Math.hypot(x2 - x1, z2 - z1);
    if (segLen < 0.8) return;
    const SUB = 4;
    const uTotal = segLen / 2.35;

    for (let s = 0; s < SUB; s++) {
      const t0 = s / SUB;
      const t1 = (s + 1) / SUB;
      const ax = x1 + (x2 - x1) * t0, az = z1 + (z2 - z1) * t0;
      const bx = x1 + (x2 - x1) * t1, bz = z1 + (z2 - z1) * t1;
      const ya = world.getHeight(ax, az) + 0.08;
      const yb = world.getHeight(bx, bz) + 0.08;
      // 杆间顶部柔和下垂弧度（中点自然垂落 0.14m）
      const sagA = Math.sin(t0 * Math.PI) * 0.14;
      const sagB = Math.sin(t1 * Math.PI) * 0.14;

      const v0 = netVertBase;
      netPositions.push(
        ax, ya, az,
        bx, yb, bz,
        ax, ya + NET_H - sagA, az,
        bx, yb + NET_H - sagB, bz
      );
      netNormals.push(inNx, 0.08, inNz, inNx, 0.08, inNz, inNx, 0.08, inNz, inNx, 0.08, inNz);
      netUvs.push(t0 * uTotal, 0, t1 * uTotal, 0, t0 * uTotal, 1, t1 * uTotal, 1);
      netIndices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      netVertBase += 4;
    }

    // 急弯外侧 / 黑道网顶挂醒目红黄三角警示旗
    if (withPennant && segLen > 3.5) {
      const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
      const my = world.getHeight(mx, mz) + NET_H - 0.02;
      const tx = (x2 - x1) / segLen, tz = (z2 - z1) / segLen;
      const halfW = 0.28;
      const col = (Math.round(mx + mz) & 1) ? [0.99, 0.80, 0.12] : [0.96, 0.24, 0.16];
      flagPositions.push(
        mx - tx * halfW, my, mz - tz * halfW,
        mx + tx * halfW, my, mz + tz * halfW,
        mx + inNx * 0.06, my - 0.46, mz + inNz * 0.06
      );
      for (let k = 0; k < 3; k++) flagColors.push(col[0], col[1], col[2]);
    }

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

  // 1. 全 11 条核心精修道分级护栏：高危弯道外侧/黑道/陡坡外缘/岔口段布高透光 B-Net，平缓宽直道改布通透难度色标杆
  for (const tr of featured) {
    const dense = resampleDense(tr.points, 7.2);
    const netOff = tr.halfWidth - 0.6;
    const isBlack = tr.difficulty === 'advanced';
    const isEasyWide = tr.difficulty === 'easy' || tr.id === 'yangguang' || tr.id === 'd15-xiaoyao';

    for (const side of [-1, 1]) {
      const sideName = side === -1 ? 'left' : 'right';
      let prevNetEdge = null;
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

        let isOpen = cumD < 34 || cumD > tr.lengthM - 55;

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
          prevNetEdge = null;
          continue;
        }

        // 计算局部弯道曲率、外侧悬坡落差与是否临近岔口
        const pBack = dense[Math.max(0, i - 3)];
        const pFwd = dense[Math.min(dense.length - 1, i + 3)];
        let d1x = p[0] - pBack[0], d1z = p[2] - pBack[2];
        let d2x = pFwd[0] - p[0], d2z = pFwd[2] - p[2];
        const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1;
        d1x /= l1; d1z /= l1; d2x /= l2; d2z /= l2;
        const turnCross = d1x * d2z - d1z * d2x; // 弯道转向符号
        const isOutsideBend = Math.abs(turnCross) > 0.032 && (turnCross * side < 0);
        const isSharpBend = Math.abs(turnCross) > 0.068;

        const edgeH = world.getHeight(ex, ez);
        const outH = world.getHeight(ex + rx * side * 12, ez + rz * side * 12);
        const isDropOff = (edgeH - outH) > 1.85;
        const slopeDrop = (pPrev[1] - pNext[1]) / Math.max(1, Math.hypot(pNext[0] - pPrev[0], pNext[2] - pPrev[2]));
        const isSteep = slopeDrop > 0.23;

        let nearJunction = false;
        for (const j of junctions) {
          if (j.trailId === tr.id && Math.hypot(ex - j.x, ez - j.z) < 105) {
            nearJunction = true;
            break;
          }
        }

        // 分级策略：黑道/急弯外侧/外侧悬坡/陡坡/临近岔口架完整高透光 B-Net；其余宽缓段改用通透难度色雪道标杆
        const useBNet = isBlack || isOutsideBend || isSharpBend || isDropOff || isSteep || nearJunction || (!isEasyWide && side === 1 && (i % 18 < 9));
        const inNx = -rx * side;
        const inNz = -rz * side;

        if (useBNet) {
          const isHighRisk = isBlack || isSharpBend || isDropOff;
          netPoles.push({ x: ex, y: edgeH, z: ez, isHighRisk });
          if (prevNetEdge) {
            pushNetSpan(prevNetEdge.x, prevNetEdge.z, ex, ez, inNx, inNz, true, isHighRisk && (i % 2 === 0));
          }
          // 急弯外侧顶点配亮橙防撞软垫筒
          if (isHighRisk && i % 6 === 0) {
            impactPads.push({ x: ex + inNx * 0.45, y: edgeH, z: ez + inNz * 0.45 });
          }
          prevNetEdge = { x: ex, z: ez };
        } else {
          prevNetEdge = null;
          // 宽缓直道内侧与新手道：每隔 ~21.6m 立一根难度色柔性雪道标杆（视野开阔不遮挡雪山与林海）
          if (i % 3 === 0) {
            markerPoles.push({
              x: ex,
              y: edgeH,
              z: ez,
              difficulty: tr.isPark ? 'park' : tr.difficulty,
              yaw: Math.atan2(inNx, inNz),
            });
          }
        }
      }
    }
  }

  // 2. 交汇支道入口前 160m 双侧导流网
  for (const br of branches) {
    const brDense = resampleDense(br.points, 8.5);
    const maxPts = Math.min(brDense.length, 20);
    const brOff = br.halfWidth - 0.6;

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
        netPoles.push({ x: ex, y: world.getHeight(ex, ez), z: ez, isHighRisk: false });
        if (prevEdge) pushNetSpan(prevEdge.x, prevEdge.z, ex, ez, inNx, inNz, true, false);
        prevEdge = { x: ex, z: ez };
      }
    }
  }

  // 3. V 型分流防护网 + 亮橙防撞软垫筒（J1–J4 & S-D16），以及 D9 黑道入口警示门架
  const padGroup = new THREE.Group();
  const padBodyMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.62 });
  const padStripeMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const padGeo = new THREE.CylinderGeometry(0.85, 0.95, 2.4, 10);
  const stripeGeo = new THREE.CylinderGeometry(0.92, 0.92, 0.36, 10);

  for (const j of junctions) {
    if (j.isWarningGate) {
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
    pad.castShadow = true;
    const st1 = new THREE.Mesh(stripeGeo, padStripeMat);
    st1.position.set(apexX, apexY + 1.82, apexZ);
    const st2 = new THREE.Mesh(stripeGeo, padStripeMat);
    st2.position.set(apexX, apexY + 0.72, apexZ);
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

      pushNetSpan(wx1, wz1, midX, midZ, outNx, outNz, true, true);
      pushNetSpan(midX, midZ, wx2, wz2, outNx, outNz, true, true);
      netPoles.push({ x: midX, y: world.getHeight(midX, midZ), z: midZ, isHighRisk: true });
      netPoles.push({ x: wx2, y: world.getHeight(wx2, wz2), z: wz2, isHighRisk: true });
    }
  }
  scene.add(padGroup);

  // 急弯外侧实例化亮橙防撞软垫筒（1 Draw Call）
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  if (impactPads.length > 0) {
    const bendPadGeo = new THREE.CylinderGeometry(0.46, 0.52, 2.05, 8);
    bendPadGeo.translate(0, 1.02, 0);
    const bendPadInst = new THREE.InstancedMesh(bendPadGeo, padBodyMat, impactPads.length);
    bendPadInst.castShadow = true;
    bendPadInst.receiveShadow = true;
    impactPads.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bendPadInst.setMatrixAt(idx, dummy.matrix);
    });
    bendPadInst.instanceMatrix.needsUpdate = true;
    bendPadInst.frustumCulled = false;
    scene.add(bendPadInst);
  }

  // 透光受光 B-Net 网格（1 Draw Call）
  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(netPositions, 3));
  netGeo.setAttribute('normal', new THREE.Float32BufferAttribute(netNormals, 3));
  netGeo.setAttribute('uv', new THREE.Float32BufferAttribute(netUvs, 2));
  netGeo.setIndex(netIndices);
  netGeo.computeBoundingSphere();

  const netMesh = new THREE.Mesh(
    netGeo,
    new THREE.MeshStandardMaterial({
      map: createBNetTexture(),
      transparent: true,
      alphaTest: 0.12,
      roughness: 0.72,
      metalness: 0.02,
      emissive: new THREE.Color(0x6b0f18),
      emissiveIntensity: 0.30,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  netMesh.receiveShadow = true;
  scene.add(netMesh);

  // 急弯 / 黑道警示三角旗（1 Draw Call）
  if (flagPositions.length > 0) {
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.Float32BufferAttribute(flagPositions, 3));
    fGeo.setAttribute('color', new THREE.Float32BufferAttribute(flagColors, 3));
    fGeo.computeVertexNormals();
    const fMesh = new THREE.Mesh(
      fGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
    );
    scene.add(fMesh);
  }

  // 真实雪场深灰/红黑相间柔性玻纤立杆 + 亮色安全顶帽（2 Draw Calls，开启实时投影）
  if (netPoles.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.055, 0.068, 2.38, 6);
    poleGeo.translate(0, 1.15, 0);
    const capGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.24, 6);
    capGeo.translate(0, 2.28, 0);

    const poleInst = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58 }), netPoles.length);
    const capInst = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 }), netPoles.length);

    netPoles.forEach((p, idx) => {
      dummy.position.set(p.x, p.y - 0.05, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, p.isHighRisk ? 1.08 : 1.0, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);
      capInst.setMatrixAt(idx, dummy.matrix);

      // 鲜红 / 警白密排柔性细杆 + 醒目亮红/明黄防撞顶帽
      cTmp.setHex(p.isHighRisk && (idx % 2 === 0) ? 0xdc2626 : 0xe11d48);
      poleInst.setColorAt(idx, cTmp);
      cTmp.setHex(p.isHighRisk ? 0xfacc15 : 0xffffff);
      capInst.setColorAt(idx, cTmp);
    });
    poleInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    if (poleInst.instanceColor) poleInst.instanceColor.needsUpdate = true;
    if (capInst.instanceColor) capInst.instanceColor.needsUpdate = true;
    poleInst.castShadow = true;
    capInst.castShadow = true;
    poleInst.frustumCulled = false;
    capInst.frustumCulled = false;
    scene.add(poleInst, capInst);
  }

  // 缓道/宽直道通透难度色雪道标杆 + 顶圆牌（2 Draw Calls，开启实时投影）
  if (markerPoles.length > 0) {
    const mStemGeo = new THREE.CylinderGeometry(0.048, 0.056, 2.45, 6);
    mStemGeo.translate(0, 1.22, 0);
    const mDiscGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.07, 12);
    mDiscGeo.rotateX(Math.PI / 2);
    mDiscGeo.translate(0, 2.28, 0);

    const mStemInst = new THREE.InstancedMesh(mStemGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), markerPoles.length);
    const mDiscInst = new THREE.InstancedMesh(mDiscGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }), markerPoles.length);
    const diffHex = { easy: 0x16a34a, intermediate: 0x2563eb, advanced: 0x1e293b, park: 0x9333ea };

    markerPoles.forEach((p, idx) => {
      dummy.position.set(p.x, p.y - 0.04, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mStemInst.setMatrixAt(idx, dummy.matrix);
      mDiscInst.setMatrixAt(idx, dummy.matrix);

      cTmp.setHex(0xe2e8f0);
      mStemInst.setColorAt(idx, cTmp);
      cTmp.setHex(diffHex[p.difficulty] || 0x2563eb);
      mDiscInst.setColorAt(idx, cTmp);
    });
    mStemInst.instanceMatrix.needsUpdate = true;
    mDiscInst.instanceMatrix.needsUpdate = true;
    if (mStemInst.instanceColor) mStemInst.instanceColor.needsUpdate = true;
    if (mDiscInst.instanceColor) mDiscInst.instanceColor.needsUpdate = true;
    mStemInst.castShadow = true;
    mDiscInst.castShadow = true;
    mStemInst.frustumCulled = false;
    mDiscInst.frustumCulled = false;
    scene.add(mStemInst, mDiscInst);
  }

  // 32m 空间网格哈希碰撞（仅对真实 B-Net 网段生效，标杆段保留柔和道外粉雪阻力）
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

  return {
    netSegmentCount: colliders.length,
    netSegments: colliders,
    poleCount: netPoles.length,
    markerPoleCount: markerPoles.length,
    queryNearbyNets,
  };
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
