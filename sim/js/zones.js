import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.3 特色玩法区：
 * 1. 大顶子山顶树林粉雪区（黄黑野雪标杆 + 入口木牌 + 干粉雪物理参数 + 贴树穿林加分）
 * 2. 奥体轻量地形公园（入口拱门 + 3 连递增跳台 S/M/L + 平箱/彩虹弧箱 + 空中转体/抓板/上箱特技积分）
 */

export class SpecialZonesSystem {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.powder = world.manifest.powderZone || null;
    this.park = world.manifest.parkZone || null;

    this.trickScore = 0;
    this.lastEventText = '';
    this.lastEventTimer = 0;

    // 空中特技追踪
    this.wasAirborne = false;
    this.airSpinAccum = 0;
    this.didGrab = false;
    this.grabBonusGiven = false;
    this.isJibbing = false;
    this.jibDistance = 0;
    this.activeBox = null;
    this.lastJumpFeature = null;
    this.nearMissCooldown = 0;
    this.speedBoostTimer = 0;

    this._buildPowderZoneProps();
    this._buildTerrainParkProps();
  }

  _buildPowderZoneProps() {
    if (!this.powder) return;
    const g = new THREE.Group();
    const { start, center, radiusX, radiusZ, yaw } = this.powder;

    // 入口木质野雪提示门牌置于起滑点前方 24m，开局迎面穿门钻入粉雪林带
    const gate = this._makeWoodenGate('🌲 树林粉雪区 · 注意控速', '#facc15', '#1c1917');
    const gx = start[0] + Math.sin(yaw) * 24;
    const gz = start[2] + Math.cos(yaw) * 24;
    gate.position.set(gx, this.world.getHeight(gx, gz), gz);
    gate.rotation.y = yaw;
    g.add(gate);

    // 环绕粉雪区边界插 20 根黄黑野雪标杆
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.6, 6);
    poleGeo.translate(0, 1.3, 0);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
    const tipGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.6, 6);
    tipGeo.translate(0, 2.3, 0);
    const tipMat = new THREE.MeshBasicMaterial({ color: 0x111827 });

    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const px = center[0] + Math.cos(a) * radiusX * 0.92;
      const pz = center[2] + Math.sin(a) * radiusZ * 0.92;
      const py = this.world.getHeight(px, pz);
      const p = new THREE.Mesh(poleGeo, poleMat);
      p.position.set(px, py - 0.1, pz);
      const t = new THREE.Mesh(tipGeo, tipMat);
      t.position.set(px, py - 0.1, pz);
      g.add(p, t);
    }
    this.scene.add(g);
  }

  _buildTerrainParkProps() {
    if (!this.park || !this.park.features) return;
    const g = new THREE.Group();
    const { start, yaw, features } = this.park;

    // 地形公园炫彩紫橙入口拱门
    const gate = this._makeWoodenGate('⚡ 北大湖地形公园 · 跳台 / 箱子', '#c084fc', '#1e1b4b');
    gate.position.set(start[0], this.world.getHeight(start[0], start[2]), start[2]);
    gate.rotation.y = yaw;
    g.add(gate);

    const snowKickerMat = new THREE.MeshLambertMaterial({ color: 0xf1f8ff });
    const lipStripeMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const boxTopMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8 });
    const boxFrameMat = new THREE.MeshLambertMaterial({ color: 0x312e81 });
    const rainbowMat = new THREE.MeshBasicMaterial({ map: this._createRainbowTexture() });

    for (const f of features) {
      const item = new THREE.Group();
      if (f.type === 'jump') {
        // 楔形起跳台（带橙黑台唇警戒条）
        const shape = new THREE.Shape();
        shape.moveTo(-f.length * 0.5, 0);
        shape.lineTo(f.length * 0.5, 0);
        shape.lineTo(f.length * 0.5, f.height);
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, { depth: f.width, bevelEnabled: false });
        geo.translate(0, 0, -f.width * 0.5);
        geo.rotateY(-Math.PI / 2); // 沿 +Z 滑行方向斜升
        const ramp = new THREE.Mesh(geo, snowKickerMat);
        item.add(ramp);

        // 橙色起跳台唇边线（方便高速瞄准起跳点）
        const lip = new THREE.Mesh(new THREE.BoxGeometry(f.width + 0.15, 0.22, 0.5), lipStripeMat);
        lip.position.set(0, f.height, f.length * 0.5 - 0.15);
        item.add(lip);

        // 两侧紫橙公园旗门杆
        const flagGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.8, 5);
        const fL = new THREE.Mesh(flagGeo, lipStripeMat);
        fL.position.set(-f.width * 0.5 - 0.5, f.height * 0.6 + 1.2, f.length * 0.4);
        const fR = fL.clone(); fR.position.x = f.width * 0.5 + 0.5;
        item.add(fL, fR);
      } else if (f.type === 'box') {
        if (f.style === 'flat') {
          const base = new THREE.Mesh(new THREE.BoxGeometry(f.width, f.height, f.length), boxFrameMat);
          base.position.y = f.height * 0.5;
          const top = new THREE.Mesh(new THREE.BoxGeometry(f.width + 0.08, 0.12, f.length + 0.1), boxTopMat);
          top.position.y = f.height + 0.04;
          item.add(base, top);
        } else {
          // 彩虹弧箱（分段拱形拟合）
          const segs = 10;
          for (let s = 0; s < segs; s++) {
            const t0 = s / segs, t1 = (s + 1) / segs;
            const tm = (t0 + t1) * 0.5;
            const hArch = 0.45 + Math.sin(tm * Math.PI) * (f.height - 0.45);
            const zPos = (tm - 0.5) * f.length;
            const slab = new THREE.Mesh(new THREE.BoxGeometry(f.width, hArch, f.length / segs + 0.08), rainbowMat);
            slab.position.set(0, hArch * 0.5, zPos);
            item.add(slab);
          }
        }
      }

      item.position.set(f.x, this.world.getHeight(f.x, f.z) - 0.15, f.z);
      item.rotation.y = f.yaw;
      g.add(item);
    }

    this.scene.add(g);
  }

  _createRainbowTexture() {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const ctx = c.getContext('2d');
    const cols = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#a855f7'];
    cols.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, (i * 128) / cols.length, 64, 128 / cols.length + 1);
    });
    return new THREE.CanvasTexture(c);
  }

  _makeWoodenGate(label, accentHex, bgHex) {
    const g = new THREE.Group();
    const pMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 6.8, 6), pMat);
    pL.position.set(-12, 3.4, 0);
    const pR = pL.clone(); pR.position.x = 12;
    g.add(pL, pR);

    const c = document.createElement('canvas');
    c.width = 640; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgHex; ctx.fillRect(0, 0, 640, 96);
    ctx.strokeStyle = accentHex; ctx.lineWidth = 8; ctx.strokeRect(4, 4, 632, 88);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 32px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, 320, 48);

    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(25, 2.8, 0.5),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) })
    );
    banner.position.set(0, 6.2, 0);
    g.add(banner);
    return g;
  }

  resetRun() {
    this.trickScore = 0;
    this.lastEventText = '';
    this.lastEventTimer = 0;
    this.wasAirborne = false;
    this.airSpinAccum = 0;
    this.didGrab = false;
    this.grabBonusGiven = false;
    this.isJibbing = false;
    this.jibDistance = 0;
    this.activeBox = null;
    this.speedBoostTimer = 0;
  }

  isInPowderZone(x, z) {
    if (!this.powder) return false;
    const dx = (x - this.powder.center[0]) / this.powder.radiusX;
    const dz = (z - this.powder.center[2]) / this.powder.radiusZ;
    return dx * dx + dz * dz <= 1.0;
  }

  triggerToast(text) {
    this.lastEventText = text;
    this.lastEventTimer = 2.4;
  }

  /**
   * 60Hz 物理步进中处理：跳台起飞、箱子上箱吸附、空中转体抓板与落地判定、林间穿树加分
   */
  update(dt, phys, input) {
    if (this.lastEventTimer > 0) this.lastEventTimer = Math.max(0, this.lastEventTimer - dt);
    if (this.nearMissCooldown > 0) this.nearMissCooldown = Math.max(0, this.nearMissCooldown - dt);
    if (this.speedBoostTimer > 0) {
      this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
      if (phys.grounded) {
        phys.vel.x *= 1 + 0.14 * dt;
        phys.vel.z *= 1 + 0.14 * dt;
      }
    }

    // 1. 树林粉雪区穿林贴树加分（距树干 < 2.6m 且高速疾掠）
    if (phys.inPowderZone && phys.speed > 6.0 && this.nearMissCooldown <= 0) {
      const trees = this.world.queryNearbyTrees(phys.pos.x, phys.pos.z, 2.8);
      if (trees.length > 0 && trees[0].dist > 1.35) {
        this.trickScore += 50;
        this.nearMissCooldown = 1.6;
        this.triggerToast('🌲 穿林疾掠 +50');
      }
    }

    // 2. 地形公园跳台与箱子交互
    if (this.park && this.park.features) {
      let onAnyBox = false;
      for (const f of this.park.features) {
        const dx = phys.pos.x - f.x;
        const dz = phys.pos.z - f.z;
        const sinY = Math.sin(f.yaw), cosY = Math.cos(f.yaw);
        // 转到道具局部坐标（localZ 沿滑行方向，localX 横向）
        const localZ = dx * sinY + dz * cosY;
        const localX = dx * cosY - dz * sinY;

        if (f.type === 'jump') {
          if (Math.abs(localX) <= f.width * 0.55 && localZ >= -f.length * 0.5 && localZ <= f.length * 0.58) {
            const rampT = Math.max(0, Math.min(1, (localZ + f.length * 0.5) / f.length));
            const rampY = this.world.getHeight(phys.pos.x, phys.pos.z) + rampT * f.height;
            if (phys.grounded) {
              phys.pos.y = Math.max(phys.pos.y, rampY);
              // 抵达台唇起飞！
              if (rampT > 0.78 && phys.speed > 5.5) {
                const popMult = input.jump ? 1.25 : 1.0;
                phys.grounded = false;
                phys.vel.y = f.boostVel * popMult;
                phys.airTime = 0;
                phys.airSpinAngle = 0;
                this.wasAirborne = true;
                this.airSpinAccum = 0;
                this.didGrab = false;
                this.grabBonusGiven = false;
                this.triggerToast(`🚀 ${f.label} 起飞！`);
              }
            }
          }
        } else if (f.type === 'box') {
          if (Math.abs(localX) <= f.width * 0.72 && Math.abs(localZ) <= f.length * 0.54) {
            const tm = (localZ + f.length * 0.5) / f.length;
            const boxH =
              f.style === 'rainbow'
                ? 0.45 + Math.sin(Math.max(0, Math.min(1, tm)) * Math.PI) * (f.height - 0.45)
                : f.height;
            const targetY = this.world.getHeight(phys.pos.x, phys.pos.z) + boxH + 0.06;
            if (phys.pos.y <= targetY + 0.9) {
              onAnyBox = true;
              phys.pos.y = targetY;
              phys.grounded = true;
              phys.vel.y = 0;
              // 轻柔自动吸附向箱子中心线稳定平衡
              phys.pos.x -= localX * cosY * 0.14;
              phys.pos.z += localX * sinY * 0.14;
              this.isJibbing = true;
              this.activeBox = f;
              this.jibDistance += phys.speed * dt;
            }
          }
        }
      }

      if (this.isJibbing && !onAnyBox) {
        if (this.jibDistance > 3.5) {
          const pts = this.activeBox?.style === 'rainbow' ? 320 : 250;
          this.trickScore += pts;
          const moveName = phys.boardType === 'snowboard' ? 'Boardslide' : '50-50 Grind';
          this.triggerToast(`⚡ ${moveName} +${pts}`);
        }
        this.isJibbing = false;
        this.jibDistance = 0;
        this.activeBox = null;
      }
    }

    // 3. 空中转体 + 抓板 + 落地顺坡判定
    if (!phys.grounded) {
      this.wasAirborne = true;
      this.airSpinAccum = Math.abs(phys.airSpinAngle);
      if (input.grab && phys.airTime > 0.12) {
        this.didGrab = true;
        if (!this.grabBonusGiven) {
          this.grabBonusGiven = true;
          this.triggerToast(phys.boardType === 'snowboard' ? '✋ Indy Grab +200' : '✋ Mute Grab +200');
        }
      }
    } else if (this.wasAirborne) {
      this.wasAirborne = false;
      const deg = (this.airSpinAccum * 180) / Math.PI;
      let spinPts = 0, spinLabel = '';
      if (deg >= 640) { spinPts = 900; spinLabel = '720°'; }
      else if (deg >= 460) { spinPts = 600; spinLabel = '540°'; }
      else if (deg >= 290) { spinPts = 350; spinLabel = '360°'; }
      else if (deg >= 135) { spinPts = 150; spinLabel = '180°'; }
      const grabPts = this.didGrab ? 200 : 0;
      const rawPts = spinPts + grabPts;

      if (rawPts > 0) {
        const remDeg = Math.min(deg % 180, 180 - (deg % 180));
        if (remDeg < 38) {
          this.trickScore += rawPts;
          this.speedBoostTimer = 0.85;
          this.triggerToast(`✨ Clean 完美落地！${spinLabel}${this.didGrab ? '+Grab' : ''} +${rawPts}`);
        } else if (remDeg < 58) {
          const reduced = Math.round(rawPts * 0.6);
          this.trickScore += reduced;
          this.triggerToast(`微晃落地 ${spinLabel} +${reduced}`);
        } else {
          phys.vel.multiplyScalar(0.62);
          phys.carveIntensity = 1.0;
          this.triggerToast('失衡搓雪 · 本次特技未计分');
        }
      }
      this.airSpinAccum = 0;
      this.didGrab = false;
      this.grabBonusGiven = false;
    }
  }
}
