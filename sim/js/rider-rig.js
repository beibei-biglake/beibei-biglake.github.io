import { boardGrab, skiReach } from './alpine-motion.js';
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
const _qHeadWorld = new THREE.Quaternion();
const _qHeadParent = new THREE.Quaternion();
const _qHeadLocal = new THREE.Quaternion();
const _mHeadBasis = new THREE.Matrix4();
const _vHeadForward = new THREE.Vector3();
const _vHeadLeft = new THREE.Vector3();
const _vHeadUp = new THREE.Vector3();
const _vWorldUp = new THREE.Vector3(0, 1, 0);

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

// The two bundled rigs have identity rest rotations in board space. Solve
// the knee along its anatomical bend plane, keeping the boot on the binding.
// Non-standard skeletons use the original world-space foot lock below.
function makeLegSolver(foot, hips, board, target, isSki, fitted) {
  const shin = foot.parent, thigh = shin?.parent;
  if (!hips || hips.parent !== board || thigh?.parent !== hips ||
      ![thigh,shin,foot,hips].every(b => Math.abs(b.quaternion.w) > .9999)) return null;
  const upper = shin.position.clone(), lower = foot.position.clone();
  const a = upper.length(), b = lower.length();
  const u = upper.clone().normalize(), v = lower.clone().normalize();
  const pole = upper.clone(), axis = new THREE.Vector3(), knee = new THREE.Vector3();
  const shinDir = new THREE.Vector3(), q = new THREE.Quaternion();
  const cuff=new THREE.Vector3(), edgeRot=new THREE.Quaternion(), localZ=new THREE.Vector3(0,0,1);
  const bindingX = Math.sign(target.x)*.154;
  return (lean, roll=0, bindings=null) => {
    const binding=bindings?.[bindingX>0?0:1];
    if(binding)edgeRot.copy(binding.rotation);
    else edgeRot.setFromAxisAngle(localZ,roll);
    cuff.copy(target);
    cuff.x-=bindingX;
    cuff.applyQuaternion(edgeRot);
    if(binding)cuff.add(binding.position);
    else cuff.x+=bindingX;
    axis.copy(cuff).sub(hips.position).sub(thigh.position);
    const d = THREE.MathUtils.clamp(axis.length(), Math.abs(a-b)+.001, a+b-.0001);
    axis.normalize();
    const along = (a*a-b*b+d*d)/(2*d);
    if (fitted) {
      // A fixed anatomical bend plane remains well defined in a deep
      // squat. The rest thigh can become parallel to the hip-ankle axis.
      if (isSki) pole.set(Math.sign(target.x)*.049 - lean*.209,0,1);
      else pole.set(1,0,Math.sign(target.z)*.49+lean*.042);
    } else {
      pole.copy(upper);
      if (isSki) pole.x -= lean*.105;
      else pole.z += lean*.03;
    }
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    knee.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    shinDir.copy(axis).multiplyScalar(d).sub(knee).normalize();
    thigh.quaternion.setFromUnitVectors(u,knee.normalize());
    q.setFromUnitVectors(v,shinDir);
    shin.quaternion.copy(thigh.quaternion).invert().multiply(q);
    foot.quaternion.copy(q).invert().multiply(edgeRot);
    shin.position.copy(upper);
    foot.position.copy(lower);
  };
}

// Apply the last few degrees of shoulder / wrist rotation in board space.
// Only the bundled rigs have these glove and pole dimensions. No changes to
// forearm lengths and no dependence on the camera or the slope orientation.
function makeReachSolver(bones, joint, end, offset) {
  const origin = new THREE.Vector3(), actual = origin.clone(), target = origin.clone();
  const parent = new THREE.Quaternion(), turn = parent.clone(), goal = parent.clone();
  function toBoard(point, bone) {
    for (let b = bone; b && b !== bones.board_root; b = b.parent) {
      point.applyQuaternion(b.quaternion).add(b.position);
    }
    return point;
  }
  return (x, y, z, weight, poleLength = 0) => {
    if (weight <= .001) return;
    toBoard(origin.set(0,0,0), joint);
    toBoard(actual.copy(offset), end).sub(origin);
    if (poleLength) {
      const dy = Math.max(-poleLength*.92, y - origin.y);
      target.set(x, dy, -Math.sqrt(Math.max(.01, poleLength*poleLength-x*x-dy*dy)));
    } else target.set(x,y,z).sub(origin);
    parent.identity();
    for (let b = joint.parent; b && b !== bones.board_root; b = b.parent) parent.premultiply(b.quaternion);
    parent.invert();
    actual.applyQuaternion(parent).normalize();
    target.applyQuaternion(parent).normalize();
    turn.setFromUnitVectors(actual, target);
    goal.copy(turn).multiply(joint.quaternion);
    joint.quaternion.slerp(goal, weight);
  };
}

function makeArmFinisher(rig) {
  const b = rig.bones;
  if (!b.board_root || !b.upper_arm_R || !b.hand_L || !b.hand_R ||
      rig.skinnedMesh?.skeleton.bones.length !== 37 || rig.skinnedMesh.geometry.attributes.uv) return null;
  if (!rig.isSki) {
    if (rig.winterKit) return boardGrab(rig);
    const grab = makeReachSolver(b, b.upper_arm_R, b.hand_R, new THREE.Vector3());
    return () => grab(.166, .144, -.046, THREE.MathUtils.smoothstep(rig.smGrab, .25, .96));
  }
  if (rig.winterKit) return skiReach(rig);
  // Tip offsets in each glove's rest frame (rider-ski.glb).
  const poles = [new THREE.Vector3(.084,-.978,-.852), new THREE.Vector3(-.329,-.88,-.852)];
  const aim = poles.map((p, i) => makeReachSolver(b, i ? b.hand_R : b.hand_L, i ? b.hand_R : b.hand_L, p));
  return unweight => {
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      const inside = Math.max(0, -side * rig.smLean);
      const y = .072 + .14*inside + .12*rig.smTuck + .09*unweight;
      aim[i](side*(.145 + .18*inside), y, 0, 1-rig.smAir, poles[i].length());
    }
  };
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
    this.winterKit=Boolean(this.skinnedMesh?.userData.beidahuKit && this.skinnedMesh.geometry.attributes._kit);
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
          const solve = makeLegSolver(foot, this.bones.hips, board, local, this.isSki, this.winterKit);
          return { foot, local, solve, scratch: local.clone() };
        });
        this.applyFootLock = locks.every(l => l.solve) ? () => {
          for (const l of locks) l.solve(this.smLean,this.edgeAngle,this.skiBindings);
        } : () => {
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

    this.finishArms = makeArmFinisher(this);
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

    // Motion clips carry absolute translations in the old bind frame.
    // Transfer their offsets onto the fitted GLB. Keep the source clips
    // unmodified so a user-supplied rig retains its own neutral pose.
    if (this.winterKit) {
      const poses = [this.neutral, this.carveR, this.carveL, this.tuck, this.grabPose];
      for (const [name, bind] of Object.entries(this.neutral)) {
        if (!this.bones[name]) continue;
        const shift = this.bones[name].position.clone().sub(bind.pos);
        for (const pose of poses) pose?.[name]?.pos.add(shift);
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
    this.spGrab = this.winterKit && !this.isSki ? new Spring1D(0, 10.6, .738) : new Spring1D(0, 14.5, .82);
    this.spUnweight = new Spring1D(0, 14.0, 0.72);
    this.spSquash = new Spring1D(0, 15.5, 0.68);
    this.spLookY = new Spring1D(0, 11.5, 0.85);
    this.spSecondarySway = new Spring1D(0, 9.5, 0.52); // 次级衣摆/帽兜/背包柔和延迟摆动
    this.spSecondaryPitch = new Spring1D(0, 10.5, 0.55);
    this.spRecoil = new Spring1D(0, 18.0, 0.72); // V0.85 擦网/擦树护肩避让弹簧

    this.smLean = 0;
    this.smTuck = 0;
    this.smBrake = 0;
    this.brakeSide = 1;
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
    this.edgeAngle = 0;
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
    this.finishArms?.reset?.(phys);
    this.prevLeanSign = Math.sign(lean);
    this.brakeSide = this.prevLeanSign || 1;
    this.prevVy = 0;
    this.update(1 / 60, phys);
  }

  update(dt, phys, contact) {
    if (!this.ready) return;
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 1 / 60));
    this.time += safeDt;

    // 1. 更新全部二阶弹簧阻尼通道
    const targetLean = Math.max(-1, Math.min(1, phys.leanAngle * 1.95));
    this.smLean = Math.max(-1.08, Math.min(1.08, this.spLean.step(targetLean, safeDt)));
    this.smTuck = Math.max(0, Math.min(1, this.spTuck.step(phys.tuckAmount || 0, safeDt)));
    this.smBrake = Math.max(0, Math.min(1, this.spBrake.step(phys.brakeAmount || 0, safeDt)));
    if (contact) this.brakeSide = contact.side;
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
      this.spSquash.v += (contact?.impact || impact) * 25;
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
    const unweightRise = smUnweight * 0.074;
    const heel = Math.max(0, this.smLean) * (1-this.smAir);
    const toe = Math.max(0, -this.smLean) * (1-this.smAir);
    const drive = (1-this.smTuck*.76) * (1-this.smBrake*.7);
    const settle = this.landSquash * (1-this.smAir);
    const airTime = phys.airTime || 0;
    const open = Math.min(1, Math.max(0, (airTime-.22)*3)) * this.smAir * (1-this.smGrab);
    const speedFold = THREE.MathUtils.smoothstep(speed, 12, 24) * (1-absLean) * (1-this.smAir) * (1-this.smBrake);
    const fold = speedFold*(1-this.smTuck);
    const freestyle = this.isSki ? 0 : Math.max(0, Math.min(1, phys.action?.freestyle || 0));
    const trickStyle = phys.action?.style || '';
    const trickSide = phys.action?.side || 1;
    const trickPress = phys.action?.press || phys.action?.tailPress || 0;
    const flatTurn = phys.action?.flatRotation || 0;
    const spinCue = phys.action?.spin || 0;
    const trickVariation = phys.action?.variation || '';
    // Keep the authored pose alive for a short landing follow-through. Using
    // only the airborne value makes chest and arm channels collapse on the
    // first grounded frame, which reads as a hard cut even when each channel
    // is spring-smoothed independently.
    const trickFlight = Math.max(
      phys.action?.flight || 0,
      (phys.action?.landingReach || 0) * .68
    );
    const isCarvePop = trickVariation.includes('Carve Pop');
    const isEuroCarve = trickVariation === 'Euro Carve';
    const isRailSaver = trickVariation === 'Rail Saver';
    const isEdgePop = trickVariation === 'Edge Pop';
    const isNosePress = trickStyle === 'nose-press';
    const isTailPress = trickStyle === 'tail-press';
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
      const reachArm = this.winterKit && !this.isSki && isArm && name.endsWith('_R');
      if (!reachArm && this.grabPose && airGrabW > 0.005 && this.grabPose[name]) {
        _vTmp.lerp(this.grabPose[name].pos, airGrabW);
        _qTmp.slerp(this.grabPose[name].quat, airGrabW);
      }

      // 精细滑雪生物力学微动叠加
      if (name === 'hips') {
        _vTmp.y += unweightRise + terrainRipple + breathe * .007 - .046*fold - .07*settle;
        if (!this.isSki) {
          // Heel edge sits lower and farther back. On toes, lead with the hips.
          _vTmp.x += (-.042*heel + .069*toe)*drive;
          _vTmp.y -= (.074*heel + .041*toe)*drive + .042*this.smGrab;
          _vTmp.z += (.052*toe + .026*heel)*drive + .038*fold;
          // A press moves the hips over the loaded end of the deck. The
          // offset is deliberately small because the foot lock owns contact.
          _vTmp.z += trickPress * .032 * freestyle;
          _vTmp.y -= Math.abs(trickPress) * .018 * freestyle;
          // Edge-pop variants change where the rider carries pressure on the
          // deck. Keep the shift subtle so both boots remain planted.
          if (freestyle > .01 && (isEuroCarve || isRailSaver || isEdgePop || isCarvePop)) {
            const deckBias = isEuroCarve ? .032 : isRailSaver ? -.024 : isEdgePop ? .015 : .021;
            _vTmp.z += trickSide * deckBias * trickFlight;
            _vTmp.y -= (isEuroCarve ? .012 : .006) * trickFlight;
          }
        } else {
          _vTmp.y -= absLean*.048*drive;
          _vTmp.x -= this.smLean*.063*drive;
          _vTmp.z += .039*absLean;
        }
        if (this.smBrake > 0.01) {
          _vTmp.z -= this.smBrake * 0.055;
          _vTmp.y -= this.smBrake * 0.028;
        }
        _vTmp.y += .040*this.smAir*(1-THREE.MathUtils.smoothstep(airTime,0,.16)) + .055*open;
      } else if (isSpine) {
        // 多节柔性脊柱平滑分摊：弯心反拧（Counter-rotation）+ 呼吸 + 落地前倾 + 擦网避让微倾 + 抓板俯身
        const counterRot = -this.smLean * 0.14 * spineSplit;
        const brakeTwist = this.smBrake * this.brakeSide * 0.32 * spineSplit;
        const grabPitch = this.grabPose ? 0 : this.smGrab * 0.36 * spineSplit;
        const landPitch = this.landSquash * 0.18 * spineSplit;
        const recoilLean = -smRecoil * 0.22 * spineSplit;
        const reachRoll = this.winterKit && !this.isSki ? this.smGrab * .124 : 0;
        const angulation = this.isSki ? -this.smLean*.20 : (-heel*.37+toe*.17)*drive;
        const freestyleTwist = freestyle * (
          trickStyle === 'shifty' ? trickSide * .30 * trickFlight
          : trickStyle === 'spin-pop' || trickStyle === 'revert' ? (spinCue || flatTurn) * .10 * trickFlight
          : trickStyle === 'butter-pop' ? flatTurn * .055 * trickFlight
          : isEuroCarve ? trickSide * .20 * trickFlight
          : isRailSaver ? -trickSide * .12 * trickFlight
          : isCarvePop ? trickSide * .15 * trickFlight
          : 0
        ) * spineSplit;
        const pressPitch = (isNosePress || isTailPress)
          ? trickPress * .16 * trickFlight * spineSplit : 0;
        _eTmp.set(breathe*.009 + landPitch + grabPitch + fold*.18*spineSplit,
          counterRot + brakeTwist + freestyleTwist - (this.isSki ? 0 : .20*drive*spineSplit),
          recoilLean + (angulation-reachRoll-(this.isSki ? 0 : .14*fold))*spineSplit + pressPitch);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (name === 'chest') {
        const counterRot = -this.smLean * 0.10;
        const brakeCounter = this.smBrake * this.brakeSide * 0.20;
        const grabTwist = this.grabPose ? 0 : this.smGrab * 0.24;
        const chestTrick = freestyle * (
          trickStyle === 'shifty' ? trickSide * .23 * trickFlight
          : trickStyle === 'method' ? -trickSide * .11 * trickFlight
          : trickStyle === 'spin-pop' || trickStyle === 'revert' ? (spinCue || flatTurn) * .07 * trickFlight
          : isEuroCarve ? trickSide * .14 * trickFlight
          : isRailSaver ? -trickSide * .08 * trickFlight
          : isCarvePop ? trickSide * .10 * trickFlight
          : 0
        );
        const chestPress = (isNosePress || isTailPress) ? trickPress * .08 * trickFlight : 0;
        _eTmp.set(breathe * 0.02 + chestPress, counterRot + brakeCounter + grabTwist + chestTrick, 0);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (isNeck) {
        _eTmp.set(-this.smTuck * 0.05 * neckSplit, smLookY * 0.45 * neckSplit, 0);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (name === 'head') {
        const lookX = -this.smTuck * 0.09 + this.smAir * 0.10;
        _eTmp.set(lookX, 0, -this.smLean*.05);
        _qAdd.setFromEuler(_eTmp);
        _qTmp.multiply(_qAdd);
      } else if (isArm) {
        const isL = name.endsWith('_L');
        const sgn = isL ? 1 : -1;
        const sway = Math.sin(this.time * 3.5 + (isL ? 0 : Math.PI)) * 0.032 * (1 - this.smTuck);
        let ax = 0, ay = 0, az = 0;

        if (name.startsWith('clavicle_') || name.startsWith('shoulder_')) {
          if (this.winterKit && !this.isSki && !isL) ax -= this.smGrab * .271;
          az += sgn * (absLean * 0.08 + this.smBrake * 0.10 - this.smTuck * 0.06);
          // 擦碰侧锁骨自然上耸微缩护肩
          if ((smRecoil < -0.05 && isL) || (smRecoil > 0.05 && !isL)) {
            az += -sgn * absRecoil * 0.28;
            ax += absRecoil * 0.18;
          }
        } else if (name.startsWith('upper_arm_')) {
          ax += sway;
          if (!this.isSki) {
            // Lead hand reaches in on toes, trailing hand balances on heels.
            const reach = (isL ? toe : heel)*drive;
            ax += sgn*(reach*.40 - (isL ? heel : toe)*drive*.64 + .24*settle - .37*open);
            ay += (isL ? .21 : .29)*absLean*drive;
            az -= .18*fold + .15*reach;
            if (freestyle > .01) {
              const trickArm = trickStyle === 'method' ? (isL ? (trickVariation === 'Melon Grab' ? .20 : -.30) : (trickVariation === 'Melon Grab' ? -.32 : .42))
                : trickVariation === 'Indy Grab' ? (isL ? -.08 : .34) * trickFlight
                : trickVariation === 'Mute Grab' ? (isL ? .26 : -.12) * trickFlight
                : trickVariation === 'Stalefish' ? (isL ? -.26 : .16) * trickFlight
                : trickStyle === 'shifty' ? (isL ? trickSide*.16 : -trickSide*.20) * trickFlight
                : trickStyle === 'spin-pop' || trickStyle === 'revert' ? -(spinCue || trickSide)*.12*trickFlight
                : trickStyle === 'butter-pop' ? trickSide*.10*trickFlight
                : isEuroCarve ? (isL ? -.18 : .26) * trickFlight
                : isRailSaver ? (isL ? .12 : -.18) * trickFlight
                : isEdgePop ? (isL ? -.08 : .12) * trickFlight
                : isCarvePop ? (isL ? .10 : -.14) * trickFlight : 0;
              ax += trickArm;
              az += (trickStyle === 'method' ? -.26 : 0) * trickFlight;
            }
          } else {
            az -= sgn*.14*absLean;
          }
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
          if (!this.isSki) az += fold*.44 + settle*.33;
          if (!this.grabPose && name === 'forearm_R') ax += .42*this.smGrab;
        } else if (this.isSki && name.startsWith('hand_')) {
          // Reduce excessive lateral pole travel while carving.
          az -= sgn*.37*absLean;
          ax += .15*absLean;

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
    // A guest can anticipate its upcoming turn before the arm / leg
    // constraints. The player and replay keep their own authored poses.
    this.guestBalance?.(phys,smUnweight,safeDt);
    if (boardRoot && !this.isSki && phys.action?.freestyle) {
      // A short nose-up tail press on takeoff and the opposite rebound on
      // touchdown give the board a readable pop without detaching boots.
      boardRoot.rotation.x += (phys.action.tailPress || 0) * .12 - (phys.action.rebound || 0) * .085;
    }
    this.finishArms?.(smUnweight,safeDt,phys);
    if (this.applyFootLock) {
      this.applyFootLock();
    }
    // Player and replay actions carry the freestyle contract. NPC actions
    // retain their small glance response so crowd riders do not all stare at
    // one heading.
    if (phys.action && Object.prototype.hasOwnProperty.call(phys.action, 'freestyle') &&
        Object.prototype.hasOwnProperty.call(phys.action, 'trick')) {
      this.lockHeadForward(phys, contact, safeDt);
    }
  }

  lockHeadForward(phys, contact, dt) {
    const head = this.bones.head;
    if (!head?.parent || !phys) return;
    _vHeadUp.copy(contact?.normal || _vWorldUp).normalize();
    // During an air spin the board can rotate ahead of the actual travel
    // vector. Let the gaze follow movement first, with the board heading as
    // a stabilizing reference on snow, so the head never briefly looks back
    // while the body is still moving downhill.
    _vHeadForward.set(Math.sin(phys.heading || 0), 0, Math.cos(phys.heading || 0));
    const vx = phys.vel?.x || 0;
    const vz = phys.vel?.z || 0;
    const travelSq = vx * vx + vz * vz;
    if (travelSq > 2.25) {
      const inv = 1 / Math.sqrt(travelSq);
      // The gaze follows actual travel more strongly than the deck heading.
      // A board can be briefly counter-rotated during a shifty or a landing,
      // while the face should continue looking down the run.
      const travelWeight = phys.grounded ? .92 : .98;
      _vHeadForward.multiplyScalar(1 - travelWeight)
        .addScaledVector(_vTmp.set(vx * inv, 0, vz * inv), travelWeight);
    }
    _vHeadForward.addScaledVector(_vHeadUp, -_vHeadForward.dot(_vHeadUp));
    if (_vHeadForward.lengthSq() < 1e-6) return;
    _vHeadForward.normalize();
    _vHeadLeft.crossVectors(_vHeadUp, _vHeadForward).normalize();
    this.root.updateMatrixWorld(true);
    head.parent.getWorldQuaternion(_qHeadParent);
    _mHeadBasis.makeBasis(_vHeadLeft, _vHeadUp, _vHeadForward);
    _qHeadWorld.setFromRotationMatrix(_mHeadBasis);
    _qHeadLocal.copy(_qHeadParent).invert().multiply(_qHeadWorld).normalize();
    // The head is a deliberate priority channel. It follows a sharp board
    // correction faster than the torso while retaining a single-frame blend.
    head.quaternion.slerp(_qHeadLocal, 1 - Math.exp(-180 * dt));
    head.updateMatrixWorld(true);
  }
}
