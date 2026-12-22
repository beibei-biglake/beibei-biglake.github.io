import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.9 北大湖 3 套天气/时段氛围一键切换系统 + 星光夜场高杆雪道照明阵列
 * - day:     ☀️ 晴天日场（清冽深蓝东北晴空 + 暖阳长影）
 * - morning: 🌅 雾凇晨光（低角度金粉朝霞暖阳 + 冰蓝紫长影 + 柔和晨雾）
 * - night:   🌙 星光夜场（深靛蓝星空穹顶 + 冷调月光 + 星光大道/D14下段/奥体山脚高杆灯阵与暖白雪面光池）
 */

export const ATMOSPHERE_PRESETS = [
  {
    id: 'day',
    label: '☀️ 晴天日场',
    shortLabel: '☀️ 日场',
    sunDir: new THREE.Vector3(0.86, 0.30, -0.38).normalize(),
    sunColor: 0xfff1d6,
    sunIntensity: 2.22,
    hemiSky: 0xcbe6ff,
    hemiGround: 0x4b77ad,
    hemiIntensity: 0.80,
    fillColor: 0x88c0fa,
    fillIntensity: 0.40,
    bgColor: 0x9bcdf5,
    fogColor: 0xd0e6fa,
    fogScale: 1.0,
    exposure: 1.16,
    nightFactor: 0.0,
  },
  {
    id: 'morning',
    label: '🌅 雾凇晨光',
    shortLabel: '🌅 晨光',
    // 超低角度东方朝霞暖阳，拉出超长冰紫蓝雾凇树影与金粉雪脊
    sunDir: new THREE.Vector3(0.95, 0.16, -0.27).normalize(),
    sunColor: 0xffc996,
    sunIntensity: 2.35,
    hemiSky: 0xfbd5df,
    hemiGround: 0x6273a8,
    hemiIntensity: 0.78,
    fillColor: 0x9fb5f0,
    fillIntensity: 0.48,
    bgColor: 0xdab7c6,
    fogColor: 0xf1d4cc,
    fogScale: 1.28,
    exposure: 1.12,
    nightFactor: 0.0,
  },
  {
    id: 'night',
    label: '🌙 星光夜场',
    shortLabel: '🌙 夜场',
    // 高位冷调银蓝月光 + 高杆球场级雪道照明暖白光池
    sunDir: new THREE.Vector3(-0.42, 0.56, 0.71).normalize(),
    sunColor: 0x8ab8f2,
    sunIntensity: 0.54,
    hemiSky: 0x1d3560,
    hemiGround: 0x0c172b,
    hemiIntensity: 0.52,
    fillColor: 0x2b4b80,
    fillIntensity: 0.24,
    bgColor: 0x071226,
    fogColor: 0x0b1830,
    fogScale: 1.38,
    exposure: 1.06,
    nightFactor: 1.0,
  },
];

function createSkyTexture(modeId, sunDir) {
  const W = 2048, H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 0, H);
  if (modeId === 'morning') {
    g.addColorStop(0.0, '#13285c');
    g.addColorStop(0.20, '#36508b');
    g.addColorStop(0.35, '#8e779c');
    g.addColorStop(0.44, '#e4a79e');
    g.addColorStop(0.49, '#fbd6b3');
    g.addColorStop(0.54, '#f5dfd5');
    g.addColorStop(1.0, '#d8d7e4');
  } else if (modeId === 'night') {
    g.addColorStop(0.0, '#020612');
    g.addColorStop(0.22, '#061229');
    g.addColorStop(0.40, '#0d2246');
    g.addColorStop(0.49, '#16325c');
    g.addColorStop(0.56, '#0d1e3b');
    g.addColorStop(1.0, '#071226');
  } else {
    g.addColorStop(0.0, '#072c69');
    g.addColorStop(0.20, '#1655ad');
    g.addColorStop(0.37, '#4692de');
    g.addColorStop(0.465, '#a8d3f3');
    g.addColorStop(0.505, '#e8efe9');
    g.addColorStop(0.555, '#f2efe8');
    g.addColorStop(1.0, '#dde7f0');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const az = Math.atan2(sunDir.z, sunDir.x);
  const el = Math.asin(Math.max(-1, Math.min(1, sunDir.y)));
  const sx = (((az / (Math.PI * 2)) + 1.5) % 1) * W;
  const sy = (0.5 - el / Math.PI) * H;

  if (modeId === 'night') {
    // 清晰璀璨冬季星空 + 柔和淡银银河斜带 + 清冷银白圆月光晕
    let seed = 8821;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

    // 淡银银河带
    ctx.save();
    ctx.translate(W * 0.5, H * 0.24);
    ctx.rotate(-0.24);
    const mw = ctx.createLinearGradient(0, -110, 0, 110);
    mw.addColorStop(0, 'rgba(130,175,245,0)');
    mw.addColorStop(0.5, 'rgba(165,205,255,0.11)');
    mw.addColorStop(1, 'rgba(130,175,245,0)');
    ctx.fillStyle = mw;
    ctx.fillRect(-W * 0.65, -110, W * 1.3, 220);
    ctx.restore();

    // 夜空纹理底图保留极淡银河微光（清澈星点改由独立屏幕像素级 Points 渲染，彻底告别放大后发糊的大圆点！）
    for (let i = 0; i < 420; i++) {
      const x = rnd() * W;
      const y = rnd() * H * 0.46;
      const alpha = (0.12 + rnd() * 0.28) * Math.min(1, (0.47 - y / H) * 7.5);
      ctx.fillStyle = `rgba(210, 232, 255, ${alpha.toFixed(2)})`;
      ctx.fillRect(x, y, 1, 1);
    }

    // 月亮与冷蓝冰晕
    const mg = ctx.createRadialGradient(sx, sy, 6, sx, sy, 150);
    mg.addColorStop(0.0, 'rgba(245, 251, 255, 0.96)');
    mg.addColorStop(0.10, 'rgba(195, 225, 255, 0.52)');
    mg.addColorStop(0.36, 'rgba(110, 165, 235, 0.14)');
    mg.addColorStop(1.0, 'rgba(90, 145, 220, 0)');
    ctx.fillStyle = mg;
    ctx.fillRect(0, 0, W, H);

    // 远方雪场山脚灯火微晕
    const baseGlow = ctx.createLinearGradient(0, H * 0.44, 0, H * 0.52);
    baseGlow.addColorStop(0, 'rgba(255, 200, 130, 0)');
    baseGlow.addColorStop(0.75, 'rgba(255, 196, 128, 0.14)');
    baseGlow.addColorStop(1, 'rgba(255, 196, 128, 0)');
    ctx.fillStyle = baseGlow;
    ctx.fillRect(0, H * 0.44, W, H * 0.08);
  } else {
    // 日场 / 晨光：地平线柔晕 + FBM 域扭曲拉丝卷云
    const horizGlow = ctx.createRadialGradient(sx, H * 0.492, 20, sx, H * 0.492, W * (modeId === 'morning' ? 0.42 : 0.34));
    if (modeId === 'morning') {
      horizGlow.addColorStop(0.0, 'rgba(255, 212, 158, 0.78)');
      horizGlow.addColorStop(0.42, 'rgba(255, 174, 148, 0.34)');
      horizGlow.addColorStop(1.0, 'rgba(255, 168, 155, 0.0)');
    } else {
      horizGlow.addColorStop(0.0, 'rgba(255, 248, 232, 0.52)');
      horizGlow.addColorStop(0.45, 'rgba(255, 245, 224, 0.18)');
      horizGlow.addColorStop(1.0, 'rgba(255, 245, 224, 0.0)');
    }
    ctx.fillStyle = horizGlow;
    ctx.fillRect(0, 0, W, H);

    const hash2 = (ix, iy, p) => {
      const wx = ((ix % p) + p) % p;
      const h = Math.sin(wx * 127.1 + iy * 311.7) * 43758.5453123;
      return h - Math.floor(h);
    };
    const vnoise = (x, y, period) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = hash2(ix, iy, period);
      const b = hash2(ix + 1, iy, period);
      const c0 = hash2(ix, iy + 1, period);
      const d = hash2(ix + 1, iy + 1, period);
      return (a + (b - a) * ux) * (1 - uy) + (c0 + (d - c0) * ux) * uy;
    };
    const fbmCirrus = (u, v) => {
      let val = 0, amp = 0.52;
      let fx = u * 8, fy = v * 28, p = 8;
      for (let oct = 0; oct < 4; oct++) {
        const warp = vnoise(fx * 0.7 + 3.1, fy * 0.5, p) * 1.1;
        val += vnoise(fx + warp, fy, p) * amp;
        fx *= 2; fy *= 2.15; p *= 2; amp *= 0.5;
      }
      return val;
    };

    const yMin = Math.floor(H * 0.32);
    const yMax = Math.floor(H * 0.495);
    const img = ctx.getImageData(0, yMin, W, yMax - yMin);
    const px = img.data;
    const cloudR = modeId === 'morning' ? 255 : 253;
    const cloudG = modeId === 'morning' ? 220 : 254;
    const cloudB = modeId === 'morning' ? 202 : 255;

    for (let row = 0; row < yMax - yMin; row++) {
      const vNorm = (yMin + row) / H;
      const topFade = Math.min(1, Math.max(0, (vNorm - 0.32) / 0.06));
      const botFade = Math.min(1, Math.max(0, (0.495 - vNorm) / 0.032));
      const bandMask = topFade * topFade * botFade;
      if (bandMask <= 0.002) continue;
      for (let col = 0; col < W; col++) {
        const u = col / W;
        const n = fbmCirrus(u, vNorm);
        const wisps = Math.max(0, (n - 0.49) / 0.36);
        const alpha = Math.min(0.72, wisps * wisps * 0.88 * bandMask);
        if (alpha <= 0.004) continue;
        const idx = (row * W + col) * 4;
        px[idx] = Math.round(px[idx] * (1 - alpha) + cloudR * alpha);
        px[idx + 1] = Math.round(px[idx + 1] * (1 - alpha) + cloudG * alpha);
        px[idx + 2] = Math.round(px[idx + 2] * (1 - alpha) + cloudB * alpha);
      }
    }
    ctx.putImageData(img, 0, yMin);

    const sg = ctx.createRadialGradient(sx, sy, 8, sx, sy, modeId === 'morning' ? 260 : 220);
    if (modeId === 'morning') {
      sg.addColorStop(0.0, 'rgba(255, 245, 224, 0.96)');
      sg.addColorStop(0.18, 'rgba(255, 204, 150, 0.62)');
      sg.addColorStop(0.52, 'rgba(255, 165, 130, 0.18)');
      sg.addColorStop(1.0, 'rgba(255, 160, 120, 0)');
    } else {
      sg.addColorStop(0.0, 'rgba(255,253,242,0.92)');
      sg.addColorStop(0.16, 'rgba(255,246,222,0.48)');
      sg.addColorStop(0.50, 'rgba(255,238,200,0.14)');
      sg.addColorStop(1.0, 'rgba(255,238,200,0)');
    }
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGlowSpriteTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 248, 226, 0.95)');
  g.addColorStop(0.28, 'rgba(255, 232, 185, 0.55)');
  g.addColorStop(0.65, 'rgba(255, 214, 150, 0.16)');
  g.addColorStop(1.0, 'rgba(255, 200, 130, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSnowLightPoolTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  g.addColorStop(0.0, 'rgba(255, 242, 214, 0.44)');
  g.addColorStop(0.40, 'rgba(255, 232, 192, 0.24)');
  g.addColorStop(0.75, 'rgba(220, 224, 245, 0.07)');
  g.addColorStop(1.0, 'rgba(180, 200, 240, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 沿星光大道全线 + D14 下段 + 奥体山脚广场架设夜场高杆照明灯塔阵
 * - 优先使用 Blender `prop-floodlight.glb`（识别材质 `Floodlight_Lamp` 夜场自发光点亮）
 * - 自动在夜场开启灯头光晕、暖白雪面光池贴片以及 3 盏动态跟随最近灯杆的真实 PointLight
 */
export function buildNightFloodlightSystem(scene, world, modelSlots = null) {
  const group = new THREE.Group();
  const nightFxGroup = new THREE.Group();
  nightFxGroup.visible = false;
  group.add(nightFxGroup);

  const poles = [];
  const addTrailLights = (trailId, spacingM, startFrac = 0.02, endFrac = 0.98) => {
    const tr = world.trails.find((t) => t.id === trailId);
    if (!tr || !tr.points || tr.points.length < 4) return;
    const pts = tr.points;
    let total = 0;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
      cum.push(total);
    }
    const minD = total * startFrac;
    const maxD = total * endFrac;
    let nextD = minD + 18;
    let sideToggle = 1;

    for (let i = 1; i < pts.length; i++) {
      if (cum[i] < nextD) continue;
      if (cum[i] > maxD) break;
      const a = pts[i - 1], b = pts[i];
      let dx = b[0] - a[0], dz = b[2] - a[2];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const rx = -dz, rz = dx;
      const hw = Math.min(28, (tr.halfWidth || 20) + 2.4);
      const px = b[0] + rx * sideToggle * hw;
      const pz = b[2] + rz * sideToggle * hw;
      const py = world.getHeight(px, pz);
      // 灯臂朝向雪道中心（+Z 为灯头指向）
      const aimX = -rx * sideToggle;
      const aimZ = -rz * sideToggle;
      const yaw = Math.atan2(aimX, aimZ);
      const poolX = b[0] + rx * sideToggle * (hw * 0.25);
      const poolZ = b[2] + rz * sideToggle * (hw * 0.25);
      poles.push({
        x: px, y: py, z: pz, yaw,
        lampX: px + aimX * 1.4, lampY: py + 10.6, lampZ: pz + aimZ * 1.4,
        poolX, poolY: world.getHeight(poolX, poolZ) + 0.35, poolZ,
        poolRadius: Math.min(34, hw * 1.35),
      });
      sideToggle = -sideToggle;
      nextD = cum[i] + spacingM;
    }
  };

  // 星光大道全线 + D14 全线（下段更密、上段关键区点亮）+ 奥体地形公园
  addTrailLights('xingguang', 64, 0.01, 0.99);
  addTrailLights('d14-qingyun', 78, 0.02, 0.99);
  addTrailLights('yangguang', 88, 0.15, 0.95);
  addTrailLights('zone-park', 62, 0.05, 0.95);

  const lampMaterials = [];
  const dummy = new THREE.Object3D();

  if (poles.length > 0) {
    if (modelSlots?.propFloodlightParts?.length) {
      for (const part of modelSlots.propFloodlightParts) {
        const mat = part.material ? part.material.clone() : new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
        if (mat.name === 'Floodlight_Lamp' || /lamp|bulb|emissive/i.test(mat.name || '')) {
          lampMaterials.push(mat);
        }
        if (part.geometry?.attributes?.color) {
          mat.vertexColors = true;
          mat.color?.setHex(0xffffff);
        }
        const inst = new THREE.InstancedMesh(part.geometry, mat, poles.length);
        inst.castShadow = false;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        poles.forEach((p, idx) => {
          dummy.position.set(p.x, p.y - 0.12, p.z);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        group.add(inst);
      }
    } else {
      // 轻量化高杆雪场照明灯塔兜底（镀锌灰钢杆 + 混凝土防撞基座 + 斜向 4 联 LED 灯头，仅 3 Draw Calls）
      const baseGeo = new THREE.CylinderGeometry(0.42, 0.56, 1.3, 6);
      baseGeo.translate(0, 0.65, 0);
      const poleGeo = new THREE.CylinderGeometry(0.11, 0.21, 10.6, 6);
      poleGeo.translate(0, 5.4, 0);
      const armGeo = new THREE.BoxGeometry(2.4, 0.22, 0.36);
      armGeo.translate(0, 10.75, 0.55);
      const lampGeo = new THREE.BoxGeometry(2.2, 0.42, 0.24);
      lampGeo.rotateX(0.42);
      lampGeo.translate(0, 10.65, 0.85);

      const baseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.52, metalness: 0.55 });
      const lampMat = new THREE.MeshStandardMaterial({
        name: 'Floodlight_Lamp',
        color: 0xe2e8f0,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
        roughness: 0.25,
      });
      lampMaterials.push(lampMat);

      const baseInst = new THREE.InstancedMesh(baseGeo, baseMat, poles.length);
      const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, poles.length);
      const armInst = new THREE.InstancedMesh(armGeo, poleMat, poles.length);
      const lampInst = new THREE.InstancedMesh(lampGeo, lampMat, poles.length);
      [baseInst, poleInst, armInst, lampInst].forEach((m) => { m.frustumCulled = false; });

      poles.forEach((p, idx) => {
        dummy.position.set(p.x, p.y - 0.12, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        baseInst.setMatrixAt(idx, dummy.matrix);
        poleInst.setMatrixAt(idx, dummy.matrix);
        armInst.setMatrixAt(idx, dummy.matrix);
        lampInst.setMatrixAt(idx, dummy.matrix);
      });
      [baseInst, poleInst, armInst, lampInst].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        group.add(m);
      });
    }

    // 夜场专属：柔和暖白雪面照明光池（单 Draw Call InstancedMesh）+ 高杆灯头星芒光晕（Points 单 Draw Call）
    const poolGeo = new THREE.PlaneGeometry(1, 1);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: createSnowLightPoolTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, poles.length);
    poolInst.frustumCulled = false;
    const upVec = new THREE.Vector3(0, 1, 0);
    const nTmp = new THREE.Vector3();
    const qTmp = new THREE.Quaternion();
    poles.forEach((p, idx) => {
      world.getNormal(p.poolX, p.poolZ, nTmp);
      qTmp.setFromUnitVectors(upVec, nTmp);
      dummy.position.set(p.poolX, p.poolY, p.poolZ);
      dummy.quaternion.copy(qTmp);
      dummy.scale.set(p.poolRadius * 1.9, 1, p.poolRadius * 1.9);
      dummy.updateMatrix();
      poolInst.setMatrixAt(idx, dummy.matrix);
    });
    poolInst.instanceMatrix.needsUpdate = true;
    nightFxGroup.add(poolInst);

    const haloPositions = new Float32Array(poles.length * 3);
    poles.forEach((p, idx) => {
      haloPositions[idx * 3] = p.lampX;
      haloPositions[idx * 3 + 1] = p.lampY;
      haloPositions[idx * 3 + 2] = p.lampZ;
    });
    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.BufferAttribute(haloPositions, 3));
    const haloPts = new THREE.Points(
      haloGeo,
      new THREE.PointsMaterial({
        map: createGlowSpriteTexture(),
        size: 7.5,
        sizeAttenuation: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.92,
      })
    );
    haloPts.frustumCulled = false;
    nightFxGroup.add(haloPts);
  }

  // 2 盏动态真实暖白 PointLight（始终保持 visible=true，仅在日/夜切 intensity 0↔28，彻底消除切夜场时的着色器重编译卡顿！）
  const activePointLights = [];
  for (let i = 0; i < 2; i++) {
    const pl = new THREE.PointLight(0xffebd0, 0, 96, 1.35);
    pl.visible = true;
    group.add(pl);
    activePointLights.push(pl);
  }

  scene.add(group);

  return {
    poleCount: poles.length,
    nearLight: 0,
    setNightEnabled(isNight) {
      nightFxGroup.visible = isNight;
      this.nearLight = 0;
      for (const m of lampMaterials) {
        if (m.emissive) {
          m.emissive.setHex(isNight ? 0xfff0cc : 0x000000);
          m.emissiveIntensity = isNight ? 2.8 : 0.0;
        }
      }
      for (const pl of activePointLights) {
        pl.intensity = isNight ? 28.0 : 0.0;
      }
    },
    updateNearestLights(px, pz) {
      if (!nightFxGroup.visible || poles.length === 0) return;
      // 选距离玩家最近的 2 根灯塔挂载实时暖白点光源
      let b0 = -1, b1 = -1;
      let d0 = Infinity, d1 = Infinity;
      for (let i = 0; i < poles.length; i++) {
        const dx = poles[i].lampX - px;
        const dz = poles[i].lampZ - pz;
        const d2v = dx * dx + dz * dz;
        if (d2v < d0) { d1 = d0; b1 = b0; d0 = d2v; b0 = i; }
        else if (d2v < d1) { d1 = d2v; b1 = i; }
      }
      this.nearLight = 1 - THREE.MathUtils.smoothstep(Math.sqrt(d0), 6, 29);
      const chosen = [b0, b1];
      for (let k = 0; k < activePointLights.length; k++) {
        const idx = chosen[k];
        if (idx >= 0) {
          const p = poles[idx];
          activePointLights[k].position.set(p.lampX, p.lampY - 0.6, p.lampZ);
          activePointLights[k].intensity = d0 < 120 * 120 ? 32.0 : 20.0;
        }
      }
    },
  };
}

function createCrispStarfield() {
  // 清澈精致夜空星点层（sizeAttenuation=false 像素级细星，带冷蓝/暖金微色差与自然明暗错落，仅 1 Draw Call）
  const STAR_COUNT = 1150;
  const pos = new Float32Array(STAR_COUNT * 3);
  const col = new Float32Array(STAR_COUNT * 3);
  let seed = 4099;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

  for (let i = 0; i < STAR_COUNT; i++) {
    const theta = rnd() * Math.PI * 2;
    // 仰角 4° ~ 82° 均匀散布上半天穹
    const elev = 0.07 + Math.pow(rnd(), 0.78) * 1.32;
    const R = 21000;
    pos[i * 3] = Math.cos(elev) * Math.cos(theta) * R;
    pos[i * 3 + 1] = Math.sin(elev) * R;
    pos[i * 3 + 2] = Math.cos(elev) * Math.sin(theta) * R;

    const mag = 0.34 + Math.pow(rnd(), 1.8) * 0.66;
    const tint = rnd();
    const r = (tint < 0.22 ? 1.0 : tint > 0.75 ? 0.80 : 0.94) * mag;
    const g = (tint < 0.22 ? 0.91 : tint > 0.75 ? 0.90 : 0.97) * mag;
    const b = (tint < 0.22 ? 0.78 : 1.0) * mag;
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(8, 8, 0.5, 8, 8, 7.5);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.38, 'rgba(240,248,255,0.75)');
  g.addColorStop(1.0, 'rgba(200,225,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 16);

  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(c),
      vertexColors: true,
      size: 2.1,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      fog: false,
    })
  );
  pts.frustumCulled = false;
  pts.visible = false;
  return pts;
}

export class AtmosphereController {
  constructor({ scene, renderer, sunLight, hemiLight, fillLight, sunDirRef, getBaseFogDensity }) {
    this.scene = scene;
    this.renderer = renderer;
    this.sunLight = sunLight;
    this.hemiLight = hemiLight;
    this.fillLight = fillLight;
    this.sunDirRef = sunDirRef;
    this.getBaseFogDensity = getBaseFogDensity;
    this.floodlights = null;
    this.skyTextures = new Map();
    this.currentIdx = 0;

    // 构建可热替换贴图的 360° 天空穹顶 + 精致夜空细星点层
    const initPreset = ATMOSPHERE_PRESETS[0];
    const initTex = createSkyTexture(initPreset.id, initPreset.sunDir);
    this.skyTextures.set(initPreset.id, initTex);
    this.skyMat = new THREE.MeshBasicMaterial({ map: initTex, side: THREE.BackSide, fog: false, depthWrite: false });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(23500, 40, 26), this.skyMat);
    this.starfield = createCrispStarfield();
    scene.add(this.skyMesh, this.starfield);
  }

  attachFloodlights(floodlightSys) {
    this.floodlights = floodlightSys;
    this.floodlights?.setNightEnabled(this.getCurrent().id === 'night');
  }

  getCurrent() {
    return ATMOSPHERE_PRESETS[this.currentIdx];
  }

  setMode(modeId) {
    const idx = ATMOSPHERE_PRESETS.findIndex((p) => p.id === modeId);
    if (idx < 0) return this.getCurrent();
    return this.applyIndex(idx);
  }

  cycle() {
    return this.applyIndex((this.currentIdx + 1) % ATMOSPHERE_PRESETS.length);
  }

  applyIndex(idx) {
    this.currentIdx = (idx + ATMOSPHERE_PRESETS.length) % ATMOSPHERE_PRESETS.length;
    const p = ATMOSPHERE_PRESETS[this.currentIdx];

    if (!this.skyTextures.has(p.id)) {
      this.skyTextures.set(p.id, createSkyTexture(p.id, p.sunDir));
    }
    this.skyMat.map = this.skyTextures.get(p.id);
    this.skyMat.needsUpdate = true;

    this.sunDirRef.copy(p.sunDir);
    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.fillLight.color.setHex(p.fillColor);
    this.fillLight.intensity = p.fillIntensity;

    this.scene.background.setHex(p.bgColor);
    this.scene.fog.color.setHex(p.fogColor);
    this.scene.fog.density = this.getBaseFogDensity() * p.fogScale;
    this.renderer.toneMappingExposure = p.exposure;
    if (this.starfield) this.starfield.visible = p.id === 'night';

    this.floodlights?.setNightEnabled(p.id === 'night');
    return p;
  }

  syncFogDensity() {
    const p = this.getCurrent();
    this.scene.fog.density = this.getBaseFogDensity() * p.fogScale;
  }
}
