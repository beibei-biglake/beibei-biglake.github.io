import * as THREE from '../vendor/three.module.min.js';

/**
 * 定制 60Hz 滑雪/单板物理内核：
 * - 解析高度场插值（零网格缝卡顿、绝不穿地）
 * - 显式分解顺板/侧刃速度：走刃切雪不掉速 vs 搓雪甩尾强减速
 * - 单板 / 双板参数化差异配置
 * - 软边界粉雪阻力 + 空间哈希树木碰撞 + 实时雪道与岔口识别
 */

export const BOARD_PROFILES = {
  snowboard: {
    id: 'snowboard',
    label: '单板',
    turnRate: 2.35,         // 基础转向角速度 (rad/s)
    carveTransfer: 0.90,    // 走刃时侧向速度转为顺板速度的效率
    lateralGrip: 4.8,       // 正常滑行侧刃抓地力
    brakeLateralDrag: 7.5,  // 搓雪刹车侧向阻力
    baseDrag: 0.0042,       // 雪面基础滑动阻力
    airDrag: 0.00145,       // 站姿空气阻力系数
    tuckAirDrag: 0.00072,   // 抱团俯冲风阻系数
    maxSpeed: 24.5,         // 最高时速 ~88 km/h (m/s)
    jumpVel: 6.4,           // 起跳垂直速度
    maxLeanRad: 0.68,       // 压弯最大倾角 ~39°
  },
  ski: {
    id: 'ski',
    label: '双板',
    turnRate: 2.75,         // 换刃更敏捷
    carveTransfer: 0.93,    // 走刃加速效率略高
    lateralGrip: 5.8,       // 双刃切雪咬合力更强
    brakeLateralDrag: 8.6,  // 犁式/搓雪控速更稳
    baseDrag: 0.0038,
    airDrag: 0.00132,
    tuckAirDrag: 0.00064,
    maxSpeed: 26.2,         // 最高时速 ~94 km/h
    jumpVel: 5.5,
    maxLeanRad: 0.56,       // 双板立刃倾角 ~32°
  },
};

export class SkiPhysics {
  constructor(world) {
    this.world = world;
    this.boardType = 'snowboard';
    this.profile = BOARD_PROFILES.snowboard;

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.normal = new THREE.Vector3(0, 1, 0);

    this.heading = 0;        // 弧度：0 指向 +Z，sin(h) 为 X，cos(h) 为 Z
    this.leanAngle = 0;      // 当前压弯倾角
    this.tuckAmount = 0;     // 0..1 抱团程度
    this.brakeAmount = 0;    // 0..1 搓雪刹车强度
    this.carveIntensity = 0; // 0..1 走刃/甩雪强度（驱动雪雾与音效）
    this.grounded = true;
    this.airTime = 0;
    this.spinRate = 0;
    this.airSpinAngle = 0;
    this.crashTimer = 0;
    this.netBounceTimer = 0;
    this.inPowderZone = false;
    this.isGrabbing = false;
    this.activeMission = null;
    this.specialZones = null;
    this.speed = 0;
    this.maxSpeedReached = 0;
    this.elapsedSec = 0;
    this.startElev = 1205;
    this.verticalDrop = 0;
    this.finished = false;
    this.finishBase = '';

    // 拓扑认路与多道切换状态
    this.activeTrail = world.heroTrail;
    this.currentTrail = world.heroTrail;
    this.runDistanceM = 0;
    this.lastCheckpoint = null;
    this.visitedJunctions = new Set();
    this.routeChain = ['顶门驿站 (G/M索)'];
    this.breadcrumb = [];
    this.breadcrumbAcc = 0;
    this.trailCheckAcc = 0;
    this.offTrailHint = null;
    this.upcomingJunction = null;

    this.resetToTrail(world.heroTrail.id);
  }

  setBoardType(type) {
    if (!BOARD_PROFILES[type]) return;
    this.boardType = type;
    this.profile = BOARD_PROFILES[type];
  }

  resetToSummit() {
    this.resetToTrail(this.activeTrail?.id || this.world.heroTrail.id);
  }

  resetToTrail(trailId) {
    const tr = this.world.trails.find((t) => t.id === trailId) || this.world.heroTrail;
    this.activeTrail = tr;
    this.currentTrail = tr;
    const pts = tr.points;
    const p0 = pts[0];
    const p1 = pts[2] || pts[1];
    const yaw = Math.atan2(p1[0] - p0[0], p1[2] - p0[2]);
    this.spawnAt(p0[0], p0[2], yaw, 4.8);
    this.startElev = this.pos.y;
    this.verticalDrop = 0;
    this.runDistanceM = 0;
    this.maxSpeedReached = 0;
    this.elapsedSec = 0;
    this.finished = false;
    this.finishBase = '';
    this.visitedJunctions.clear();
    this.routeChain = [tr.startLift || '起点发车台', tr.name];
    this.breadcrumb = [[this.pos.x, this.pos.z]];
    this.lastCheckpoint = { x: p0[0], z: p0[2], yaw, label: `${tr.name}起点` };
    this.offTrailHint = null;
  }

  rewindToLastJunction() {
    if (!this.lastCheckpoint) {
      this.resetToSummit();
      return;
    }
    this.spawnAt(this.lastCheckpoint.x, this.lastCheckpoint.z, this.lastCheckpoint.yaw, 4.0);
    this.offTrailHint = null;
    this.finished = false;
  }

  resetToPowderZone() {
    const pz = this.world.manifest.powderZone;
    if (!pz) { this.resetToTrail(this.world.heroTrail.id); return; }
    this.activeTrail = this.world.heroTrail;
    this.currentTrail = { id: pz.id, name: pz.name, difficulty: 'easy', targetBase: '汇回 D14 / D9 中段', isFeatured: true };
    this.spawnAt(pz.start[0], pz.start[2], pz.yaw, 5.0);
    this.startElev = this.pos.y;
    this.verticalDrop = 0;
    this.runDistanceM = 0;
    this.maxSpeedReached = 0;
    this.elapsedSec = 0;
    this.finished = false;
    this.finishBase = '';
    this.visitedJunctions.clear();
    this.routeChain = ['G索顶门小木屋', '🌲 树林粉雪区'];
    this.breadcrumb = [[this.pos.x, this.pos.z]];
    this.lastCheckpoint = { x: pz.start[0], z: pz.start[2], yaw: pz.yaw, label: '树林粉雪区入口' };
    this.offTrailHint = null;
    this.inPowderZone = true;
  }

  spawnAt(x, z, yaw, initSpeed = 3.5) {
    const y = this.world.getHeight(x, z);
    this.pos.set(x, y, z);
    this.heading = yaw;
    this.vel.set(Math.sin(yaw) * initSpeed, 0, Math.cos(yaw) * initSpeed);
    this.world.getNormal(x, z, this.normal);
    this.grounded = true;
    this.airTime = 0;
    this.leanAngle = 0;
    this.airSpinAngle = 0;
    this.crashTimer = 0;
    this.speed = initSpeed;
  }

  step(dt, input) {
    const p = this.profile;
    if (!this.finished) this.elapsedSec += dt;
    if (this.netBounceTimer > 0) this.netBounceTimer = Math.max(0, this.netBounceTimer - dt);

    // 摔倒恢复缓冲（1.1s 自动起身）
    if (this.crashTimer > 0) {
      this.crashTimer = Math.max(0, this.crashTimer - dt);
      this.vel.multiplyScalar(Math.max(0, 1 - 4.5 * dt));
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      this.pos.y = this.world.getHeight(this.pos.x, this.pos.z);
      // 特色玩法区（粉雪穿林 + 地形公园跳台/箱子/空中转体抓板）
    if (this.specialZones) {
      this.specialZones.update(dt, this, input);
    }

    this.speed = Math.hypot(this.vel.x, this.vel.z);
      return;
    }

    const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0); // 左转 +yaw，右转 -yaw
    const tuck = input.up ? 1 : 0;
    const brake = input.down ? 1 : 0;

    this.tuckAmount += (tuck - this.tuckAmount) * Math.min(1, dt * 8);
    this.brakeAmount += (brake - this.brakeAmount) * Math.min(1, dt * 10);

    // 采样脚下坡面法线、雪质与树林粉雪区状态
    this.world.getNormal(this.pos.x, this.pos.z, this.normal);
    const surf = this.world.getSurfaceInfo(this.pos.x, this.pos.z);
    const offPisteFactor = 1 - surf.piste;
    this.inPowderZone = Boolean(this.specialZones && this.specialZones.isInPowderZone(this.pos.x, this.pos.z));
    this.isGrabbing = !this.grounded && Boolean(input.grab);

    if (this.grounded) {
      // 转向角速度（高速抱团时转向稍稳重，中速走刃最灵活）
      const speedRatio = Math.min(1, this.speed / 18);
      const turnMod = (1.15 - this.tuckAmount * 0.38) * (0.75 + speedRatio * 0.45);
      this.heading += steer * p.turnRate * turnMod * dt;

      // 压弯倾角平滑插值
      const targetLean = -steer * p.maxLeanRad * (0.35 + speedRatio * 0.65);
      this.leanAngle += (targetLean - this.leanAngle) * Math.min(1, dt * 9);

      // 计算沿板头的切坡前向矢量与右向矢量
      const fwdX = Math.sin(this.heading);
      const fwdZ = Math.cos(this.heading);

      // 坡面重力加速（将 (0, -g, 0) 投影到坡面切平面）
      const g = 14.8; // 游戏体感重力系数（比 9.8 更有俯冲爽感）
      const gDotN = -g * this.normal.y;
      const gx = -gDotN * this.normal.x;
      const gz = -gDotN * this.normal.z;
      this.vel.x += gx * dt;
      this.vel.z += gz * dt;

      // 分解当前水平速度为顺板 vFwd 与侧滑 vLat
      const rightX = -fwdZ;
      const rightZ = fwdX;
      let vFwd = this.vel.x * fwdX + this.vel.z * fwdZ;
      let vLat = this.vel.x * rightX + this.vel.z * rightZ;

      // 走刃 vs 搓雪核心模型（树林粉雪区应用 0.82× 冲浪漂移抓地、1.45×/单板1.32× 深雪阻尼、0.78× 极速上限）
      const isBraking = brake > 0.5;
      const powderGripMod = this.inPowderZone ? 0.82 : 1.0;
      const latGrip = isBraking
        ? p.brakeLateralDrag
        : p.lateralGrip * (1 - offPisteFactor * 0.30) * powderGripMod;

      const latDamp = Math.exp(-latGrip * dt);
      const shedLat = vLat * (1 - latDamp);
      vLat *= latDamp;

      if (!isBraking && vFwd > 1.5) {
        vFwd += Math.abs(shedLat) * p.carveTransfer * 0.58;
      }

      const airK = p.airDrag * (1 - this.tuckAmount) + p.tuckAirDrag * this.tuckAmount;
      const powderDrag = this.inPowderZone
        ? (this.boardType === 'snowboard' ? 0.34 : 0.48)
        : offPisteFactor * 0.40;
      const brakeDecel = isBraking ? 11.5 : 0;
      const totalDecel = (p.baseDrag * 12 + powderDrag + airK * Math.abs(vFwd)) * Math.abs(vFwd) + brakeDecel;

      if (vFwd > 0) vFwd = Math.max(0, vFwd - totalDecel * dt);
      else vFwd = Math.min(0, vFwd + totalDecel * dt);

      if (tuck > 0.5 && vFwd < 4.5) vFwd += 3.6 * dt;

      const speedCap = this.inPowderZone
        ? p.maxSpeed * 0.78
        : p.maxSpeed * (1 - offPisteFactor * 0.30);
      if (vFwd > speedCap) vFwd = speedCap;

      this.vel.x = fwdX * vFwd + rightX * vLat;
      this.vel.z = fwdZ * vFwd + rightZ * vLat;

      // 树林粉雪区 2.5× 浓厚白色粉雪喷溅驱动
      const sprayBoost = this.inPowderZone ? 2.4 : 1 + offPisteFactor * 0.6;
      this.carveIntensity = Math.min(
        1.5,
        (Math.abs(vLat) * 0.16 + (isBraking && this.speed > 2 ? 0.65 : 0) + Math.abs(steer) * speedRatio * 0.38) *
          sprayBoost
      );

      // 推进位置
      const nextX = this.pos.x + this.vel.x * dt;
      const nextZ = this.pos.z + this.vel.z * dt;
      const nextGroundY = this.world.getHeight(nextX, nextZ);

      // 主动起跳或高速冲过坡肩自然腾空
      if (input.jump && this.speed > 3) {
        this.grounded = false;
        this.vel.y = p.jumpVel + Math.max(0, (nextGroundY - this.pos.y) / dt) * 0.25;
        this.pos.set(nextX, Math.max(nextGroundY + 0.15, this.pos.y + this.vel.y * dt), nextZ);
        this.airTime = 0;
        this.airSpinAngle = 0;
      } else {
        const slopeDrop = this.pos.y - nextGroundY;
        const ballisticDrop = 0.5 * 14.8 * dt * dt + Math.max(0, -this.vel.y) * dt;
        if (this.speed > 15 && slopeDrop > ballisticDrop + 0.45) {
          // 冲出陡坡唇口自然飞跃
          this.grounded = false;
          this.vel.y = -Math.max(1, slopeDrop / dt * 0.4);
          this.pos.set(nextX, this.pos.y + this.vel.y * dt, nextZ);
          this.airTime = 0;
        } else {
          this.pos.set(nextX, nextGroundY, nextZ);
          this.vel.y = (nextGroundY - this.pos.y) / dt;
        }
      }
    } else {
      // 空中抛体状态
      this.airTime += dt;
      this.carveIntensity = 0;
      this.vel.y -= 15.5 * dt;
      this.airSpinAngle += steer * 4.2 * dt;
      this.pos.x += this.vel.x * dt;
      this.pos.y += this.vel.y * dt;
      this.pos.z += this.vel.z * dt;

      const groundY = this.world.getHeight(this.pos.x, this.pos.z);
      if (this.pos.y <= groundY) {
        this.pos.y = groundY;
        this.grounded = true;
        // 落地对齐转体角度（保留 360° 倍数容错）
        const rem = Math.abs(((this.airSpinAngle % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
        if (this.airTime > 0.35 && rem < 2.2 && Math.abs(this.airSpinAngle) > 1.1) {
          // 大角度横着拍地减速缓冲
          this.vel.x *= 0.62;
          this.vel.z *= 0.62;
        }
        this.airSpinAngle = 0;
        this.carveIntensity = 0.9; // 落地扬雪
      }
    }

    // 软边界保护（防滑出 8.2km 地图外围）
    const limit = this.world.manifest.worldSizeM * 0.46;
    if (Math.abs(this.pos.x) > limit || Math.abs(this.pos.z) > limit) {
      this.pos.x = Math.max(-limit, Math.min(limit, this.pos.x));
      this.pos.z = Math.max(-limit, Math.min(limit, this.pos.z));
      this.vel.multiplyScalar(0.5);
    }

    // O(1) 雪道防护拦网（B-Net）弹性碰撞与缓冲回弹（岔口开口处无拦网可顺畅切道）
    const nearbyNets = this.world.queryNearbyNets ? this.world.queryNearbyNets(this.pos.x, this.pos.z) : [];
    for (const seg of nearbyNets) {
      const abx = seg.x2 - seg.x1;
      const abz = seg.z2 - seg.z1;
      const abLen2 = abx * abx + abz * abz;
      if (abLen2 < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((this.pos.x - seg.x1) * abx + (this.pos.z - seg.z1) * abz) / abLen2));
      const cx = seg.x1 + abx * t;
      const cz = seg.z1 + abz * t;
      const dx = this.pos.x - cx;
      const dz = this.pos.z - cz;
      const dist = Math.hypot(dx, dz);
      const minClear = 1.45;
      if (dist < minClear) {
        // 统一朝雪道内侧方向回推并弹性吸收动能
        const pushNx = seg.nx;
        const pushNz = seg.nz;
        this.pos.x = cx + pushNx * (minClear + 0.15);
        this.pos.z = cz + pushNz * (minClear + 0.15);
        this.pos.y = Math.max(this.pos.y, this.world.getHeight(this.pos.x, this.pos.z));

        const vn = this.vel.x * pushNx + this.vel.z * pushNz;
        if (vn < 0) {
          // 软网弹性缓冲：保留部分沿网切向滑行速度，反弹回雪道内
          const tx = -pushNz;
          const tz = pushNx;
          const vt = (this.vel.x * tx + this.vel.z * tz) * 0.64;
          const rebound = Math.min(6.5, Math.max(2.4, -vn * 0.42));
          this.vel.x = tx * vt + pushNx * rebound;
          this.vel.z = tz * vt + pushNz * rebound;
          // 温和修正板头朝向避免卡在网边
          this.heading = Math.atan2(this.vel.x, this.vel.z);
          this.carveIntensity = 1.0;
          this.netBounceTimer = 1.35;
        }
      }
    }

    // O(1) 树木空间哈希碰撞
    const nearbyTrees = this.world.queryNearbyTrees(this.pos.x, this.pos.z, 2.2);
    for (const tr of nearbyTrees) {
      const minR = 1.05 + tr.scale * 0.32;
      if (tr.dist < minR && tr.dist > 0.001) {
        const nx = (this.pos.x - tr.x) / tr.dist;
        const nz = (this.pos.z - tr.z) / tr.dist;
        this.pos.x = tr.x + nx * (minR + 0.15);
        this.pos.z = tr.z + nz * (minR + 0.15);
        this.pos.y = this.world.getHeight(this.pos.x, this.pos.z);
        const impact = -(this.vel.x * nx + this.vel.z * nz);
        if (impact > 12.5 && !this.inPowderZone) {
          // 高速正面撞树：摔倒 0.9s 自动起身
          this.crashTimer = 0.9;
          this.vel.set(nx * 2, 0, nz * 2);
        } else {
          // 粉雪林区与轻擦柔和弹开 + 降速 60%，不强行锁死或重启
          this.vel.x = (this.vel.x + nx * Math.max(2.2, impact * 1.35)) * 0.45;
          this.vel.z = (this.vel.z + nz * Math.max(2.2, impact * 1.35)) * 0.45;
          this.carveIntensity = 1.2;
        }
      }
    }

    // 特色玩法区（粉雪穿林 + 地形公园跳台/箱子/空中转体抓板）
    if (this.specialZones) {
      this.specialZones.update(dt, this, input);
    }

    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.speed > this.maxSpeedReached) this.maxSpeedReached = this.speed;
    if (!this.finished) this.runDistanceM += this.speed * dt;
    this.verticalDrop = Math.max(this.verticalDrop, Math.max(0, this.startElev - this.pos.y));

    // 记录轨迹面包屑（每 18m 记一点）
    this.breadcrumbAcc += this.speed * dt;
    if (this.breadcrumbAcc >= 18) {
      this.breadcrumbAcc = 0;
      this.breadcrumb.push([this.pos.x, this.pos.z]);
      if (this.breadcrumb.length > 600) this.breadcrumb.shift();
    }

    // 周期更新当前所在雪道、前方岔口与冲线检测
    this.trailCheckAcc += dt;
    if (this.trailCheckAcc >= 0.14) {
      this.trailCheckAcc = 0;
      this.updateTopologyAwareness();
    }
  }

  updateTopologyAwareness() {
    const x = this.pos.x;
    const z = this.pos.z;

    // 1. 检测前方/正在经过的核心岔口（支持 ≤260m 展开三翼 HUD + 前方 900m 内常驻预读）
    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    let closestUpcoming = null;
    let bestUpcomingScore = Infinity;
    let closestLookahead = null;
    let bestLookaheadScore = Infinity;

    for (const j of this.world.junctions) {
      const dxJ = j.x - x;
      const dzJ = j.z - z;
      const d = Math.hypot(dxJ, dzJ);
      if (d < 68) {
        if (!this.visitedJunctions.has(j.id)) {
          this.visitedJunctions.add(j.id);
          const tag = `${j.code} ${j.name.split('（')[0]}`;
          if (this.routeChain[this.routeChain.length - 1] !== tag) {
            this.routeChain.push(tag);
          }
        }
        // 更新安全检查点（位于该岔口前方 35m 处，按 R 立刻回到岔口前重选方向！）
        const yaw = Math.atan2(j.dx, j.dz);
        this.lastCheckpoint = {
          x: j.x - j.dx * 35,
          z: j.z - j.dz * 35,
          yaw,
          label: j.name,
        };
      }

      // 判断岔口是否位于滑行前方（忽略已滑过身后的旧岔口）
      const aheadDot = dxJ * fwdX + dzJ * fwdZ;
      const isSameTrail = j.trailId === (this.currentTrail?.id || this.activeTrail?.id);
      const isAhead = aheadDot > -22 || d < 36;
      if (!isAhead) continue;

      const score = d - (isSameTrail ? 55 : 0);
      if (d <= 265 && score < bestUpcomingScore) {
        bestUpcomingScore = score;
        closestUpcoming = { junction: j, distM: Math.round(d) };
      }
      if (d <= 950 && score < bestLookaheadScore) {
        bestLookaheadScore = score;
        closestLookahead = { junction: j, distM: Math.round(d) };
      }
    }
    this.upcomingJunction = closestUpcoming;
    this.lookaheadJunction = closestUpcoming || closestLookahead;

    // 2. 检测当前距离最近的真实 OSM 雪道（判断玩家是否已切入 D16 / D15 / D9 / D12 / D26 等支道）
    let bestTrail = null;
    let bestDist = Infinity;
    for (const tr of this.world.trails) {
      const pts = tr.points;
      for (let i = 0; i < pts.length; i++) {
        const d = Math.hypot(x - pts[i][0], z - pts[i][2]);
        // D14 略微优先避免交汇处频繁抖动
        const effD = tr.isHero ? d - 6 : d;
        if (effD < bestDist) {
          bestDist = effD;
          bestTrail = tr;
        }
      }
    }

    if (bestTrail && bestDist < 55) {
      if (bestTrail.id !== this.currentTrail?.id) {
        this.currentTrail = bestTrail;
        const label = bestTrail.name;
        if (this.routeChain[this.routeChain.length - 1] !== label) {
          this.routeChain.push(label);
        }
        if (bestTrail.id !== this.activeTrail.id) {
          this.offTrailHint = {
            trailName: bestTrail.name,
            difficulty: bestTrail.difficulty,
            targetBase: bestTrail.targetBase,
            isFeatured: Boolean(bestTrail.isFeatured),
          };
        } else {
          this.offTrailHint = null;
        }
      }
    }

    // 3. 检测是否滑抵所选雪道终点或四大山脚落点区
    const activeEnd = this.activeTrail.points[this.activeTrail.points.length - 1];
    const distToActiveEnd = Math.hypot(x - activeEnd[0], z - activeEnd[2]);
    const minDropRequired = Math.min(260, (this.activeTrail.verticalDrop || 260) * 0.65);

    if (!this.finished && this.verticalDrop > minDropRequired) {
      if (distToActiveEnd < 95 || this.pos.y <= (this.activeTrail.finishElevM || 555)) {
        let nearestBase = this.world.manifest.baseAreas[0];
        let minBD = Infinity;
        for (const b of this.world.manifest.baseAreas) {
          const d = Math.hypot(x - b.x, z - b.z);
          if (d < minBD) { minBD = d; nearestBase = b; }
        }
        this.finished = true;
        this.finishBase =
          distToActiveEnd < 110 && this.activeTrail.targetBase
            ? this.activeTrail.targetBase
            : nearestBase.name;
        if (this.routeChain[this.routeChain.length - 1] !== this.finishBase) {
          this.routeChain.push(this.finishBase);
        }
      }
    }
  }
}
