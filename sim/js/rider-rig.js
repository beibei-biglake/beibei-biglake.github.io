import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.7 19 骨骼物理驱动人物动作控制器（单板 + 双板通用）
 * 严格遵循 rig-spec.json 的父局部绝对位姿（pos + quat XYZW），保持 board_root 固定贴地 y=0，
 * 支持 7 种 60Hz 弹簧阻尼连续动作：直滑呼吸 / 左右双侧立刃压弯 / 换刃起身释压 / 高速抱团夹杖 / 搓雪后坐 / 腾空抓板 / 落地弹性缓冲。
 */

const _vTmp = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _qAdd = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'XYZ');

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

/**
 * 为双板构建 YZ 平面对称镜像压弯姿态（实现左/右双向零滑脚精准压刃）
 */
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

/**
 * 为单板构建反侧（Toe-Edge / 左转向 +X 倾倒）压弯姿态（保留真实腿部屈膝贴板不穿模）
 */
function buildCounterSnowboardCarve(neutral, carve) {
  const out = {};
  for (const name of Object.keys(neutral)) {
    const n = neutral[name];
    const c = carve[name] || n;
    if (name === 'hips') {
      // 前刃（Toe-Edge）重心微向 +X（胸前侧）压入并下沉屈膝
      out[name] = {
        pos: new THREE.Vector3(n.pos.x + 0.135, c.pos.y + 0.012, n.pos.z + 0.02),
        quat: n.quat.clone(),
      };
    } else if (name === 'spine' || name === 'chest' || name === 'head') {
      out[name] = {
        pos: n.pos.clone(),
        quat: new THREE.Quaternion(c.quat.x, -c.quat.y, -c.quat.z * 0.85, c.quat.w).normalize(),
      };
    } else if (name === 'upper_arm_L' || name === 'upper_arm_R') {
      out[name] = {
        pos: n.pos.clone(),
        quat: new THREE.Quaternion(-c.quat.x * 0.9, c.quat.y, c.quat.z, c.quat.w).normalize(),
      };
    } else if (name === 'thigh_L' || name === 'thigh_R' || name === 'shin_L' || name === 'shin_R' || name === 'foot_L' || name === 'foot_R') {
      // 腿部保持 Blender 校准的屈膝贴板压缩角，仅微反侧倾分量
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
    this.modelKey = modelKey; // 'rider-snowboard' | 'rider-ski'
    this.isSki = modelKey === 'rider-ski';
    this.bones = {};

    rigRoot.traverse((obj) => {
      if (obj.isBone) this.bones[obj.name] = obj;
      if (obj.isSkinnedMesh && obj.skeleton) {
        obj.frustumCulled = false;
        for (const b of obj.skeleton.bones) {
          if (b && b.name) this.bones[b.name] = b;
        }
      }
    });

    const spec = rigSpec?.models?.[modelKey];
    const rawPoses = spec?.poses || {};
    this.neutral = parsePoseMap(rawPoses.neutral);
    this.carveR = parsePoseMap(rawPoses.carve); // 原始 carve：hips 向 -X（右转压刃）
    this.carveL = this.isSki
      ? buildMirroredSkiCarve(this.neutral, this.carveR)
      : buildCounterSnowboardCarve(this.neutral, this.carveR);
    this.tuck = parsePoseMap(rawPoses.tuck);

    this.boneNames = Object.keys(this.neutral);
    this.ready = this.boneNames.length > 0 && Object.keys(this.bones).length > 0;

    // 60Hz 平滑物理状态变量
    this.smLean = 0;       // -1 (左转/+X) .. +1 (右转/-X)
    this.smTuck = 0;
    this.smBrake = 0;
    this.smAir = 0;
    this.smGrab = 0;
    this.prevLeanSign = 0;
    this.unweightPulse = 0; // 换刃起身释压脉冲
    this.landSquash = 0;    // 落地弹性深蹲缓冲
    this.prevGrounded = true;
    this.prevVy = 0;
    this.time = 0;
  }

  snapFromPhysics(phys) {
    this.smLean = Math.max(-1, Math.min(1, phys.leanAngle * 1.95));
    this.smTuck = phys.tuckAmount || 0;
    this.smBrake = phys.brakeAmount || 0;
    this.smAir = phys.grounded ? 0 : 1;
    this.smGrab = phys.isGrabbing ? 1 : 0;
    this.unweightPulse = 0;
    this.landSquash = 0;
    this.prevGrounded = Boolean(phys.grounded);
    this.update(1 / 60, phys);
  }

  update(dt, phys) {
    if (!this.ready) return;
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 1 / 60));
    this.time += safeDt;

    // 1. 物理输入平滑阻尼（指数插值，杜绝抽搐抖动）
    // phys.leanAngle > 0 为右转（-X 压刃），对应 carveR；phys.leanAngle < 0 为左转（+X 压刃），对应 carveL
    const targetLean = Math.max(-1, Math.min(1, phys.leanAngle * 1.95));
    const leanAlpha = 1 - Math.exp(-11.5 * safeDt);
    this.smLean += (targetLean - this.smLean) * leanAlpha;

    const tuckAlpha = 1 - Math.exp(-10.0 * safeDt);
    this.smTuck += ((phys.tuckAmount || 0) - this.smTuck) * tuckAlpha;

    const brakeAlpha = 1 - Math.exp(-12.0 * safeDt);
    this.smBrake += ((phys.brakeAmount || 0) - this.smBrake) * brakeAlpha;

    const airTarget = phys.grounded ? 0 : 1;
    this.smAir += (airTarget - this.smAir) * (1 - Math.exp(-14.0 * safeDt));
    this.smGrab += ((phys.isGrabbing ? 1 : 0) - this.smGrab) * (1 - Math.exp(-15.0 * safeDt));

    // 2. 换刃释压检测（左右压刃跨零点时触发轻盈“起身释压 → 沉入新弯”）
    const curSign = Math.abs(this.smLean) > 0.16 ? Math.sign(this.smLean) : 0;
    if (curSign !== 0 && this.prevLeanSign !== 0 && curSign !== this.prevLeanSign && phys.grounded) {
      this.unweightPulse = 1.0;
    }
    if (curSign !== 0) this.prevLeanSign = curSign;
    this.unweightPulse = Math.max(0, this.unweightPulse - safeDt * 3.6);

    // 3. 落地瞬间弹性吸震缓冲（按垂直冲击速度触发 0.28s 深蹲回弹）
    if (!this.prevGrounded && phys.grounded) {
      const impact = Math.max(0.28, Math.min(1.0, Math.abs(this.prevVy) / 8.5));
      this.landSquash = Math.max(this.landSquash, impact);
    }
    this.prevGrounded = Boolean(phys.grounded);
    this.prevVy = phys.vel?.y || 0;
    this.landSquash *= Math.exp(-9.2 * safeDt);
    if (this.landSquash < 0.005) this.landSquash = 0;

    // 计算综合权重
    const absLean = Math.abs(this.smLean);
    const carvePose = this.smLean >= 0 ? this.carveR : this.carveL;
    const carveW = Math.min(1.0, absLean * (1 - this.smTuck * 0.45));
    // 落地缓冲、搓雪、起跳收腿均复用 tuck 精准校准的屈膝腿部压缩，100% 保证脚底贴板零穿透
    const legCompressW = Math.min(1.0, Math.max(this.smTuck, this.landSquash * 0.85, this.smBrake * 0.55, this.smAir * 0.52));
    const upperTuckW = Math.min(1.0, Math.max(this.smTuck, this.landSquash * 0.48));

    const speedFactor = Math.min(1, (phys.speed || 0) / 18);
    const breathe = Math.sin(this.time * (2.6 + speedFactor * 2.2));
    const bumpBounce = phys.grounded ? Math.sin(this.time * (8.5 + speedFactor * 6)) * 0.008 * speedFactor : 0;
    const unweightRise = Math.sin(this.unweightPulse * Math.PI) * 0.048;

    // 保持 board_root 固定贴地
    const boardRoot = this.bones.board_root;
    if (boardRoot) {
      boardRoot.position.set(0, 0, 0);
      boardRoot.quaternion.identity();
    }

    // 4. 逐骨骼混合计算（neutral -> carve -> tuck/compression -> 叠加精细生理微动）
    for (const name of this.boneNames) {
      const bone = this.bones[name];
      if (!bone) continue;
      const n = this.neutral[name];
      const c = carvePose[name] || n;
      const tk = this.tuck[name] || n;

      const isLower = name === 'hips' || name.startsWith('thigh_') || name.startsWith('shin_') || name.startsWith('foot_');
      const isArm = name.startsWith('shoulder_') || name.startsWith('upper_arm_') || name.startsWith('forearm_') || name.startsWith('hand_');

      // 基底：neutral -> carve
      _vTmp.copy(n.pos).lerp(c.pos, carveW);
      _qTmp.copy(n.quat).slerp(c.quat, carveW);

      // 叠加抱团 / 落地深蹲 / 搓雪屈膝压缩
      const compW = isLower ? legCompressW : upperTuckW;
      if (compW > 0.001) {
        _vA.copy(n.pos).lerp(tk.pos, compW);
        // 保留压刃时的骨盆横向位移，垂直高度取压缩与压刃的协调融合
        if (name === 'hips') {
          _vTmp.y = THREE.MathUtils.lerp(_vTmp.y, _vA.y, compW);
          _vTmp.z = THREE.MathUtils.lerp(_vTmp.z, _vA.z, compW);
          _vTmp.x = THREE.MathUtils.lerp(_vTmp.x, _vA.x, compW * 0.55);
        } else {
          _vTmp.lerp(_vA, compW);
        }
        _qTmp.slerp(tk.quat, compW);
      }

      // 5. 精细生理叠加：换刃释压起身 / 巡航呼吸 / 搓雪拧胯 / 空中抓板 / 视线看弯心
      if (name === 'hips') {
        _vTmp.y += unweightRise + bumpBounce + breathe * 0.007;
        // 搓雪时骨盆微后坐对抗雪阻
        if (this.smBrake > 0.01) {
          _vTmp.z -= this.smBrake * 0.05;
          _vTmp.y -= this.smBrake * 0.025;
        }
        // 起跳腾空瞬间蹬伸 -> 空中收腿
        if (this.smAir > 0.01 && (phys.airTime || 0) < 0.14) {
          _vTmp.y += 0.035 * this.smAir;
        }
      } else if (name === 'spine') {
        // 搓雪拧胯反身 + 巡航呼吸俯仰 + 空中抓板前倾
        const brakeTwist = this.smBrake * (this.smLean >= 0 ? -0.28 : 0.28);
        const grabPitch = this.smGrab * 0.34;
        _eTmp.set(breathe * 0.022 + grabPitch, brakeTwist, 0);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (name === 'chest') {
        const brakeCounter = this.smBrake * (this.smLean >= 0 ? -0.22 : 0.22);
        const grabTwist = this.smGrab * 0.24;
        _eTmp.set(breathe * 0.02, brakeCounter + grabTwist, 0);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (name === 'head') {
        // 转头注视弯心（前瞻看雪道方向）
        const lookY = this.smLean * 0.22 + (this.smBrake > 0.2 ? -this.smLean * 0.1 : 0);
        const lookX = -this.smTuck * 0.08 + this.smAir * 0.10;
        _eTmp.set(lookX, lookY, 0);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (isArm) {
        // 搓雪双臂张开前伸维持平衡 + 空中抓板右手下探雪板边缘 + 细微速度摆动
        const sway = Math.sin(this.time * 3.4 + (name.endsWith('_L') ? 0 : Math.PI)) * 0.035 * (1 - this.smTuck);
        let ax = sway, ay = 0, az = 0;
        if (this.smBrake > 0.02 && (name === 'upper_arm_L' || name === 'upper_arm_R')) {
          const sgn = name.endsWith('_L') ? 1 : -1;
          ax += -0.24 * this.smBrake;
          az += sgn * 0.28 * this.smBrake;
        }
        if (this.smAir > 0.02 && (name === 'upper_arm_L' || name === 'upper_arm_R')) {
          const sgn = name.endsWith('_L') ? 1 : -1;
          az += sgn * 0.32 * this.smAir;
        }
        if (this.smGrab > 0.02 && name === 'upper_arm_R') {
          ax += 0.55 * this.smGrab;
          az += -0.45 * this.smGrab;
        }
        if (this.smGrab > 0.02 && name === 'forearm_R') {
          ax += 0.42 * this.smGrab;
        }
        if (Math.abs(ax) + Math.abs(ay) + Math.abs(az) > 0.0005) {
          _eTmp.set(ax, ay, az);
          _qAdd.setFromEuler(_eTmp);
          _qTmp.multiply(_qAdd);
        }
      }

      bone.position.copy(_vTmp);
      bone.quaternion.copy(_qTmp);
    }
  }
}
