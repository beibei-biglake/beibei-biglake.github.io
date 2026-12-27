import {beginTransfer,transferSteering,transferGlide,stationBounds} from './lift-transfer.js';
import {queueParkJump} from './park-surface.js';
import {samplePiste} from './piste-index.js';
import {PisteTracker} from './piste-tracker.js';
import {timingZone} from './piste-distance.js';
import {beginFreestyle,makeFreestyleAction,makeFreestyleState,resetFreestyle,updateFreestyle} from './freestyle-motion.js';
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
    // Snowboard stance is a visual/gameplay state. 1 is the starting stance,
    // -1 is switch. The blend keeps a stance change readable instead of
    // snapping the rider through the board.
    this.stanceTarget = 1;
    this.stanceBlend = 0;
    this.stanceAutoTimer = 0;
    this.crashTimer = 0;
    this.netBounceTimer = 0;
    this.netCatchTimer = 0;
    this.netCatchPushX = 0;
    this.netCatchPushZ = 0;
    this.netCatchTargetYaw = 0;
    this.netGrazeCooldown = 0;
    this.collisionRecoilTimer = 0;
    this.collisionRecoilSide = 0; // -1 左侧擦碰护肩, +1 右侧擦碰护肩
    this.collisionEvent = null;   // 每帧单次事件 { type, intensity, side } 供音频/震屏/粒子消费
    this.inPowderZone = false;
    this.isGrabbing = false;
    this.action = makeFreestyleAction();
    this.freestyle = makeFreestyleState();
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

    this.tracker=new PisteTracker(world);
    this.resetToTrail(world.heroTrail.id);
  }

  setBoardType(type) {
    if (!BOARD_PROFILES[type]) return;
    this.boardType = type;
    this.profile = BOARD_PROFILES[type];
    if (type !== 'snowboard') {
      this.stanceTarget = 1;
      this.stanceBlend = 0;
      this.stanceAutoTimer = 0;
      this.action.stanceAuto = 0;
    }
  }

  resetToSummit() {
    this.resetToTrail(this.activeTrail?.id || this.world.heroTrail.id);
  }

  resetToTrail(trailId,practiceGate=null,shortTransfer=false) {
    const tr = this.world.trails.find((t) => t.id === trailId) || this.world.heroTrail;
    this.activeTrail = tr;
    this.currentTrail = tr;
    const lane=!this.activeMission&&this.world.transferLanes?.find(l=>l.dock.link===tr.id);
    const pts = tr.points;
    const p0 = pts[0];
    const p1 = pts[2] || pts[1];
    this.practiceGate=practiceGate&&this.world.arJunctionsByTrail.get(tr.id)?.includes(practiceGate)?practiceGate:null;
    if(this.practiceGate){
      // Face the opening on the approach chord. Skip a previous fork if
      // it also falls within the 76 m lead-in to the requested junction.
      const m=practiceGate.distM;
      const entry=samplePiste(this.world,tr,Math.max(0,m-76));
      const turn=samplePiste(this.world,tr,m);
      this.spawnAt(entry.x,entry.z,Math.atan2(turn.x-entry.x,turn.z-entry.z),9);
      this.tracker.skipThrough=m-.1;
    }else if(lane){
      beginTransfer(this,lane,shortTransfer);
    }else{
      this.spawnAt(p0[0],p0[2],Math.atan2(p1[0]-p0[0],p1[2]-p0[2]),4.8);
    }
    this.startElev = this.pos.y;
    this.verticalDrop = 0;
    this.runDistanceM = 0;
    this.maxSpeedReached = 0;
    this.elapsedSec = 0;
    this.finished = false;
    this.finishBase = '';
    this.visitedJunctions.clear();
    this.routeChain = [this.practiceGate?'岔口练习':tr.startLift || '起点发车台', tr.name];
    this.breadcrumb = [[this.pos.x, this.pos.z]];
    this.lastCheckpoint = {x:this.pos.x,z:this.pos.z,yaw:this.heading,label:this.practiceGate?.name||tr.name+'起点'};
    this.offTrailHint = null;
  }

  /**
   * V0.85 从 7 大主力索道上站出口（4.8m 净宽平台前）推板出发
   */
  resetToLiftExit(exitObj) {
    if (!exitObj) {
      this.resetToTrail(this.world.heroTrail.id);
      return;
    }
    this.resetToTrail(exitObj.primaryTrailId || this.world.heroTrail.id);
    this.spawnAt(exitObj.spawnX, exitObj.spawnZ, exitObj.exitYaw, 3.6);
    this.startElev = this.pos.y;
    this.departure=exitObj.approachLengthM ? exitObj:null;
    this.routeChain = [exitObj.title, this.activeTrail.name];
    this.breadcrumb = [[this.pos.x, this.pos.z]];
    this.lastCheckpoint = { x: exitObj.spawnX, z: exitObj.spawnZ, yaw: exitObj.exitYaw, label: exitObj.title, departure:this.departure };
    this.offTrailHint = null;
  }

  rewindToLastJunction() {
    if(this.practiceGate)return this.resetToTrail(this.activeTrail.id,this.practiceGate);
    if (!this.lastCheckpoint) {
      this.resetToSummit();
      return;
    }
    this.spawnAt(this.lastCheckpoint.x, this.lastCheckpoint.z, this.lastCheckpoint.yaw, 4.0);
    this.departure=this.lastCheckpoint.departure||null;
    this.currentTrail=this.lastCheckpoint.trail||this.activeTrail;
    this.offTrailHint = null;
    this.finished = false;
  }

  resetToPowderZone() {
    this.practiceGate=null;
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
    this.lastCheckpoint = { trail:this.currentTrail, x: pz.start[0], z: pz.start[2], yaw: pz.yaw, label: '树林粉雪区入口' };
    this.offTrailHint = null;
    this.inPowderZone = true;
  }

  spawnAt(x, z, yaw, initSpeed = 3.5) {
    this.departure=null;
    this.transfer=null;
    this.tracker.reset();
    this.upcomingJunction=this.lookaheadJunction=null;
    this.inPowderZone=false;
    this.parkPop=null;
    this.boxSlide=0;
    this.onBox=false;
    this.isGrabbing=false;
    resetFreestyle(this.action,this.freestyle);
    const y = (this.world.supportHeight||this.world.getHeight)(x, z);
    this.pos.set(x, y, z);
    this.heading = yaw;
    this.vel.set(Math.sin(yaw) * initSpeed, 0, Math.cos(yaw) * initSpeed);
    this.world.getNormal(x, z, this.normal);
    this.grounded = true;
    this.airTime = 0;
    this.leanAngle = 0;
    this.airSpinAngle = 0;
    this.spinRate = 0;
    this.stanceTarget = 1;
    this.stanceBlend = 0;
    this.stanceAutoTimer = 0;
    this.crashTimer = 0;
    this.netBounceTimer = 0;
    this.netCatchTimer = 0;
    this.netGrazeCooldown = 0;
    this.collisionRecoilTimer = 0;
    this.collisionRecoilSide = 0;
    this.collisionEvent = null;
    this.speed = initSpeed;
  }

  step(dt, input) {
    const p = this.profile;
    if (this.stanceAutoTimer > 0) this.stanceAutoTimer = Math.max(0, this.stanceAutoTimer - dt);
    this.action.stanceAuto = this.stanceAutoTimer > 0 ? 1 : 0;
    const stanceBlendTarget = this.boardType === 'snowboard' && this.stanceTarget < 0 ? 1 : 0;
    // A switch landing is a weight transfer, not a snap-turn. Give the hips
    // and boots roughly half a second to settle onto the new leading foot.
    this.stanceBlend += (stanceBlendTarget - this.stanceBlend) * (1 - Math.exp(-4.8 * dt));
    this.action.stance = this.stanceTarget || 1;
    this.action.stanceBlend = this.stanceBlend;
    this.action.switch = this.stanceTarget < 0 ? 1 : 0;
    if (!this.finished) this.elapsedSec += dt;
    if (this.netBounceTimer > 0) this.netBounceTimer = Math.max(0, this.netBounceTimer - dt);
    if (this.netGrazeCooldown > 0) this.netGrazeCooldown = Math.max(0, this.netGrazeCooldown - dt);
    if (this.collisionRecoilTimer > 0) this.collisionRecoilTimer = Math.max(0, this.collisionRecoilTimer - dt);
    this.collisionEvent = null;

    // V0.85 大角度正面撞网：0.35s 柔性防护网弹性兜停缓冲 + 柔和推回雪道内 2m + 板头顺坡对齐（绝不卡网/倒车/抖动）
    if (this.netCatchTimer > 0) {
      const prevT = this.netCatchTimer;
      this.netCatchTimer = Math.max(0, this.netCatchTimer - dt);
      const prog = 1 - this.netCatchTimer / 0.35; // 0..1
      // 前 0.14s 弹性吸能减速，后 0.21s 柔和弹性推回雪道内 2m
      if (prog < 0.40) {
        this.vel.multiplyScalar(Math.max(0, 1 - 10.5 * dt));
      } else {
        const pushSpd = 7.2 * Math.sin(((prog - 0.40) / 0.60) * Math.PI);
        const downX = Math.sin(this.netCatchTargetYaw);
        const downZ = Math.cos(this.netCatchTargetYaw);
        this.vel.x = this.netCatchPushX * pushSpd + downX * (2.6 * prog);
        this.vel.z = this.netCatchPushZ * pushSpd + downZ * (2.6 * prog);
      }
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      this.pos.y = this.world.getHeight(this.pos.x, this.pos.z);
      // 最短角差平滑将板头顺向下坡方向
      let dYaw = this.netCatchTargetYaw - this.heading;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      this.heading += dYaw * Math.min(1, dt * 8.5);
      this.leanAngle *= Math.max(0, 1 - 9 * dt);
      this.carveIntensity = prevT > 0.16 ? 1.35 : 0.4;
      this.speed = Math.hypot(this.vel.x, this.vel.z);
      updateFreestyle(this,this.freestyle,this.action,dt);
      if (this.specialZones) this.specialZones.update(dt, this, input);
      return;
    }

    // 摔倒恢复缓冲（1.0s 流畅自动起身）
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
      updateFreestyle(this,this.freestyle,this.action,dt);
      return;
    }

    const assist=this.transfer?transferSteering(this,input):0;
    const steer = assist||((input.left ? 1 : 0) - (input.right ? 1 : 0)); // 左转 +yaw，右转 -yaw
    const tuck = input.up ? 1 : 0;
    const brake = input.down ? 1 : 0;

    this.tuckAmount += (tuck - this.tuckAmount) * Math.min(1, dt * 8);
    this.brakeAmount += (brake - this.brakeAmount) * Math.min(1, dt * 10);

    // 采样脚下坡面法线、雪质与树林粉雪区状态
    this.world.getNormal(this.pos.x, this.pos.z, this.normal);
    const surf = this.world.getSurfaceInfo(this.pos.x, this.pos.z);
    const offPisteFactor = 1 - surf.piste;
    this.inPowderZone = Boolean(this.specialZones && this.specialZones.isInPowderZone(this.pos.x, this.pos.z));
    this.isGrabbing = !this.grounded && (Boolean(input.grab) || this.action.grab > .44);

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
      if(this.transfer){
        vFwd=transferGlide(this,dt,vFwd);
        if(vFwd===0)vLat=0;
      }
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
      const nextGroundY = (this.world.supportHeight||this.world.getHeight)(nextX, nextZ);

      // 主动起跳或高速冲过坡肩自然腾空
      const parkJumpQueued = Boolean(input.jump && this.speed > 3 && queueParkJump(this,nextX,nextZ));
      if (parkJumpQueued) beginFreestyle(this,this.freestyle,this.action,steer,brake);
      if (input.jump && this.speed > 3 && !parkJumpQueued) {
        beginFreestyle(this,this.freestyle,this.action,steer,brake);
        this.grounded = false;
        this.vel.y = p.jumpVel + Math.max(0, (nextGroundY - this.pos.y) / dt) * 0.25;
        this.pos.set(nextX, Math.max(nextGroundY + 0.15, this.pos.y + this.vel.y * dt), nextZ);
        this.airTime = 0;
        this.airSpinAngle = this.freestyle.spinKick || 0;
        this.spinRate = this.freestyle.spinRate || 0;
      } else {
        const slopeDrop = this.pos.y - nextGroundY;
        const ballisticDrop = 0.5 * 14.8 * dt * dt + Math.max(0, -this.vel.y) * dt;
        if (this.speed > 15 && slopeDrop > ballisticDrop + 0.45) {
          // 冲出陡坡唇口自然飞跃
          beginFreestyle(this,this.freestyle,this.action,steer,brake);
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
      // Air steering is deliberately lighter than snow steering. The rider can
      // nudge the landing line with A/D without turning every jump into a spin.
      if (input.airSteer !== false) {
        // Give a snowboard roughly two fifths of a turn per second at full
        // input. The old value was too timid to correct a landing line on a
        // short jump, while this remains far below the grounded turn rate.
        const airTurn = this.boardType === 'snowboard' ? .30 : .20;
        this.heading += steer * p.turnRate * airTurn * dt;
        const airSpeed = Math.hypot(this.vel.x, this.vel.z);
        if (airSpeed > .15 && Math.abs(steer) > .01) {
          const airFwdX = Math.sin(this.heading);
          const airFwdZ = Math.cos(this.heading);
          const blend = Math.min(1, dt * (this.boardType === 'snowboard' ? 2.25 : 1.7));
          this.vel.x += (airFwdX * airSpeed - this.vel.x) * blend;
          this.vel.z += (airFwdZ * airSpeed - this.vel.z) * blend;
        }
      }
      // A/D is a landing-line correction in the air, not a hidden 180
      // button. Authored shifty / spin cues still use spinRate for a real
      // rotation, while ordinary steering stays around 1.6 rad/s. The
      // deterministic park ghost explicitly disables air steering and keeps
      // its authored high-spin line for benchmark timing and scoring.
      const scriptedSpin = input.airSteer === false ? 4.2 : 1.6;
      this.airSpinAngle += (steer * scriptedSpin + this.spinRate) * dt;
      this.pos.x += this.vel.x * dt;
      this.pos.y += this.vel.y * dt;
      this.pos.z += this.vel.z * dt;

      const groundY = (this.world.supportHeight||this.world.getHeight)(this.pos.x, this.pos.z);
      if (this.pos.y <= groundY) {
        this.pos.y = groundY;
        this.grounded = true;
        const landingSpin = this.airSpinAngle;
        const spinAbs = Math.abs(landingSpin);
        const airSpeed = Math.hypot(this.vel.x, this.vel.z);
        const boardTravelDot = airSpeed > .25
          ? (Math.sin(this.heading) * this.vel.x + Math.cos(this.heading) * this.vel.z) / airSpeed
          : 1;
        // Prefer the actual downhill travel vector when deciding which foot
        // leads. This catches a shifty or a manually corrected landing even
        // when the accumulated spin angle is no longer an exact 180.
        // Only a genuinely reverse landing should change stance. A shallow
        // diagonal carve can put the deck sideways for a frame, but it should
        // never make the rider visually unwind through a surprise 180.
        const facingAway = (spinAbs > Math.PI * .72 && Math.cos(landingSpin) < -.45)
          || boardTravelDot < -.62;
        if (this.boardType === 'snowboard' && this.airTime > .35) {
          const takeoffStance = this.freestyle.stanceAtTakeoff || this.stanceTarget || 1;
          const desiredStance = facingAway ? -takeoffStance : takeoffStance;
          if (desiredStance !== this.stanceTarget) {
            this.stanceTarget = desiredStance;
            this.stanceAutoTimer = .85;
            this.action.stanceAuto = 1;
          }
        }
        // 落地对齐转体角度（保留 360° 倍数容错）
        const rem = Math.abs(((this.airSpinAngle % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
        if (this.airTime > 0.35 && rem < 2.2 && Math.abs(this.airSpinAngle) > 1.1) {
          // 大角度横着拍地减速缓冲
          this.vel.x *= 0.62;
          this.vel.z *= 0.62;
        }
        this.airSpinAngle = 0;
        this.spinRate = 0;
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

    this.world.startArea?.slide(this);
    // V0.85 丝滑自然 B-Net 护网碰撞（小角度切向导流滑出 vs 大角度 0.35s 柔性兜网回弹）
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
      const minClear = 1.42;
      if (dist < minClear) {
        const pushNx = seg.nx;
        const pushNz = seg.nz;
        // 统一推离网面，绝不穿网
        this.pos.x = cx + pushNx * (minClear + 0.12);
        this.pos.z = cz + pushNz * (minClear + 0.12);
        this.pos.y = Math.max(this.pos.y, this.world.getHeight(this.pos.x, this.pos.z));

        const vn = this.vel.x * pushNx + this.vel.z * pushNz;
        const spdNow = Math.hypot(this.vel.x, this.vel.z);
        if (vn < -0.25 && spdNow > 0.6) {
          const sinGraze = Math.max(0, Math.min(1, -vn / spdNow));
          const grazeDeg = Math.asin(sinGraze) * (180 / Math.PI);
          // 判定护网位于滑手左侧 (-1) 还是右侧 (+1)，驱动 37 骨内侧缩肩避让
          const fwdX = Math.sin(this.heading), fwdZ = Math.cos(this.heading);
          const rightX = -fwdZ, rightZ = fwdX;
          const netSide = (rightX * (-pushNx) + rightZ * (-pushNz)) >= 0 ? 1 : -1;

          if (grazeDeg < 50) {
            // 小角度擦网（<50°）：丝滑切向导流！保留 74%–85% 切向速度 + 柔和脱离法向分量 + 顺势微偏板头
            const tx = -pushNz;
            const tz = pushNx;
            const rawVt = this.vel.x * tx + this.vel.z * tz;
            const keepRatio = 0.85 - (grazeDeg / 50) * 0.11;
            const vt = rawVt * keepRatio;
            const offPush = Math.min(2.6, Math.max(1.15, -vn * 0.24));
            this.vel.x = tx * vt + pushNx * offPush;
            this.vel.z = tz * vt + pushNz * offPush;

            // 平滑微偏板头脱离护网（绝不生硬跳变或卡墙）
            const glideYaw = Math.atan2(this.vel.x, this.vel.z);
            let dYaw = glideYaw - this.heading;
            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
            this.heading += dYaw * 0.42;

            const intensity = Math.max(0.35, Math.min(1.0, spdNow / 16));
            this.carveIntensity = Math.max(this.carveIntensity, 1.38);
            this.collisionRecoilTimer = 0.30;
            this.collisionRecoilSide = netSide;
            if (this.netGrazeCooldown <= 0) {
              this.netGrazeCooldown = 0.22;
              this.netBounceTimer = 0.95;
              this.collisionEvent = { type: 'net-graze', intensity, side: netSide, shakeSec: 0.16 };
            }
          } else {
            // 大角度正面硬撞护网（>=50°）：0.35s 柔性防护网弹性兜停缓冲 + 回推雪道内 2m + 顺下坡对齐
            this.netCatchTimer = 0.35;
            this.netCatchPushX = pushNx;
            this.netCatchPushZ = pushNz;
            // 计算当前坡面下坡方向 + 沿网向前的顺畅脱困朝向
            this.world.getNormal(this.pos.x, this.pos.z, this.normal);
            let downX = this.normal.x + pushNx * 0.65;
            let downZ = this.normal.z + pushNz * 0.65;
            if (Math.hypot(downX, downZ) < 0.05) { downX = pushNx; downZ = pushNz; }
            this.netCatchTargetYaw = Math.atan2(downX, downZ);

            this.vel.multiplyScalar(0.32);
            this.carveIntensity = 1.5;
            this.netBounceTimer = 1.35;
            this.collisionRecoilTimer = 0.40;
            this.collisionRecoilSide = netSide;
            this.collisionEvent = { type: 'net-catch', intensity: 1.0, side: netSide, shakeSec: 0.26 };
            break;
          }
        }
      }
    }

    // O(1) 树木空间哈希碰撞（轻擦切线滑偏 + 树冠抖雪 vs 正面高速撞树 1s 流畅起身）
    const nearbyTrees = this.world.queryNearbyTrees(this.pos.x, this.pos.z, 2.2);
    for (const tr of nearbyTrees) {
      const minR = 0.92 + tr.scale * 0.26;
      if (tr.dist < minR && tr.dist > 0.001) {
        const nx = (this.pos.x - tr.x) / tr.dist;
        const nz = (this.pos.z - tr.z) / tr.dist;
        this.pos.x = tr.x + nx * (minR + 0.12);
        this.pos.z = tr.z + nz * (minR + 0.12);
        this.pos.y = this.world.getHeight(this.pos.x, this.pos.z);

        const impact = -(this.vel.x * nx + this.vel.z * nz);
        const fwdX = Math.sin(this.heading), fwdZ = Math.cos(this.heading);
        const rightX = -fwdZ, rightZ = fwdX;
        const treeSide = (rightX * (-nx) + rightZ * (-nz)) >= 0 ? 1 : -1;

        if (impact > 11.8 && !this.inPowderZone) {
          // 正面高速撞树：1.0s 短促摔倒流畅自动起身
          this.crashTimer = 1.0;
          this.vel.set(nx * 2.2, 0, nz * 2.2);
          this.collisionRecoilTimer = 0.45;
          this.collisionRecoilSide = treeSide;
          this.collisionEvent = { type: 'tree-crash', intensity: 1.0, side: treeSide, shakeSec: 0.28 };
        } else {
          // 低速/侧面擦树：沿树干切线平滑滑偏，保留 ~68% 切向速度 + 护肩微缩 + 扬雪抖落
          const tx = -nz, tz = nx;
          const vt = (this.vel.x * tx + this.vel.z * tz) * 0.68;
          const off = Math.max(1.6, impact * 0.35);
          this.vel.x = tx * vt + nx * off;
          this.vel.z = tz * vt + nz * off;
          this.carveIntensity = 1.35;
          this.collisionRecoilTimer = 0.26;
          this.collisionRecoilSide = treeSide;
          if (!this.collisionEvent) {
            this.collisionEvent = {
              type: 'tree-brush',
              intensity: Math.max(0.35, Math.min(0.9, impact / 11)),
              side: treeSide,
              shakeSec: 0.14,
              pos: [tr.x, tr.y + 3.2, tr.z],
            };
          }
        }
      }
    }

    // 特色玩法区（粉雪穿林 + 地形公园跳台/箱子/空中转体抓板）
    if (this.specialZones) {
      this.specialZones.update(dt, this, input);
    }

    stationBounds(this);
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.speed > this.maxSpeedReached) this.maxSpeedReached = this.speed;
    if (!this.finished) this.runDistanceM += this.speed * dt;
    this.verticalDrop = Math.max(this.verticalDrop, Math.max(0, this.startElev - this.pos.y));

    // Re-evaluate after the physical transition so the landing frame leaves
    // the grab pose cleanly instead of carrying one stale airborne sample.
    this.isGrabbing = !this.grounded && (Boolean(input.grab) || this.action.grab > .44);
    updateFreestyle(this,this.freestyle,this.action,dt);

    // 记录轨迹面包屑（每 18m 记一点）
    this.breadcrumbAcc += this.speed * dt;
    if (this.breadcrumbAcc >= 18) {
      this.breadcrumbAcc = 0;
      this.breadcrumb.push([this.pos.x, this.pos.z]);
      if (this.breadcrumb.length > 600) this.breadcrumb.shift();
    }

    // Follow the skier at 60 Hz; keep the original scoring interval.
    this.tracker.step(this,dt,-steer);
    this.trailCheckAcc += dt;
    if (this.trailCheckAcc >= 0.14) {
      this.trailCheckAcc = 0;
      this.updateTopologyAwareness();
    }
  }

  updateTopologyAwareness() {
    const x = this.pos.x;
    const z = this.pos.z;

    const course=this.tracker.course;
    this.upcomingJunction=this.lookaheadJunction=null;
    if(course&&!this.inPowderZone&&!this.departure&&course.distance<course.trail.halfWidth+6){
      const upcoming=this.world.arJunctionsByTrail.get(course.trail.id);
      for(const j of upcoming||[]){
        const left=j.distM-course.along;
        if(j.distM<=this.tracker.skipThrough||left< -5)continue;
        if(left<=25&&j.code&&!this.visitedJunctions.has(j.id)){
          this.visitedJunctions.add(j.id);
          const tag=j.code+' '+j.name.split('（')[0];
          if(this.routeChain.at(-1)!==tag)this.routeChain.push(tag);
        }
        if(left<=950){
          this.lookaheadJunction={junction:j,distM:Math.max(0,Math.round(left))};
          if(left<=265)this.upcomingJunction=this.lookaheadJunction;
        }
        break;
      }
    }

    // The start trail still controls timing, including after a turn.
    const activeEnd = this.activeTrail.points[this.activeTrail.points.length - 1];
    const distToActiveEnd = Math.hypot(x - activeEnd[0], z - activeEnd[2]);
    const trainingEnd=this.practiceGate&&this.grounded&&this.runDistanceM>96&&
      (distToActiveEnd<38||this.world.manifest.baseAreas.some(b=>Math.hypot(x-b.x,z-b.z)<60));
    // Small access lanes are untimed. The original 95 m finish radius
    // would otherwise end them before the first boarding prompt.
    const link=!this.activeMission&&!this.practiceGate&&this.world.liftDocks?.some(d=>
      !d.upper&&(this.activeTrail.id===d.link||this.activeTrail.id===d.access));
    if (!link&&!this.finished && (trainingEnd||timingZone(this.activeTrail,this.verticalDrop,this.pos.y,distToActiveEnd,this.grounded,this.pos))) {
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
