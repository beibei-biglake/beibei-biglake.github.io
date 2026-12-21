import * as THREE from '../vendor/three.module.min.js';
import { RiderRigController } from './rider-rig.js';

/**
 * V0.7 19骨骼物理实时动作滑手 + 贴地双缘凹槽雪痕 + 软云雾双层雪浪粒子 + 压低电影追尾机位 + 程序化雪声风声
 */

export class RiderVisuals {
  constructor(scene, modelSlots = null) {
    this.root = new THREE.Group();
    this.leanGroup = new THREE.Group();
    this.root.add(this.leanGroup);
    this.hasCustomSnowboard = Boolean(modelSlots?.riderSnowboard);
    this.hasCustomSki = Boolean(modelSlots?.riderSki);

    // 脚下极柔和接触暗影（与 2048 实时软阴影叠合增强脚底接地感）
    const shGeo = new THREE.CircleGeometry(0.95, 16);
    shGeo.rotateX(-Math.PI / 2);
    this.blobShadow = new THREE.Mesh(
      shGeo,
      new THREE.MeshBasicMaterial({ color: 0x1e3a5f, transparent: true, opacity: 0.14, depthWrite: false })
    );
    this.blobShadow.position.y = 0.06;
    scene.add(this.blobShadow);

    this.customSnowboardGroup = new THREE.Group();
    this.customSkiGroup = new THREE.Group();
    this.snowboardRig = null;
    this.skiRig = null;
    if (this.hasCustomSnowboard) {
      this.customSnowboardGroup.add(modelSlots.riderSnowboard);
      this.snowboardRig = new RiderRigController(modelSlots.riderSnowboard, 'rider-snowboard', modelSlots.rigSpec);
    }
    if (this.hasCustomSki) {
      this.customSkiGroup.add(modelSlots.riderSki);
      this.skiRig = new RiderRigController(modelSlots.riderSki, 'rider-ski', modelSlots.rigSpec);
    }
    this.leanGroup.add(this.customSnowboardGroup, this.customSkiGroup);

    // V0.4 升级版关节屈膝风格化低模滑手（珊瑚红连帽雪服 + 护目镜 + 屈膝双腿 + 张臂平衡 + 双色涂装单板）
    this.bodyGroup = new THREE.Group();
    this.leanGroup.add(this.bodyGroup);

    const jacketMat = new THREE.MeshStandardMaterial({ color: 0xf05445, roughness: 0.65 }); // 标杆珊瑚红雪服
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x263140, roughness: 0.78 });  // 深灰雪裤
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.32 });
    const goggleMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.15, metalness: 0.6 });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

    // 屈膝双腿（大腿 + 小腿 + 雪靴）
    const thighGeo = new THREE.CapsuleGeometry(0.11, 0.34, 4, 8);
    const shinGeo = new THREE.CapsuleGeometry(0.095, 0.34, 4, 8);
    const makeLeg = (xOff) => {
      const leg = new THREE.Group();
      leg.position.set(xOff, 0.88, 0);
      const thigh = new THREE.Mesh(thighGeo, pantsMat);
      thigh.position.set(0, -0.18, 0.09); thigh.rotation.x = -0.38;
      const shin = new THREE.Mesh(shinGeo, pantsMat);
      shin.position.set(0, -0.52, 0.04); shin.rotation.x = 0.28;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.30), bootMat);
      boot.position.set(0, -0.74, 0.07);
      thigh.castShadow = shin.castShadow = boot.castShadow = true;
      leg.add(thigh, shin, boot);
      return leg;
    };
    this.legL = makeLeg(-0.19);
    this.legR = makeLeg(0.19);

    // 前倾躯干 + 连帽 + 背包 + 头盔护目镜
    this.upperGroup = new THREE.Group();
    this.upperGroup.position.set(0, 0.86, 0);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.44, 5, 10), jacketMat);
    torso.position.set(0, 0.32, 0.03);
    torso.scale.set(1.18, 1.0, 0.82);
    torso.rotation.x = 0.18;
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), jacketMat);
    hood.position.set(0, 0.62, -0.10);
    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 0.18), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 }));
    backpack.position.set(0, 0.36, -0.22);
    backpack.rotation.x = 0.18;

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), helmetMat);
    head.position.set(0, 0.82, 0.08);
    const helmetStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.38), jacketMat);
    helmetStripe.position.set(0, 0.94, 0.06);
    const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.14), goggleMat);
    goggles.position.set(0, 0.82, 0.24);

    // 动态平衡双臂（大弯时向外伸展平衡）
    const armGeo = new THREE.CapsuleGeometry(0.08, 0.48, 4, 8);
    this.armL = new THREE.Group();
    this.armL.position.set(-0.32, 0.56, 0.02);
    const armLMesh = new THREE.Mesh(armGeo, jacketMat);
    armLMesh.position.set(-0.14, -0.20, 0.08); armLMesh.rotation.z = -0.62; armLMesh.rotation.x = -0.28;
    const gloveL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), gloveMat);
    gloveL.position.set(-0.32, -0.40, 0.18);
    armLMesh.castShadow = gloveL.castShadow = true;
    this.armL.add(armLMesh, gloveL);

    this.armR = new THREE.Group();
    this.armR.position.set(0.32, 0.56, 0.02);
    const armRMesh = new THREE.Mesh(armGeo, jacketMat);
    armRMesh.position.set(0.14, -0.20, 0.08); armRMesh.rotation.z = 0.62; armRMesh.rotation.x = -0.28;
    const gloveR = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), gloveMat);
    gloveR.position.set(0.32, -0.40, 0.18);
    armRMesh.castShadow = gloveR.castShadow = true;
    this.armR.add(armRMesh, gloveR);

    [torso, hood, backpack, head, goggles].forEach((m) => { m.castShadow = true; m.receiveShadow = true; });
    this.upperGroup.add(torso, hood, backpack, head, helmetStripe, goggles, this.armL, this.armR);
    this.bodyGroup.add(this.legL, this.legR, this.upperGroup);

    // 双色涂装单板（青绿+珊瑚红）
    const boardCanvas = document.createElement('canvas');
    boardCanvas.width = 128; boardCanvas.height = 512;
    const bctx = boardCanvas.getContext('2d');
    const bg = bctx.createLinearGradient(0, 0, 128, 512);
    bg.addColorStop(0, '#14b8a6'); bg.addColorStop(0.5, '#0ea5e9'); bg.addColorStop(1, '#f05445');
    bctx.fillStyle = bg; bctx.fillRect(0, 0, 128, 512);
    bctx.fillStyle = 'rgba(255,255,255,0.28)';
    bctx.beginPath(); bctx.moveTo(0, 140); bctx.lineTo(128, 220); bctx.lineTo(128, 310); bctx.lineTo(0, 230); bctx.fill();
    this.snowboardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.06, 1.98),
      new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(boardCanvas), roughness: 0.28, metalness: 0.15 })
    );
    this.snowboardMesh.position.y = 0.08;
    this.snowboardMesh.castShadow = true;
    this.leanGroup.add(this.snowboardMesh);

    // 双板 + 滑雪杖
    this.skiGroup = new THREE.Group();
    const skiMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.3, metalness: 0.2 });
    const skiL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 2.08), skiMat);
    skiL.position.set(-0.24, 0.08, 0); skiL.castShadow = true;
    const skiR = skiL.clone(); skiR.position.x = 0.24;
    this.skiGroup.add(skiL, skiR);
    this.skiGroup.visible = false;
    this.leanGroup.add(this.skiGroup);

    scene.add(this.root);
    this.currentBoard = 'snowboard';
    this.setBoardType('snowboard');
  }

  setBoardType(type) {
    this.currentBoard = type;
    const useCustom = type === 'snowboard' ? this.hasCustomSnowboard : this.hasCustomSki;
    this.customSnowboardGroup.visible = type === 'snowboard' && this.hasCustomSnowboard;
    this.customSkiGroup.visible = type === 'ski' && this.hasCustomSki;
    this.bodyGroup.visible = !useCustom;
    this.snowboardMesh.visible = !useCustom && type === 'snowboard';
    this.skiGroup.visible = !useCustom && type === 'ski';
    this.bodyGroup.rotation.y = type === 'snowboard' ? -0.78 : 0;
  }

  snapRig(phys) {
    if (this.snowboardRig?.ready) this.snowboardRig.snapFromPhysics(phys);
    if (this.skiRig?.ready) this.skiRig.snapFromPhysics(phys);
  }

  getRigInfo() {
    const activeRig = this.currentBoard === 'ski' ? this.skiRig : this.snowboardRig;
    return {
      rigActive: Boolean(activeRig?.ready),
      boneCount: activeRig ? Object.keys(activeRig.bones).length : 0,
      footLockActive: Boolean(activeRig?.applyFootLock),
      smLean: activeRig ? +activeRig.smLean.toFixed(2) : 0,
      smTuck: activeRig ? +activeRig.smTuck.toFixed(2) : 0,
      smBrake: activeRig ? +activeRig.smBrake.toFixed(2) : 0,
      landSquash: activeRig ? +activeRig.landSquash.toFixed(2) : 0,
    };
  }

  update(phys, world, dt = 1 / 60) {
    this.root.position.set(phys.pos.x, phys.pos.y + 0.27, phys.pos.z);
    // 搓雪横板刹停时略微偏转板身，增强雪板切雪手感
    const skidYaw = (phys.brakeAmount || 0) * (phys.leanAngle >= 0 ? 0.36 : -0.36);
    this.root.rotation.y = phys.heading + phys.airSpinAngle + skidYaw;

    const activeRig = this.currentBoard === 'ski' ? this.skiRig : this.snowboardRig;
    if (activeRig?.ready) {
      // 绑骨精模：由 19 根骨骼驱动真实屈膝/扭转/抱团/张臂动作，根节点仅施加真实雪板立刃倾角
      this.leanGroup.rotation.z = phys.leanAngle * 0.62;
      this.leanGroup.rotation.x = phys.grounded ? 0 : (phys.isGrabbing ? 0.14 : -0.10);
      if (phys.crashTimer > 0) this.leanGroup.rotation.z = 1.05;
      activeRig.update(dt, phys);
    } else {
      // 降级占位低模动作
      this.leanGroup.rotation.z = phys.leanAngle * 1.15;
      this.leanGroup.rotation.x = phys.grounded ? phys.tuckAmount * 0.32 : phys.isGrabbing ? 0.56 : -0.18;
      this.bodyGroup.position.y = phys.isGrabbing ? -0.34 : -phys.tuckAmount * 0.22 - Math.abs(phys.leanAngle) * 0.14;
      if (this.upperGroup) {
        this.upperGroup.rotation.x = 0.15 + phys.tuckAmount * 0.42 + Math.abs(phys.leanAngle) * 0.22;
        this.armL.rotation.z = phys.leanAngle * 0.75;
        this.armR.rotation.z = phys.leanAngle * 0.75;
      }
      if (phys.crashTimer > 0) this.leanGroup.rotation.z = 1.15;
    }

    const gy = world.getHeight(phys.pos.x, phys.pos.z);
    const airH = Math.max(0, phys.pos.y - gy);
    this.blobShadow.position.set(phys.pos.x, gy + 0.29, phys.pos.z);
    const s = Math.max(0.4, 1.0 - airH * 0.08);
    this.blobShadow.scale.set(s, s, s);
  }
}

/**
 * V0.8 立体深压双缘凹槽雪痕（明快受光雪脊 + 鲜明冰蓝凹槽阴影，拉近概念图压刃雪轨质感）
 */
function createGrooveTexture() {
  const w = 128, h = 64;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0.0, 'rgba(255,255,255,0)');
  g.addColorStop(0.12, 'rgba(255,255,255,0.68)'); // 受光压起雪脊高光
  g.addColorStop(0.26, 'rgba(90,144,202,0.84)');  // 左压刃深冰蓝凹槽影
  g.addColorStop(0.50, 'rgba(134,178,224,0.48)'); // 凹槽内底冷雪影
  g.addColorStop(0.74, 'rgba(84,138,198,0.86)');  // 右压刃深冰蓝凹槽影
  g.addColorStop(0.88, 'rgba(255,255,255,0.68)'); // 右受光雪脊高光
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class TrailRibbon {
  constructor(scene, maxSegments = 360) {
    this.maxSegments = maxSegments;
    this.lastPos = new THREE.Vector3(1e9, 0, 1e9);
    this.lastBoard = 'snowboard';
    const grooveTex = createGrooveTexture();

    const makeTrackMesh = () => {
      const verts = new Float32Array((maxSegments + 1) * 2 * 3);
      const uvs = new Float32Array((maxSegments + 1) * 2 * 2);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      const idx = [];
      for (let i = 0; i < maxSegments; i++) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
      geo.setIndex(idx);
      geo.setDrawRange(0, 0);
      const mat = new THREE.MeshBasicMaterial({
        map: grooveTex,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { mesh, points: [], vCursor: 0 };
    };

    this.trackA = makeTrackMesh();
    this.trackB = makeTrackMesh();
  }

  clear() {
    this.trackA.points.length = 0;
    this.trackB.points.length = 0;
    this.lastPos.set(1e9, 0, 1e9);
    this.trackA.mesh.geometry.setDrawRange(0, 0);
    this.trackB.mesh.geometry.setDrawRange(0, 0);
  }

  _pushTrackPoint(track, lx, y, lz, rx, rz, stepDist) {
    track.vCursor += stepDist * 0.4;
    track.points.push([lx, y, lz, rx, y, rz, track.vCursor]);
    if (track.points.length > this.maxSegments + 1) track.points.shift();
    const posArr = track.mesh.geometry.attributes.position.array;
    const uvArr = track.mesh.geometry.attributes.uv.array;
    for (let i = 0; i < track.points.length; i++) {
      const p = track.points[i];
      const o = i * 6;
      posArr[o] = p[0]; posArr[o + 1] = p[1]; posArr[o + 2] = p[2];
      posArr[o + 3] = p[3]; posArr[o + 4] = p[4]; posArr[o + 5] = p[5];
      const uo = i * 4;
      uvArr[uo] = 0; uvArr[uo + 1] = p[6];
      uvArr[uo + 2] = 1; uvArr[uo + 3] = p[6];
    }
    track.mesh.geometry.attributes.position.needsUpdate = true;
    track.mesh.geometry.attributes.uv.needsUpdate = true;
    track.mesh.geometry.setDrawRange(0, Math.max(0, track.points.length - 1) * 6);
  }

  update(phys) {
    if (!phys.grounded || phys.crashTimer > 0) {
      this.lastPos.set(1e9, 0, 1e9);
      return;
    }
    if (phys.boardType !== this.lastBoard) {
      this.lastBoard = phys.boardType;
      this.clear();
    }
    const dist = phys.pos.distanceTo(this.lastPos);
    if (dist < 1.0) return;
    if (dist > 30) this.clear();
    this.lastPos.copy(phys.pos);

    const rx = -Math.cos(phys.heading);
    const rz = Math.sin(phys.heading);
    const y = phys.pos.y + 0.295;

    if (phys.boardType === 'snowboard') {
      const hw = 0.30 + phys.carveIntensity * 0.18;
      this._pushTrackPoint(this.trackA, phys.pos.x - rx * hw, y, phys.pos.z - rz * hw, phys.pos.x + rx * hw, phys.pos.z + rz * hw, dist);
      this.trackB.mesh.geometry.setDrawRange(0, 0);
    } else {
      const sep = 0.27, hw = 0.135;
      const cxL = phys.pos.x - rx * sep, czL = phys.pos.z - rz * sep;
      const cxR = phys.pos.x + rx * sep, czR = phys.pos.z + rz * sep;
      this._pushTrackPoint(this.trackA, cxL - rx * hw, y, czL - rz * hw, cxL + rx * hw, czL + rz * hw, dist);
      this._pushTrackPoint(this.trackB, cxR - rx * hw, y, czR - rz * hw, cxR + rx * hw, czR + rz * hw, dist);
    }
  }
}

/**
 * V0.4 软云雾径向贴图双层雪浪粒子（彻底干掉硬方块雪粒！）
 */
function createSoftPuffTexture() {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const drawBlob = (cx, cy, r, alpha) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.45, `rgba(236,246,255,${alpha * 0.65})`);
    g.addColorStop(1, 'rgba(220,238,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBlob(32, 32, 26, 0.85);
  drawBlob(24, 30, 16, 0.55);
  drawBlob(40, 34, 15, 0.5);
  drawBlob(32, 24, 14, 0.48);
  return new THREE.CanvasTexture(c);
}

function createSnowShardTexture() {
  const s = 48;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  // 细腻高反差飞溅雪晶星点（明亮核心 + 柔和微羽化边缘，杜绝近景多边形大块感）
  const g = ctx.createRadialGradient(24, 24, 1, 24, 24, 21);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.32, 'rgba(246,252,255,0.92)');
  g.addColorStop(0.68, 'rgba(210,236,255,0.38)');
  g.addColorStop(1.0, 'rgba(190,224,252,0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(24, 24, 21, 0, Math.PI * 2);
  ctx.fill();
  // 微小冰晶棱角高光点
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.moveTo(24, 9); ctx.lineTo(29, 20); ctx.lineTo(39, 24);
  ctx.lineTo(29, 28); ctx.lineTo(24, 39); ctx.lineTo(19, 28);
  ctx.lineTo(9, 24); ctx.lineTo(19, 20);
  ctx.closePath();
  ctx.fill();
  return new THREE.CanvasTexture(c);
}

export class SnowSprayParticles {
  constructor(scene, maxCount = 380) {
    this.maxCount = maxCount;
    this.cursor = 0;
    this.positions = new Float32Array(maxCount * 3);
    this.vels = new Float32Array(maxCount * 3);
    this.life = new Float32Array(maxCount);
    this.maxLife = new Float32Array(maxCount);

    // 第 2 层：高反差细碎飞溅雪晶
    this.sparkCount = 260;
    this.sparkCursor = 0;
    this.sparkPos = new Float32Array(this.sparkCount * 3);
    this.sparkVel = new Float32Array(this.sparkCount * 3);
    this.sparkLife = new Float32Array(this.sparkCount);

    // 第 3 层：清脆抛物线飞溅小雪块（压刃/搓雪时呈扇形甩出）
    this.chunkCount = 150;
    this.chunkCursor = 0;
    this.chunkPos = new Float32Array(this.chunkCount * 3);
    this.chunkVel = new Float32Array(this.chunkCount * 3);
    this.chunkLife = new Float32Array(this.chunkCount);

    for (let i = 0; i < maxCount; i++) this.positions[i * 3 + 1] = -9999;
    for (let i = 0; i < this.sparkCount; i++) this.sparkPos[i * 3 + 1] = -9999;
    for (let i = 0; i < this.chunkCount; i++) this.chunkPos[i * 3 + 1] = -9999;

    const puffTex = createSoftPuffTexture();
    const shardTex = createSnowShardTexture();

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        map: puffTex,
        color: 0xf8fcff,
        size: 0.88,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      })
    );
    this.points.frustumCulled = false;

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparks = new THREE.Points(
      sGeo,
      new THREE.PointsMaterial({
        map: shardTex,
        color: 0xffffff,
        size: 0.11,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    this.sparks.frustumCulled = false;

    const cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute('position', new THREE.BufferAttribute(this.chunkPos, 3));
    this.chunks = new THREE.Points(
      cGeo,
      new THREE.PointsMaterial({
        map: shardTex,
        color: 0xf2f9ff,
        size: 0.165,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
      })
    );
    this.chunks.frustumCulled = false;

    scene.add(this.points, this.sparks, this.chunks);
  }

  emitPuff(x, y, z, vx, vy, vz, lifeSec) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxCount;
    const o = i * 3;
    this.positions[o] = x; this.positions[o + 1] = y; this.positions[o + 2] = z;
    this.vels[o] = vx; this.vels[o + 1] = vy; this.vels[o + 2] = vz;
    this.life[i] = lifeSec;
    this.maxLife[i] = lifeSec;
  }

  emitSpark(x, y, z, vx, vy, vz) {
    const i = this.sparkCursor;
    this.sparkCursor = (this.sparkCursor + 1) % this.sparkCount;
    const o = i * 3;
    this.sparkPos[o] = x; this.sparkPos[o + 1] = y; this.sparkPos[o + 2] = z;
    this.sparkVel[o] = vx; this.sparkVel[o + 1] = vy; this.sparkVel[o + 2] = vz;
    this.sparkLife[i] = 0.38 + Math.random() * 0.36;
  }

  emitChunk(x, y, z, vx, vy, vz) {
    const i = this.chunkCursor;
    this.chunkCursor = (this.chunkCursor + 1) % this.chunkCount;
    const o = i * 3;
    this.chunkPos[o] = x; this.chunkPos[o + 1] = y; this.chunkPos[o + 2] = z;
    this.chunkVel[o] = vx; this.chunkVel[o + 1] = vy; this.chunkVel[o + 2] = vz;
    this.chunkLife[i] = 0.45 + Math.random() * 0.35;
  }

  update(dt, phys, densityScale = 1.0) {
    const sprayPower = Math.max(phys.carveIntensity || 0, (phys.brakeAmount || 0) * 1.15);
    if (phys.grounded && phys.speed > 2.5 && sprayPower > 0.08) {
      const baseCnt = phys.inPowderZone ? 12 : 6;
      const count = Math.max(1, Math.ceil(sprayPower * baseCnt * densityScale));
      const backX = -Math.sin(phys.heading);
      const backZ = -Math.cos(phys.heading);
      const rightX = -Math.cos(phys.heading);
      const rightZ = Math.sin(phys.heading);
      const carveSide = phys.leanAngle >= 0 ? -1 : 1; // 压刃外侧扇形炸出雪浪与雪晶！
      const loftBoost = phys.inPowderZone ? 1.65 : 1.0;

      for (let k = 0; k < count; k++) {
        const fan = 0.55 + Math.random() * 0.95;
        const px = phys.pos.x + rightX * carveSide * (0.24 + Math.random() * 0.46) + backX * (0.35 + Math.random() * 0.65);
        const pz = phys.pos.z + rightZ * carveSide * (0.24 + Math.random() * 0.46) + backZ * (0.35 + Math.random() * 0.65);
        this.emitPuff(
          px, phys.pos.y + 0.16 + Math.random() * 0.22, pz,
          backX * (1.2 + Math.random() * 2.2) + rightX * carveSide * (1.6 + Math.random() * 2.6) * fan,
          (0.8 + Math.random() * 1.65) * loftBoost,
          backZ * (1.2 + Math.random() * 2.2) + rightZ * carveSide * (1.6 + Math.random() * 2.6) * fan,
          0.38 + Math.random() * 0.30
        );
        // 清脆飞溅雪晶扇形抛物线喷射
        this.emitSpark(
          px, phys.pos.y + 0.24 + Math.random() * 0.15, pz,
          backX * (2.0 + Math.random() * 4.0) + rightX * carveSide * (2.6 + Math.random() * 4.4) * fan,
          (1.8 + Math.random() * 2.9) * loftBoost,
          backZ * (2.0 + Math.random() * 4.0) + rightZ * carveSide * (2.6 + Math.random() * 4.4) * fan
        );
        if (k % 2 === 0 && sprayPower > 0.22) {
          this.emitChunk(
            px, phys.pos.y + 0.22, pz,
            backX * (1.6 + Math.random() * 3.2) + rightX * carveSide * (2.2 + Math.random() * 3.8) * fan,
            (2.2 + Math.random() * 2.8) * loftBoost,
            backZ * (1.6 + Math.random() * 3.2) + rightZ * carveSide * (2.2 + Math.random() * 3.8) * fan
          );
        }
      }
    }

    for (let i = 0; i < this.maxCount; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const o = i * 3;
      if (this.life[i] <= 0) this.positions[o + 1] = -9999;
      else {
        this.vels[o] *= 1 - 1.8 * dt;
        this.vels[o + 1] -= 4.4 * dt;
        this.vels[o + 2] *= 1 - 1.8 * dt;
        this.positions[o] += this.vels[o] * dt;
        this.positions[o + 1] += this.vels[o + 1] * dt;
        this.positions[o + 2] += this.vels[o + 2] * dt;
      }
    }
    for (let i = 0; i < this.sparkCount; i++) {
      if (this.sparkLife[i] <= 0) continue;
      this.sparkLife[i] -= dt;
      const o = i * 3;
      if (this.sparkLife[i] <= 0) this.sparkPos[o + 1] = -9999;
      else {
        this.sparkVel[o + 1] -= 11.2 * dt;
        this.sparkPos[o] += this.sparkVel[o] * dt;
        this.sparkPos[o + 1] += this.sparkVel[o + 1] * dt;
        this.sparkPos[o + 2] += this.sparkVel[o + 2] * dt;
      }
    }
    for (let i = 0; i < this.chunkCount; i++) {
      if (this.chunkLife[i] <= 0) continue;
      this.chunkLife[i] -= dt;
      const o = i * 3;
      if (this.chunkLife[i] <= 0) this.chunkPos[o + 1] = -9999;
      else {
        this.chunkVel[o + 1] -= 13.5 * dt;
        this.chunkPos[o] += this.chunkVel[o] * dt;
        this.chunkPos[o + 1] += this.chunkVel[o + 1] * dt;
        this.chunkPos[o + 2] += this.chunkVel[o + 2] * dt;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.sparks.geometry.attributes.position.needsUpdate = true;
    this.chunks.geometry.attributes.position.needsUpdate = true;
  }
}

/**
 * V0.8 电影感近低追尾机位（V 键支持切换：电影近景 / 标准 / 远景）+ 高位斜俯视相机
 */
const CHASE_PRESETS = [
  { id: 'close', label: '近景', distBase: 4.15, distSpd: 0.055, distMax: 1.25, hBase: 1.62, hSpd: 0.018, hMax: 0.42, lookAhead: 24, lookY: 1.25, sideShift: 1.35, fovBase: 54, fovAdd: 9 },
  { id: 'standard', label: '标准', distBase: 5.95, distSpd: 0.085, distMax: 2.0, hBase: 2.25, hSpd: 0.028, hMax: 0.68, lookAhead: 26, lookY: 1.48, sideShift: 0.95, fovBase: 58, fovAdd: 10 },
  { id: 'wide', label: '远景', distBase: 8.2, distSpd: 0.11, distMax: 2.6, hBase: 3.05, hSpd: 0.036, hMax: 0.85, lookAhead: 28, lookY: 1.65, sideShift: 0.55, fovBase: 62, fovAdd: 11 },
];

export class DualCameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.presetIdx = 0; // 默认电影近低机位，主角占画面 ~22–26%
    this.curPos = new THREE.Vector3();
    this.curLook = new THREE.Vector3();
    this.curRoll = 0;
    this.curSide = 0;
    this.shakeTimer = 0;
    this.shakeDuration = 0.18;
    this.shakeIntensity = 0;
    this.time = 0;
    this.initialized = false;
  }

  triggerShake(intensity = 0.7, duration = 0.18) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(0.1, duration);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  toggleMode() {
    this.mode = this.mode === 'chase' ? 'overhead' : 'chase';
    return this.mode;
  }

  cyclePreset() {
    this.presetIdx = (this.presetIdx + 1) % CHASE_PRESETS.length;
    return CHASE_PRESETS[this.presetIdx];
  }

  setPreset(id) {
    const idx = CHASE_PRESETS.findIndex((p) => p.id === id);
    if (idx >= 0) this.presetIdx = idx;
    return CHASE_PRESETS[this.presetIdx];
  }

  getPreset() {
    return CHASE_PRESETS[this.presetIdx];
  }

  snap(phys, world = null) {
    this.initialized = false;
    this.curRoll = 0;
    this.curSide = 0;
    this.update(0.016, phys, world || phys?.world || null);
  }

  update(dt, phys, world) {
    const fwdX = Math.sin(phys.heading);
    const fwdZ = Math.cos(phys.heading);
    let dirX = fwdX, dirZ = fwdZ;
    if (phys.speed > 4) {
      const vx = phys.vel.x / phys.speed;
      const vz = phys.vel.z / phys.speed;
      dirX = fwdX * 0.45 + vx * 0.55;
      dirZ = fwdZ * 0.45 + vz * 0.55;
      const len = Math.hypot(dirX, dirZ) || 1;
      dirX /= len; dirZ /= len;
    }
    const rightX = -dirZ, rightZ = dirX;

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();
    const p = CHASE_PRESETS[this.presetIdx];

    if (this.mode === 'chase') {
      // 压弯时丝滑向弯外侧移构图，突出主角侧影、压刃张力与扑面雪浪
      const targetSide = -phys.leanAngle * p.sideShift;
      this.curSide += (targetSide - this.curSide) * (1 - Math.exp(-5.5 * dt));

      const distBack = p.distBase + Math.min(p.distMax, phys.speed * p.distSpd);
      const heightUp = p.hBase + Math.min(p.hMax, phys.speed * p.hSpd);
      desiredPos.set(
        phys.pos.x - dirX * distBack + rightX * this.curSide,
        phys.pos.y + heightUp,
        phys.pos.z - dirZ * distBack + rightZ * this.curSide
      );
      const lookShift = phys.leanAngle * 1.65;
      desiredLook.set(
        phys.pos.x + dirX * p.lookAhead + rightX * lookShift,
        phys.pos.y + p.lookY,
        phys.pos.z + dirZ * p.lookAhead + rightZ * lookShift
      );
    } else {
      desiredPos.set(phys.pos.x - dirX * 26, phys.pos.y + 42, phys.pos.z - dirZ * 26);
      desiredLook.set(phys.pos.x + dirX * 16, phys.pos.y, phys.pos.z + dirZ * 16);
    }

    if (world) {
      const camGround = world.getHeight(desiredPos.x, desiredPos.z);
      if (desiredPos.y < camGround + 1.35) desiredPos.y = camGround + 1.35;
    }

    if (!this.initialized) {
      this.curPos.copy(desiredPos);
      this.curLook.copy(desiredLook);
      this.initialized = true;
    } else {
      this.curPos.lerp(desiredPos, 1 - Math.exp(-8.2 * dt));
      this.curLook.lerp(desiredLook, 1 - Math.exp(-10.5 * dt));
    }

    this.camera.position.copy(this.curPos);
    this.camera.lookAt(this.curLook);

    // V0.85 高速实拍轻微雪面微颠簸 + 擦网/撞网短暂镜头震动反馈（0.16–0.26s）
    this.time += dt;
    if (this.mode === 'chase' && phys.grounded && phys.speed > 9) {
      const microAmp = Math.min(1, (phys.speed - 9) / 16) * 0.012;
      this.camera.position.y += Math.sin(this.time * 23.0) * microAmp;
      this.camera.position.x += Math.cos(this.time * 17.5) * microAmp * 0.6;
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const env = (this.shakeTimer / this.shakeDuration) * this.shakeIntensity;
      this.camera.position.x += Math.sin(this.time * 68.0) * 0.16 * env;
      this.camera.position.y += Math.cos(this.time * 54.0) * 0.12 * env;
      if (this.shakeTimer <= 0) this.shakeIntensity = 0;
    }

    const targetRoll = this.mode === 'chase' ? -phys.leanAngle * 0.095 : 0;
    this.curRoll += (targetRoll - this.curRoll) * Math.min(1, dt * 6.5);
    if (Math.abs(this.curRoll) > 0.0005) {
      this.camera.rotateZ(this.curRoll);
    }

    const targetFov = this.mode === 'chase' ? p.fovBase + Math.min(p.fovAdd, (phys.speed / 24) * p.fovAdd) : 52;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
      this.camera.updateProjectionMatrix();
    }
  }
}

export class ProceduralSkiAudio {
  constructor() {
    this.ctx = null; this.muted = false;
    this.snowGain = null; this.snowFilter = null;
    this.windGain = null; this.windFilter = null;
  }

  unlock() {
    if (this.ctx || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

      const makeChannel = (type, freq, q) => {
        const src = this.ctx.createBufferSource();
        src.buffer = noiseBuf; src.loop = true;
        const filter = this.ctx.createBiquadFilter();
        filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
        const gain = this.ctx.createGain(); gain.gain.value = 0;
        src.connect(filter).connect(gain).connect(this.ctx.destination);
        src.start();
        return { filter, gain };
      };
      const snow = makeChannel('bandpass', 1400, 1.2);
      const wind = makeChannel('lowpass', 420, 0.7);
      this.noiseBuf = noiseBuf;
      this.snowFilter = snow.filter; this.snowGain = snow.gain;
      this.windFilter = wind.filter; this.windGain = wind.gain;
    } catch { this.ctx = null; }
  }

  /**
   * V0.85 擦网尼龙声 / 兜网沉闷阻尼声 / 擦树抖雪声合成
   */
  triggerCollision(kind = 'net-graze', intensity = 0.7) {
    if (!this.ctx || this.muted || !this.noiseBuf || this.ctx.state === 'suspended') return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const dur = kind === 'net-catch' || kind === 'tree-crash' ? 0.34 : 0.20;
      const amp = Math.min(0.32, (kind === 'net-catch' ? 0.28 : 0.19) * Math.max(0.35, intensity));

      if (kind === 'net-graze') {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(720, now);
        filter.frequency.exponentialRampToValueAtTime(320, now + dur);
        filter.Q.value = 1.6;
      } else {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(360, now);
        filter.frequency.exponentialRampToValueAtTime(110, now + dur);
        filter.Q.value = 1.1;
      }

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start(now, Math.random() * 0.8, dur + 0.03);
    } catch {}
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted && this.snowGain && this.windGain) {
      this.snowGain.gain.value = 0; this.windGain.gain.value = 0;
    }
    return this.muted;
  }

  update(phys, active) {
    if (!this.ctx || this.muted || !active) {
      if (this.snowGain) this.snowGain.gain.value = 0;
      if (this.windGain) this.windGain.gain.value = 0;
      return;
    }
    if (this.ctx.state === 'suspended') return;
    const spdNorm = Math.min(1, phys.speed / 24);
    const targetSnow = phys.grounded ? Math.min(0.18, spdNorm * 0.05 + phys.carveIntensity * 0.13) : 0;
    const targetWind = Math.min(0.14, spdNorm * spdNorm * 0.14);
    const now = this.ctx.currentTime;
    this.snowGain.gain.setTargetAtTime(targetSnow, now, 0.06);
    this.snowFilter.frequency.setTargetAtTime(900 + phys.carveIntensity * 1400, now, 0.06);
    this.windGain.gain.setTargetAtTime(targetWind, now, 0.08);
    this.windFilter.frequency.setTargetAtTime(240 + spdNorm * 580, now, 0.08);
  }
}
