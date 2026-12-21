import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.8 二阶临界阻尼弹簧 + 四元数 SLERP 高丝滑人物动作驱动引擎
 * - 向下兼容 V0.7 19 骨骼（spine/chest/head/arms/legs + board_root）
 * - 原生自动识别并驱动 V0.8 36–40 精细骨骼（spine_01/02/03/chest、neck_01/02、clavicle_L/R、fingers_L/R、toe_L/R 及 hood_tip/jacket_hem_L/R/pack_sway 次级惯性骨）
 * - 二阶弹簧阻尼提供 C1 连续加速度过渡，覆盖：直滑呼吸 / 地形膝盖微吸震 / 换刃起身释压入弯 / 深压反拧看弯心 / 高速抱团夹杖 / 搓雪拧胯后坐 / 腾空抓板 / 落地多关节弹性缓冲
 */

const _vTmp = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _qAdd = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'XYZ');

class Spring1D {
  constructor(val = 0, omega = 12, zeta = 0.92) {
    this.x = val;
    this.v = 0;
    this.omega = omega;
    this.zeta = zeta;
  }

  snap(val) {
    this.x = val;
    this.v = 0;
  }

  step(target, dt) {
    // 半隐式稳定二阶阻尼弹簧积分（小步长细分防高帧/低帧发散）
    const sub = dt > 0.02 ? 2 : 1;
    const h = dt / sub;
    const w = this.omega;
    const z = this.zeta;
    for (let i = 0; i < sub; i++) {
      const a = w * w * (target - this.x) - 2 * z * w * this.v;
      this.v += a * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

const MIRROR_NAME = (name) => {
  if (name.endsWith('_L')) return `${name.slice(0, -2)}_R`;
  if (name.endsWith('_R')) return `${name.slice(0, -2)}_L`;
  return name;
};

function parsePoseMap(rawPose) {
  const out = {};
  for (const [name, arr] of Object.entries(rawPose || {})) {
    out[name] = {
      pos: new THREE.Vector3(arr[0], arr[1], arr[2]),
      quat: new THREE.Quaternion(arr[3], arr[4], arr[5], arr[6]).normalize(),
    };
  }
  return out;
}

function buildMirroredSkiCarve(neutral, carve) {
  const out = {};
  for (const name of Object.keys(neutral)) {
    const srcName = MIRROR_NAME(name);
    const nSelf = neutral[name];
    const nSrc = neutral[srcName] || nSelf;
    const cSrc = carve[srcName] || nSrc;
    const dx = cSrc.pos.x - nSrc.pos.x;
    const dy = cSrc.pos.y - nSrc.pos.y;
    const dz = cSrc.pos.z - nSrc.pos.z;
    out[name] = {
      pos: new THREE.Vector3(nSelf.pos.x - dx, nSelf.pos.y + dy, nSelf.pos.z + dz),
      quat: new THREE.Quaternion(cSrc.quat.x, -cSrc.quat.y, -cSrc.quat.z, cSrc.quat.w).normalize(),
    };
  }
  return out;
}

function buildCounterSnowboardCarve(neutral, carve) {
  const out = {};
  for (const name of Object.keys(neutral)) {
    const n = neutral[name];
    const c = carve[name] || n;
    if (name === 'hips') {
      out[name] = {
        pos: new THREE.Vector3(n.pos.x + 0.135, c.pos.y + 0.012, n.pos.z + 0.02),
        quat: n.quat.clone(),
      };
    } else if (
      name === 'spine' || name.startsWith('spine_') || name === 'chest' ||
      name === 'neck' || name.startsWith('neck_') || name === 'head'
    ) {
      out[name] = {
        pos: n.pos.clone(),
        quat: new THREE.Quaternion(c.quat.x, -c.quat.y, -c.quat.z * 0.85, c.quat.w).normalize(),
      };
    } else if (name.startsWith('upper_arm_') || name.startsWith('clavicle_') || name.startsWith('shoulder_')) {
      out[name] = {
        pos: n.pos.clone(),
        quat: new THREE.Quaternion(-c.quat.x * 0.9, c.quat.y, c.quat.z, c.quat.w).normalize(),
      };
    } else if (
      name.startsWith('thigh_') || name.startsWith('shin_') ||
      name.startsWith('foot_') || name.startsWith('toe_')
    ) {
      out[name] = {
        pos: n.pos.clone(),
        quat: new THREE.Quaternion(c.quat.x, -c.quat.y * 0.6, c.quat.z * 0.85, c.quat.w).normalize(),
      };
    } else {
      out[name] = { pos: c.pos.clone(), quat: c.quat.clone() };
    }
  }
  return out;
}

export class RiderRigController {
  constructor(rigRoot, modelKey, rigSpec) {
    this.root = rigRoot;
    this.modelKey = modelKey;
    this.isSki = modelKey === 'rider-ski';
    this.bones = {};

    rigRoot.traverse((obj) => {
      if (obj.isBone) this.bones[obj.name] = obj;
      if (obj.isSkinnedMesh && obj.skeleton) {
        obj.frustumCulled = false;
        if (!this.skinnedMesh) this.skinnedMesh = obj;
        for (const b of obj.skeleton.bones) {
          if (b && b.name) this.bones[b.name] = b;
        }
      }
    });

    // V0.8 脚部防漂移 2-Bone 锚定（绑定姿态初始化一次，每次混合后强制锁紧 foot_L / foot_R 与 board_root，消除 3.4cm 漂移与穿地）
    this.applyFootLock = null;
    if (this.skinnedMesh?.skeleton) {
      const skel = this.skinnedMesh.skeleton;
      const board = skel.getBoneByName('board_root');
      const footL = skel.getBoneByName('foot_L');
      const footR = skel.getBoneByName('foot_R');
      if (board && footL && footR) {
        rigRoot.updateWorldMatrix(true, true);
        const locks = [footL, footR].map((foot) => {
          const local = board.worldToLocal(foot.getWorldPosition(new THREE.Vector3()));
          return { foot, local, scratch: local.clone() };
        });
        this.applyFootLock = () => {
          rigRoot.updateWorldMatrix(true, true);
          for (const { foot, local, scratch } of locks) {
            board.localToWorld(scratch.copy(local));
            if (foot.parent) {
              foot.position.copy(foot.parent.worldToLocal(scratch));
              foot.updateMatrixWorld(true);
            }
          }
        };
      }
    }

    const spec = rigSpec?.models?.[modelKey];
    const rawPoses = spec?.poses || {};
    this.neutral = parsePoseMap(rawPoses.neutral);
    this.carveR = parsePoseMap(rawPoses.carve || rawPoses.carve_R);
    this.carveL = rawPoses.carve_L
      ? parsePoseMap(rawPoses.carve_L)
      : this.isSki
      ? buildMirroredSkiCarve(this.neutral, this.carveR)
      : buildCounterSnowboardCarve(this.neutral, this.carveR);
    this.tuck = parsePoseMap(rawPoses.tuck);
    this.grabPose = rawPoses.air || rawPoses.grab ? parsePoseMap(rawPoses.air || rawPoses.grab) : null;

    // 兼容未写入 rigSpec 的次级/新增骨骼：记录其加载时默认局部变换作为 neutral
    for (const [bName, bObj] of Object.entries(this.bones)) {
      if (bName === 'board_root') continue;
      if (!this.neutral[bName]) {
        const rest = { pos: bObj.position.clone(), quat: bObj.quaternion.clone().normalize() };
        this.neutral[bName] = rest;
        this.carveR[bName] = { pos: rest.pos.clone(), quat: rest.quat.clone() };
        this.carveL[bName] = { pos: rest.pos.clone(), quat: rest.quat.clone() };
        this.tuck[bName] = { pos: rest.pos.clone(), quat: rest.quat.clone() };
      }
    }

    this.boneNames = Object.keys(this.neutral);
    this.spineBones = this.boneNames.filter((n) => n === 'spine' || n.startsWith('spine_'));
    this.neckBones = this.boneNames.filter((n) => n === 'neck' || n.startsWith('neck_'));
    this.ready = this.boneNames.length > 0 && Object.keys(this.bones).length > 0;

    // V0.8 二阶弹簧阻尼通道（C1 丝滑加减速 + 自然惯性回弹）
    this.spLean = new Spring1D(0, 12.5, 0.88);
    this.spTuck = new Spring1D(0, 11.0, 0.90);
    this.spBrake = new Spring1D(0, 13.0, 0.86);
    this.spAir = new Spring1D(0, 15.0, 0.82);
    this.spGrab = new Spring1D(0, 14.5, 0.82);
    this.spUnweight = new Spring1D(0, 14.0, 0.72);
    this.spSquash = new Spring1D(0, 15.5, 0.68);
    this.spLookY = new Spring1D(0, 11.5, 0.85);
    this.spSecondarySway = new Spring1D(0, 9.5, 0.52); // 次级衣摆/帽兜/背包柔和延迟摆动
    this.spSecondaryPitch = new Spring1D(0, 10.5, 0.55);
    this.spRecoil = new Spring1D(0, 18.0, 0.72); // V0.85 擦网/擦树护肩避让弹簧

    this.smLean = 0;
    this.smTuck = 0;
    this.smBrake = 0;
    this.smAir = 0;
    this.smGrab = 0;
    this.landSquash = 0;
    this.prevLeanSign = 0;
    this.unweightTimer = 0;
    this.prevGrounded = true;
    this.prevVy = 0;
    this.prevSpeed = 0;
    this.prevPoseQuats = new Map();
    this.time = 0;
  }

  snapFromPhysics(phys) {
    const lean = Math.max(-1, Math.min(1, phys.leanAngle * 1.95));
    this.spLean.snap(lean);
    this.spTuck.snap(phys.tuckAmount || 0);
    this.spBrake.snap(phys.brakeAmount || 0);
    this.spAir.snap(phys.grounded ? 0 : 1);
    this.spGrab.snap(phys.isGrabbing ? 1 : 0);
    this.spUnweight.snap(0);
    this.spSquash.snap(0);
    this.spLookY.snap(lean * 0.24);
    this.spSecondarySway.snap(0);
    this.spSecondaryPitch.snap(0);
    this.spRecoil.snap(0);
    this.unweightTimer = 0;
    this.prevGrounded = Boolean(phys.grounded);
    this.prevSpeed = phys.speed || 0;
    this.prevPoseQuats.clear();
    this.update(1 / 60, phys);
  }

  update(dt, phys) {
    if (!this.ready) return;
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 1 / 60));
    this.time += safeDt;

    // 1. 更新全部二阶弹簧阻尼通道
    const targetLean = Math.max(-1, Math.min(1, phys.leanAngle * 1.95));
    this.smLean = Math.max(-1.08, Math.min(1.08, this.spLean.step(targetLean, safeDt)));
    this.smTuck = Math.max(0, Math.min(1, this.spTuck.step(phys.tuckAmount || 0, safeDt)));
    this.smBrake = Math.max(0, Math.min(1, this.spBrake.step(phys.brakeAmount || 0, safeDt)));
    this.smAir = Math.max(0, Math.min(1, this.spAir.step(phys.grounded ? 0 : 1, safeDt)));
    this.smGrab = Math.max(0, Math.min(1, this.spGrab.step(phys.isGrabbing ? 1 : 0, safeDt)));

    // 2. 换刃起身释压（Up-unweighting）：跨过零点时触发自然 0.24s 起身过渡再顺滑压入新弯
    const curSign = Math.abs(targetLean) > 0.14 ? Math.sign(targetLean) : 0;
    if (curSign !== 0 && this.prevLeanSign !== 0 && curSign !== this.prevLeanSign && phys.grounded) {
      this.unweightTimer = 0.24;
    }
    if (curSign !== 0) this.prevLeanSign = curSign;
    if (this.unweightTimer > 0) this.unweightTimer = Math.max(0, this.unweightTimer - safeDt);
    const unweightTarget = this.unweightTimer > 0 ? Math.sin((this.unweightTimer / 0.24) * Math.PI) : 0;
    const smUnweight = Math.max(0, this.spUnweight.step(unweightTarget, safeDt));

    // 3. 落地多关节弹性吸震缓冲（Impact Compression + Follow-through）
    if (!this.prevGrounded && phys.grounded) {
      const impact = Math.max(0.32, Math.min(1.0, Math.abs(this.prevVy) / 8.0));
      this.spSquash.v += impact * 10.5;
    }
    this.prevGrounded = Boolean(phys.grounded);
    this.prevVy = phys.vel?.y || 0;
    this.landSquash = Math.max(0, Math.min(1.0, this.spSquash.step(0, safeDt)));

    // 4. 视线前瞻 & 次级衣摆/帽兜/雪包惯性响应
    const lookTarget = this.smLean * 0.26 - this.smBrake * this.smLean * 0.10;
    const smLookY = this.spLookY.step(lookTarget, safeDt);
    const speed = phys.speed || 0;
    const accel = (speed - this.prevSpeed) / safeDt;
    this.prevSpeed = speed;
    const speedFactor = Math.min(1, speed / 20);
    const secSway = this.spSecondarySway.step(-this.spLean.v * 0.08 - this.smLean * 0.14, safeDt);
    const secPitch = this.spSecondaryPitch.step(Math.max(-0.25, Math.min(0.30, -accel * 0.014 + speedFactor * 0.14)), safeDt);
    // V0.85 擦网/擦树护肩微缩避让信号（带左右侧别）
    const recoilTarget = (phys.collisionRecoilTimer || 0) > 0 ? (phys.collisionRecoilSide || 1) : 0;
    const smRecoil = this.spRecoil.step(recoilTarget, safeDt);
    const absRecoil = Math.min(1, Math.abs(smRecoil));

    // 5. 地形颠簸膝盖微吸震（Terrain Suspension）与自然滑雪呼吸节律
    const absLean = Math.min(1, Math.abs(this.smLean));
    const carvePose = this.smLean >= 0 ? this.carveR : this.carveL;
    const carveW = Math.min(1.0, absLean * (1 - this.smTuck * 0.42) * (1 - smUnweight * 0.22));
    const terrainRipple = phys.grounded
      ? (Math.sin(this.time * (9.2 + speedFactor * 6.5)) * 0.55 + Math.sin(this.time * (15.4 + speedFactor * 8.0)) * 0.45) * 0.011 * speedFactor
      : 0;
    const legCompressW = Math.min(
      1.0,
      Math.max(
        this.smTuck,
        this.landSquash * 0.92,
        this.smBrake * 0.58,
        this.smAir * 0.54,
        Math.max(0, -terrainRipple * 6.5) * 0.18
      )
    );
    const upperTuckW = Math.min(1.0, Math.max(this.smTuck, this.landSquash * 0.52));

    const breathe = Math.sin(this.time * (2.5 + speedFactor * 2.1));
    const unweightRise = smUnweight * 0.056;
    const spineSplit = 1 / Math.max(1, this.spineBones.length);
    const neckSplit = 1 / Math.max(1, this.neckBones.length);

    // 保持 board_root 永远稳稳贴地
    const boardRoot = this.bones.board_root;
    if (boardRoot) {
      boardRoot.position.set(0, 0, 0);
      boardRoot.quaternion.identity();
    }

    // 6. 逐骨骼 SLERP 状态融合树 + 次级动效
    const frameSmooth = 1 - Math.exp(-32 * safeDt);
    for (const name of this.boneNames) {
      const bone = this.bones[name];
      if (!bone) continue;
      const n = this.neutral[name];
      const c = carvePose[name] || n;
      const tk = this.tuck[name] || n;

      const isLower =
        name === 'hips' || name.startsWith('thigh_') || name.startsWith('shin_') ||
        name.startsWith('foot_') || name.startsWith('toe_');
      const isSpine = name === 'spine' || name.startsWith('spine_');
      const isNeck = name === 'neck' || name.startsWith('neck_');
      const isArm =
        name.startsWith('clavicle_') || name.startsWith('shoulder_') ||
        name.startsWith('upper_arm_') || name.startsWith('forearm_') ||
        name.startsWith('hand_') || name.startsWith('fingers_');
      const isSecondary = name === 'hood_tip' || name.startsWith('jacket_hem_') || name === 'pack_sway';

      // 基底位姿：neutral -> carve（四元数 SLERP）
      _vTmp.copy(n.pos).lerp(c.pos, carveW);
      _qTmp.copy(n.quat).slerp(c.quat, carveW);

      // 叠加抱团 / 落地缓冲 / 搓雪 / 膝盖吸震压缩
      const compW = isLower ? legCompressW : upperTuckW;
      if (compW > 0.001) {
        _vA.copy(n.pos).lerp(tk.pos, compW);
        if (name === 'hips') {
          _vTmp.y = THREE.MathUtils.lerp(_vTmp.y, _vA.y, compW);
          _vTmp.z = THREE.MathUtils.lerp(_vTmp.z, _vA.z, compW);
          _vTmp.x = THREE.MathUtils.lerp(_vTmp.x, _vA.x, compW * 0.55);
        } else {
          _vTmp.lerp(_vA, compW);
        }
        _qTmp.slerp(tk.quat, compW);
      }

      // V0.8 37 骨 air/grab 原生关键帧融合（起跳腾空轻入 air，按 E 抓板满额贴合手抓板沿）
      const airGrabW = Math.min(1.0, Math.max(this.smGrab, this.smAir * 0.42));
      if (this.grabPose && airGrabW > 0.005 && this.grabPose[name]) {
        _vTmp.lerp(this.grabPose[name].pos, airGrabW);
        _qTmp.slerp(this.grabPose[name].quat, airGrabW);
      }

      // 精细滑雪生物力学微动叠加
      if (name === 'hips') {
        _vTmp.y += unweightRise + terrainRipple + breathe * 0.007;
        if (this.smBrake > 0.01) {
          _vTmp.z -= this.smBrake * 0.055;
          _vTmp.y -= this.smBrake * 0.028;
        }
        if (this.smAir > 0.01 && (phys.airTime || 0) < 0.14) {
          _vTmp.y += 0.04 * this.smAir;
        }
      } else if (isSpine) {
        // 多节柔性脊柱平滑分摊：弯心反拧（Counter-rotation）+ 呼吸 + 落地前倾 + 擦网避让微倾 + 抓板俯身
        const counterRot = -this.smLean * 0.14 * spineSplit;
        const brakeTwist = this.smBrake * (this.smLean >= 0 ? -0.30 : 0.30) * spineSplit;
        const grabPitch = this.grabPose ? 0 : this.smGrab * 0.36 * spineSplit;
        const landPitch = this.landSquash * 0.18 * spineSplit;
        const recoilLean = -smRecoil * 0.22 * spineSplit;
        _eTmp.set((breathe * 0.024 + landPitch + grabPitch), counterRot + brakeTwist, recoilLean);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (name === 'chest') {
        const counterRot = -this.smLean * 0.10;
        const brakeCounter = this.smBrake * (this.smLean >= 0 ? -0.22 : 0.22);
        const grabTwist = this.grabPose ? 0 : this.smGrab * 0.24;
        _eTmp.set(breathe * 0.02, counterRot + brakeCounter + grabTwist, 0);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (isNeck) {
        _eTmp.set(-this.smTuck * 0.05 * neckSplit, smLookY * 0.45 * neckSplit, 0);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (name === 'head') {
        const headShare = this.neckBones.length > 0 ? 0.55 : 1.0;
        const lookX = -this.smTuck * 0.09 + this.smAir * 0.10;
        _eTmp.set(lookX, smLookY * headShare, -this.smLean * 0.06);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (isArm) {
        const isL = name.endsWith('_L');
        const sgn = isL ? 1 : -1;
        const sway = Math.sin(this.time * 3.5 + (isL ? 0 : Math.PI)) * 0.032 * (1 - this.smTuck);
        let ax = 0, ay = 0, az = 0;

        if (name.startsWith('clavicle_') || name.startsWith('shoulder_')) {
          az += sgn * (absLean * 0.08 + this.smBrake * 0.10 - this.smTuck * 0.06);
          // 擦碰侧锁骨自然上耸微缩护肩
          if ((smRecoil < -0.05 && isL) || (smRecoil > 0.05 && !isL)) {
            az += -sgn * absRecoil * 0.28;
            ax += absRecoil * 0.18;
          }
        } else if (name.startsWith('upper_arm_')) {
          ax += sway;
          // 擦碰侧手臂收拢护胸，另一侧自然展开维持平衡
          if ((smRecoil < -0.05 && isL) || (smRecoil > 0.05 && !isL)) {
            ax += 0.36 * absRecoil;
            az += -sgn * 0.38 * absRecoil;
          } else if (absRecoil > 0.05) {
            az += sgn * 0.22 * absRecoil;
          }
          // 压弯外侧臂自然低掠平衡
          const isInsideArm = (this.smLean > 0 && !isL) || (this.smLean < 0 && isL);
          if (absLean > 0.08 && !this.isSki) {
            az += isInsideArm ? -sgn * absLean * 0.12 : sgn * absLean * 0.16;
          }
          if (this.smBrake > 0.02) {
            ax += -0.26 * this.smBrake;
            az += sgn * 0.30 * this.smBrake;
          }
          if (this.smAir > 0.02) {
            az += sgn * 0.34 * this.smAir;
          }
          if (!this.grabPose && this.smGrab > 0.02 && name === 'upper_arm_R') {
            ax += 0.55 * this.smGrab;
            az += -0.45 * this.smGrab;
          }
        } else if (name.startsWith('forearm_')) {
          ax += sway * 0.6;
          if (!this.grabPose && this.smGrab > 0.02 && name === 'forearm_R') {
            ax += 0.42 * this.smGrab;
          }
        } else if (name.startsWith('fingers_')) {
          ax += (this.smGrab * 0.45 + absLean * 0.12);
        }

        if (Math.abs(ax) + Math.abs(ay) + Math.abs(az) > 0.0005) {
          _eTmp.set(ax, ay, az);
          _qAdd.setFromEuler(_eTmp);
          _qTmp.multiply(_qAdd);
        }
      } else if (isSecondary) {
        // 次级衣摆 / 帽兜 / 背包随速度风压、转弯离心力与颠簸轻盈摆动
        const flutter = Math.sin(this.time * (11.5 + speedFactor * 9.0) + (name.endsWith('_R') ? 1.4 : 0)) * 0.045 * speedFactor;
        _eTmp.set(secPitch + flutter, secSway * 0.6, secSway);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      }

      // 帧间最终四元数微平滑，彻底根除一切跳帧微抖
      let prevQ = this.prevPoseQuats.get(name);
      if (!prevQ) {
        prevQ = _qTmp.clone();
        this.prevPoseQuats.set(name, prevQ);
      } else {
        prevQ.slerp(_qTmp, frameSmooth);
      }

      bone.position.copy(_vTmp);
      bone.quaternion.copy(prevQ);
    }

    // 全部 37 骨融合完毕后执行脚部防漂移锁定，确保过渡全周期雪鞋与雪板严丝合缝零穿地
    if (this.applyFootLock) {
      this.applyFootLock();
    }
  }
}
