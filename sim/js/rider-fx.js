import { createKitLight } from './alpine-material.js';
import { fitPoles } from './ski-poles.js';
import { fitBoards } from './rider-boards.js';
import * as THREE from '../vendor/three.module.min.js';
import { RiderRigController } from './rider-rig.js';

import { SnowContact } from './snow-contact.js';
import { finishGear } from './rider-finish.js';
export { TrailRibbon } from './snow-tracks.js';
export { SnowSprayParticles } from './snow-spray.js';

export class RiderVisuals {
  constructor(scene, modelSlots = null, light, sky) {
    // A nested scene can also be rendered alone for the close shadow.
    this.root = new THREE.Scene();
    this.leanGroup = new THREE.Group();
    this.root.add(this.leanGroup);
    this.hasCustomSnowboard = Boolean(modelSlots?.riderSnowboard);
    this.hasCustomSki = Boolean(modelSlots?.riderSki);

    this.contact = new SnowContact();
    this.night = { value: 0 };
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
    fitBoards(this.snowboardRig, this.night);
    fitBoards(this.skiRig, this.night);
    this.poleSet = fitPoles(this.skiRig,this.night);
    this.kitLight = createKitLight(light, sky);
    finishGear(this.snowboardRig, this.night, this.kitLight);
    finishGear(this.skiRig, this.night, this.kitLight);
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
    this.contact.reset();
    this.poleSet?.reset();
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
    const c = this.contact;
    c.poles = this.currentBoard === 'ski' ? this.poleSet?.poles : null;
    c.update(phys, world, dt, Boolean(this.skiRig?.decks));
    this.root.position.copy(c.center).addScaledVector(c.normal, c.lift);
    this.root.position.y += c.air;
    this.root.quaternion.copy(c.ground);
    const activeRig = this.currentBoard === 'ski' ? this.skiRig : this.snowboardRig;
    if (activeRig?.ready) {
      // Separate ski roll lets both inside edges touch the same tangent plane.
      const articulated = activeRig.decks && phys.grounded;
      this.leanGroup.rotation.z = articulated ? 0 : c.roll;
      activeRig.edgeAngle = articulated ? c.roll : 0;
      if (activeRig.decks) {
        for (const ski of activeRig.decks) ski.rotation.z = activeRig.edgeAngle;
      }
      const flight = Math.min(1, c.air * 2.8);
      this.leanGroup.rotation.x = flight * (phys.isGrabbing ? 0.21 : THREE.MathUtils.clamp(-phys.vel.y*0.03, -0.18, 0.20));
      this.leanGroup.rotation.z = THREE.MathUtils.lerp(this.leanGroup.rotation.z,1.05,c.fall);
      activeRig.update(dt, phys, c);
      if (activeRig.isSki) this.poleSet?.update(world,phys,c,dt);
      if (activeRig.winterKit) this.kitLight?.update(world, this.root.position, dt);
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
      this.leanGroup.rotation.z = THREE.MathUtils.lerp(this.leanGroup.rotation.z,1.15,c.fall);
    }
  }
}

/**
 * V0.8 电影感近低追尾机位（V 键支持切换：电影近景 / 标准 / 远景）+ 高位斜俯视相机
 */
const CHASE_PRESETS = [
  { id: 'close', label: '近景', distBase: 4.48, distSpd: 0.032, distMax: 0.78, hBase: 1.96, hSpd: 0.013, hMax: 0.36, lookAhead: 8, lookY: 1.14, sideShift: 1.58, fovBase: 52, fovAdd: 9 },
  { id: 'standard', label: '标准', distBase: 5.95, distSpd: 0.085, distMax: 2.0, hBase: 2.25, hSpd: 0.028, hMax: 0.68, lookAhead: 26, lookY: 1.48, sideShift: 0.95, fovBase: 58, fovAdd: 10 },
  { id: 'wide', label: '远景', distBase: 8.2, distSpd: 0.11, distMax: 2.6, hBase: 3.05, hSpd: 0.036, hMax: 0.85, lookAhead: 28, lookY: 1.65, sideShift: 0.55, fovBase: 62, fovAdd: 11 },
];

export class DualCameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.presetIdx = 0; // 默认电影近低机位
    this.curPos = new THREE.Vector3();
    this.curLook = new THREE.Vector3();
    this.lastRider = new THREE.Vector3();
    this.desiredPos = new THREE.Vector3();
    this.desiredLook = new THREE.Vector3();
    this.landing = 0;
    this.onSnow = true;
    this.lastVy = 0;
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
    this.landing = 0;
    this.onSnow = phys.grounded;
    this.lastRider.copy(phys.pos);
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

    const desiredPos = this.desiredPos, desiredLook = this.desiredLook;
    const close = this.mode === 'chase' && this.presetIdx === 0;
    const ski = phys.boardType === 'ski';
    this.landing *= Math.exp(-10*dt);
    if (!this.onSnow && phys.grounded) this.landing = Math.min(1,Math.abs(this.lastVy)/7);
    this.onSnow = phys.grounded;
    this.lastVy = phys.vel.y;
    const p = CHASE_PRESETS[this.presetIdx];

    if (this.mode === 'chase') {
      // Three-quarter framing shows the back binding even on a straight run.
      // On portrait screens reserve room for the jump button and the board tail.
      const portrait = close ? 1 - THREE.MathUtils.smoothstep(this.camera.aspect, .48, 1.05) : 0;
      const offset = close && !ski ? -1.36 * (1 - Math.min(1,Math.abs(phys.leanAngle)*1.45)) : 0;
      const targetSide = (offset + phys.leanAngle*p.sideShift)*(1-.32*portrait);
      this.curSide += (targetSide-this.curSide)*(this.initialized ? 1-Math.exp(-6.5*dt) : 1);
      const distBack = p.distBase + portrait*.63 + Math.min(p.distMax, phys.speed * p.distSpd);
      const heightUp = p.hBase + Math.min(p.hMax, phys.speed * p.hSpd);
      desiredPos.set(
        phys.pos.x - dirX * distBack + rightX * this.curSide,
        phys.pos.y + heightUp,
        phys.pos.z - dirZ * distBack + rightZ * this.curSide
      );
      const lookShift = close ? -this.curSide*.98 - phys.leanAngle*.62 : -phys.leanAngle*.95;
      desiredLook.set(
        phys.pos.x + dirX * p.lookAhead + rightX * lookShift,
        phys.pos.y + p.lookY - .33*portrait,
        phys.pos.z + dirZ * p.lookAhead + rightZ * lookShift
      );
    } else {
      desiredPos.set(phys.pos.x - dirX * 26, phys.pos.y + 42, phys.pos.z - dirZ * 26);
      desiredLook.set(phys.pos.x + dirX * 16, phys.pos.y, phys.pos.z + dirZ * 16);
    }

    if (world) {
      const camGround = (world.snowHeight || world.getHeight)(desiredPos.x, desiredPos.z);
      if (desiredPos.y < camGround + 1.35) desiredPos.y = camGround + 1.35;
    }

    if (close) {
      // Cap framing errors at crests: keep a little horizon above the rider.
      const yd = desiredPos.y - phys.pos.y;
      desiredLook.y -= Math.max(0,yd-2.34)*2.03;
      // A raised terrain triangle under the camera can push a skier at a
      // convex crest up into the HUD. Limit downward pitch using the rendered
      // rider height and the actual view distance, not the physics grid.
      if (phys.grounded && world?.snowHeight) {
        const focus = world.snowHeight(phys.pos.x, phys.pos.z) + .77;
        const range = Math.hypot(desiredPos.x-phys.pos.x, desiredPos.z-phys.pos.z);
        const ahead = Math.hypot(desiredPos.x-desiredLook.x, desiredPos.z-desiredLook.z);
        const minPitch = Math.atan2(focus-desiredPos.y,range) + .095;
        desiredLook.y = Math.max(desiredLook.y, desiredPos.y + Math.tan(minPitch)*ahead);
      }
      if (this.initialized) {
        const dx = (phys.pos.x-this.lastRider.x)*.82, dz = (phys.pos.z-this.lastRider.z)*.82;
        this.curPos.x+=dx; this.curPos.z+=dz;
        this.curLook.x+=dx; this.curLook.z+=dz;
        if (phys.grounded) {
          const dy = (phys.pos.y-this.lastRider.y)*.82;
          this.curPos.y+=dy; this.curLook.y+=dy;
        }
      }
    }
    this.lastRider.copy(phys.pos);
    if (!this.initialized) {
      this.curPos.copy(desiredPos);
      this.curLook.copy(desiredLook);
      this.initialized = true;
    } else {
      this.curPos.lerp(desiredPos, 1 - Math.exp(-8.2 * dt));
      this.curLook.lerp(desiredLook, 1 - Math.exp(-10.5 * dt));
    }

    this.camera.position.copy(this.curPos);
    if (this.mode==='chase') this.camera.position.y -= .112*this.landing;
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
