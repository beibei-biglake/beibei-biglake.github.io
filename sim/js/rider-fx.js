import * as THREE from '../vendor/three.module.min.js';

/**
 * 角色表现 + 滑行拖痕 Ribbon + 雪雾粒子 + 双视角相机 + 0KB 程序化雪声风声
 */

export class RiderVisuals {
  constructor(scene) {
    this.root = new THREE.Group();
    this.leanGroup = new THREE.Group();
    this.root.add(this.leanGroup);

    // 脚下柔和投影圆影（省性能、手机端与低配也能提供强烈贴地深度感）
    const shGeo = new THREE.CircleGeometry(1.15, 16);
    shGeo.rotateX(-Math.PI / 2);
    const shMat = new THREE.MeshBasicMaterial({
      color: 0x1e3a5f,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.blobShadow = new THREE.Mesh(shGeo, shMat);
    this.blobShadow.position.y = 0.06;
    scene.add(this.blobShadow);

    // 风格化低多边形滑手模型（亮橙雪服 + 深蓝雪裤 + 白头盔 + 护目镜）
    const jacketMat = new THREE.MeshLambertMaterial({ color: 0xf97316 });
    const pantsMat = new THREE.MeshLambertMaterial({ color: 0x1e3a5f });
    const helmetMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
    const goggleMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9 });
    const boardMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
    const skiMat = new THREE.MeshLambertMaterial({ color: 0xe11d48 });

    this.bodyGroup = new THREE.Group();
    this.leanGroup.add(this.bodyGroup);

    // 躯干与头盔
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.85, 0.42), jacketMat);
    torso.position.y = 1.25;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.36), pantsMat);
    legs.position.y = 0.52;
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), helmetMat);
    head.position.y = 1.92;
    const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.22), goggleMat);
    goggles.position.set(0, 1.94, 0.2);
    const backpack = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.56, 0.22),
      new THREE.MeshLambertMaterial({ color: 0x0f172a })
    );
    backpack.position.set(0, 1.28, -0.28);

    // 左右手臂
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.65, 0.2), jacketMat);
    armL.position.set(-0.48, 1.2, 0.05);
    armL.rotation.z = 0.32;
    const armR = armL.clone();
    armR.position.x = 0.48;
    armR.rotation.z = -0.32;

    this.bodyGroup.add(torso, legs, head, goggles, backpack, armL, armR);

    // 单板组件
    this.snowboardMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 1.95), boardMat);
    this.snowboardMesh.position.y = 0.08;
    this.leanGroup.add(this.snowboardMesh);

    // 双板组件
    this.skiGroup = new THREE.Group();
    const skiL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 2.05), skiMat);
    skiL.position.set(-0.26, 0.08, 0);
    const skiR = skiL.clone();
    skiR.position.x = 0.26;
    this.skiGroup.add(skiL, skiR);
    this.skiGroup.visible = false;
    this.leanGroup.add(this.skiGroup);

    scene.add(this.root);
    this.currentBoard = 'snowboard';
  }

  setBoardType(type) {
    this.currentBoard = type;
    this.snowboardMesh.visible = type === 'snowboard';
    this.skiGroup.visible = type === 'ski';
    // 单板侧身站姿，双板正面朝前
    this.bodyGroup.rotation.y = type === 'snowboard' ? -0.65 : 0;
  }

  update(phys, world) {
    this.root.position.copy(phys.pos);
    this.root.rotation.y = phys.heading + phys.airSpinAngle;

    // 压弯倾角 + 抱团下蹲 + 空中抓板收膝 + 摔倒歪斜
    this.leanGroup.rotation.z = phys.leanAngle;
    this.leanGroup.rotation.x = phys.grounded ? phys.tuckAmount * 0.28 : phys.isGrabbing ? 0.52 : -0.18;
    this.bodyGroup.position.y = phys.isGrabbing ? -0.34 : -phys.tuckAmount * 0.28;
    if (phys.crashTimer > 0) {
      this.leanGroup.rotation.z = 1.15;
    }

    // 更新贴地圆影
    const gy = world.getHeight(phys.pos.x, phys.pos.z);
    const airH = Math.max(0, phys.pos.y - gy);
    this.blobShadow.position.set(phys.pos.x, gy + 0.07, phys.pos.z);
    const s = Math.max(0.45, 1.0 - airH * 0.08);
    this.blobShadow.scale.set(s, s, s);
  }
}

/**
 * V0.2 环形缓冲动态雪痕：
 * - 单板：1 条深宽压刃切痕（立刃越深雪痕越明显）
 * - 双板：2 条清晰平行铁轨雪槽
 */
export class TrailRibbon {
  constructor(scene, maxSegments = 340) {
    this.maxSegments = maxSegments;
    this.lastPos = new THREE.Vector3(1e9, 0, 1e9);
    this.lastBoard = 'snowboard';

    // 支持 2 条独立带（双板用左右双轨，单板仅用主轨）
    const makeTrackMesh = () => {
      const verts = new Float32Array((maxSegments + 1) * 2 * 3);
      const cols = new Float32Array((maxSegments + 1) * 2 * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const idx = [];
      for (let i = 0; i < maxSegments; i++) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
      geo.setIndex(idx);
      geo.setDrawRange(0, 0);
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { mesh, points: [] };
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

  _pushTrackPoint(track, lx, y, lz, rx, rz, depthTone) {
    track.points.push([lx, y, lz, rx, y, rz, depthTone]);
    if (track.points.length > this.maxSegments + 1) track.points.shift();
    const posArr = track.mesh.geometry.attributes.position.array;
    const colArr = track.mesh.geometry.attributes.color.array;
    for (let i = 0; i < track.points.length; i++) {
      const p = track.points[i];
      const o = i * 6;
      posArr[o] = p[0]; posArr[o + 1] = p[1]; posArr[o + 2] = p[2];
      posArr[o + 3] = p[3]; posArr[o + 4] = p[4]; posArr[o + 5] = p[5];
      // 立刃越深雪槽越偏冷蓝深邃
      const d = p[6];
      const cr = 0.62 - d * 0.22;
      const cg = 0.78 - d * 0.16;
      const cb = 0.94 - d * 0.08;
      colArr[o] = cr; colArr[o + 1] = cg; colArr[o + 2] = cb;
      colArr[o + 3] = cr; colArr[o + 4] = cg; colArr[o + 5] = cb;
    }
    track.mesh.geometry.attributes.position.needsUpdate = true;
    track.mesh.geometry.attributes.color.needsUpdate = true;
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
    if (dist < 1.15) return;
    if (dist > 30) this.clear();
    this.lastPos.copy(phys.pos);

    const rx = -Math.cos(phys.heading);
    const rz = Math.sin(phys.heading);
    const y = phys.pos.y + 0.15;
    const depthTone = Math.min(1, 0.25 + phys.carveIntensity * 0.75);

    if (phys.boardType === 'snowboard') {
      const hw = 0.28 + phys.carveIntensity * 0.18;
      this._pushTrackPoint(
        this.trackA,
        phys.pos.x - rx * hw, y, phys.pos.z - rz * hw,
        phys.pos.x + rx * hw, phys.pos.z + rz * hw,
        depthTone
      );
      this.trackB.mesh.geometry.setDrawRange(0, 0);
    } else {
      // 双板双平行铁轨雪槽（间距 0.56m，单槽宽 0.17m）
      const sep = 0.28;
      const hw = 0.095;
      const cxL = phys.pos.x - rx * sep, czL = phys.pos.z - rz * sep;
      const cxR = phys.pos.x + rx * sep, czR = phys.pos.z + rz * sep;
      this._pushTrackPoint(this.trackA, cxL - rx * hw, y, czL - rz * hw, cxL + rx * hw, czL + rz * hw, depthTone);
      this._pushTrackPoint(this.trackB, cxR - rx * hw, y, czR - rz * hw, cxR + rx * hw, czR + rz * hw, depthTone);
    }
  }
}

/**
 * 走刃 / 搓雪雪雾粒子池
 */
export class SnowSprayParticles {
  constructor(scene, maxCount = 280) {
    this.maxCount = maxCount;
    this.cursor = 0;
    this.positions = new Float32Array(maxCount * 3);
    this.vels = new Float32Array(maxCount * 3);
    this.life = new Float32Array(maxCount);

    for (let i = 0; i < maxCount; i++) {
      this.positions[i * 3 + 1] = -9999;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.72,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.maxCount;
    const o = i * 3;
    this.positions[o] = x;
    this.positions[o + 1] = y;
    this.positions[o + 2] = z;
    this.vels[o] = vx;
    this.vels[o + 1] = vy;
    this.vels[o + 2] = vz;
    this.life[i] = 0.45 + Math.random() * 0.35;
  }

  update(dt, phys, densityScale = 1.0) {
    if (phys.grounded && phys.speed > 3 && phys.carveIntensity > 0.12) {
      const baseCnt = phys.inPowderZone ? 12 : 6;
      const count = Math.max(1, Math.ceil(phys.carveIntensity * baseCnt * densityScale));
      const backX = -Math.sin(phys.heading);
      const backZ = -Math.cos(phys.heading);
      const loftBoost = phys.inPowderZone ? 1.85 : 1.0;
      for (let k = 0; k < count; k++) {
        this.emit(
          phys.pos.x + (Math.random() - 0.5) * (phys.inPowderZone ? 1.3 : 0.8),
          phys.pos.y + 0.25,
          phys.pos.z + (Math.random() - 0.5) * (phys.inPowderZone ? 1.3 : 0.8),
          backX * (2 + Math.random() * 4.5) + (Math.random() - 0.5) * 4.0,
          (1.4 + Math.random() * 2.8) * loftBoost,
          backZ * (2 + Math.random() * 4.5) + (Math.random() - 0.5) * 4.0
        );
      }
    }

    for (let i = 0; i < this.maxCount; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const o = i * 3;
      if (this.life[i] <= 0) {
        this.positions[o + 1] = -9999;
      } else {
        this.vels[o + 1] -= 8.5 * dt;
        this.positions[o] += this.vels[o] * dt;
        this.positions[o + 1] += this.vels[o + 1] * dt;
        this.positions[o + 2] += this.vels[o + 2] * dt;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

/**
 * 双视角平滑相机：
 * - chase: 动态追尾第三人称（抬头看得到山脊、雾凇、索道与 3D 路牌，随速度微调 FOV）
 * - overhead: 高位斜俯视（Grand Mountain Adventure 风格，看岔口走线极清楚）
 */
export class DualCameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.curPos = new THREE.Vector3();
    this.curLook = new THREE.Vector3();
    this.initialized = false;
  }

  toggleMode() {
    this.mode = this.mode === 'chase' ? 'overhead' : 'chase';
    return this.mode;
  }

  snap(phys) {
    this.initialized = false;
    this.update(0.016, phys, null);
  }

  update(dt, phys, world) {
    const fwdX = Math.sin(phys.heading);
    const fwdZ = Math.cos(phys.heading);
    // 用速度方向和板头方向混合，避免急弯时镜头晃晕
    let dirX = fwdX;
    let dirZ = fwdZ;
    if (phys.speed > 4) {
      const vx = phys.vel.x / phys.speed;
      const vz = phys.vel.z / phys.speed;
      dirX = fwdX * 0.45 + vx * 0.55;
      dirZ = fwdZ * 0.45 + vz * 0.55;
      const len = Math.hypot(dirX, dirZ) || 1;
      dirX /= len;
      dirZ /= len;
    }

    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (this.mode === 'chase') {
      const distBack = 12.5 + Math.min(4.5, phys.speed * 0.18);
      const heightUp = 5.4 + Math.min(1.6, phys.speed * 0.05);
      desiredPos.set(phys.pos.x - dirX * distBack, phys.pos.y + heightUp, phys.pos.z - dirZ * distBack);
      desiredLook.set(phys.pos.x + dirX * 18, phys.pos.y + 1.2, phys.pos.z + dirZ * 18);
    } else {
      // 高位斜俯视（看清左右岔口与路牌）
      desiredPos.set(phys.pos.x - dirX * 26, phys.pos.y + 42, phys.pos.z - dirZ * 26);
      desiredLook.set(phys.pos.x + dirX * 16, phys.pos.y, phys.pos.z + dirZ * 16);
    }

    // 防止相机穿入背后陡坡
    if (world) {
      const camGround = world.getHeight(desiredPos.x, desiredPos.z);
      if (desiredPos.y < camGround + 2.2) desiredPos.y = camGround + 2.2;
    }

    if (!this.initialized) {
      this.curPos.copy(desiredPos);
      this.curLook.copy(desiredLook);
      this.initialized = true;
    } else {
      const lerpAlpha = 1 - Math.exp(-6.8 * dt);
      this.curPos.lerp(desiredPos, lerpAlpha);
      this.curLook.lerp(desiredLook, 1 - Math.exp(-9.5 * dt));
    }

    this.camera.position.copy(this.curPos);
    this.camera.lookAt(this.curLook);

    // 动态速度 FOV（追尾模式 60°→73°）
    const targetFov = this.mode === 'chase' ? 60 + Math.min(13, (phys.speed / 24) * 13) : 52;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
      this.camera.updateProjectionMatrix();
    }
  }
}

/**
 * 0 KB Web Audio 程序化切雪与风声合成器
 */
export class ProceduralSkiAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.snowGain = null;
    this.snowFilter = null;
    this.windGain = null;
    this.windFilter = null;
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
        src.buffer = noiseBuf;
        src.loop = true;
        const filter = this.ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.value = freq;
        filter.Q.value = q;
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        src.connect(filter).connect(gain).connect(this.ctx.destination);
        src.start();
        return { filter, gain };
      };

      const snow = makeChannel('bandpass', 1400, 1.2);
      const wind = makeChannel('lowpass', 420, 0.7);
      this.snowFilter = snow.filter;
      this.snowGain = snow.gain;
      this.windFilter = wind.filter;
      this.windGain = wind.gain;
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted && this.snowGain && this.windGain) {
      this.snowGain.gain.value = 0;
      this.windGain.gain.value = 0;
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
