import { createKitLight } from './alpine-material.js';
import { fitPoles } from './ski-poles.js';
import { fitBoards } from './rider-boards.js';
import * as THREE from '../vendor/three.module.min.js';
import { RiderRigController } from './rider-rig.js';
import { fitSkierBalance } from './npc-motion.js';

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
    // The player uses the same balance solver as close-range guests. The
    // physics action object is updated every fixed step, so this adds the
    // directional freestyle cues without introducing another input key.
    fitSkierBalance(this.snowboardRig);
    fitSkierBalance(this.skiRig);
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
    // The fallback snowboard body is intentionally rotated into a side-on
    // stance. Keep the helmet and goggles in their own forward-facing
    // channel so a missing GLB never makes the rider look across the slope.
    this.fallbackHead = head;
    this.fallbackGoggles = goggles;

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

    // A restrained landing pulse gives the single-button tricks a readable
    // finish without adding a screen shake on every small terrain ripple.
    this.landingPulse = 0;
    this.actionRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd39a, transparent: true, opacity: 0, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false,
      blending: THREE.AdditiveBlending,
    });
    this.actionRing = new THREE.Mesh(new THREE.RingGeometry(.12, .27, 32), this.actionRingMat);
    this.actionRing.rotation.x = -Math.PI * .5;
    this.actionRing.position.y = -.135;
    this.actionRing.renderOrder = 4;
    this.root.add(this.actionRing);

    // Three short ribbons make the airborne path legible in a wide chase
    // camera. They are one tiny line-segment draw call and stay hidden during
    // normal carving, so the effect adds a clean sense of speed without a
    // permanent arcade trail.
    this.actionStreakGeometry = new THREE.BufferGeometry();
    this.actionStreakGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(18), 3));
    this.actionStreakMaterial = new THREE.LineBasicMaterial({
      color: 0x7dd3fc, transparent: true, opacity: 0, depthWrite: false,
      depthTest: false, toneMapped: false, blending: THREE.AdditiveBlending,
    });
    this.actionStreaks = new THREE.LineSegments(this.actionStreakGeometry, this.actionStreakMaterial);
    this.actionStreaks.frustumCulled = false;
    this.actionStreaks.position.y = .42;
    this.actionStreaks.scale.setScalar(1.8);
    this.actionStreaks.renderOrder = 3;
    this.leanGroup.add(this.actionStreaks);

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

  updateStance(phys) {
    const blend = phys.boardType === 'snowboard'
      ? THREE.MathUtils.clamp(phys.stanceBlend || 0, 0, 1)
      : 0;
    const yaw = Math.PI * blend;
    // The deck and rider turn together. Keeping the contact root untouched
    // lets the board continue following the physical heading while the
    // rider visibly changes which foot leads.
    if (this.customSnowboardGroup) this.customSnowboardGroup.rotation.y = yaw;
    if (this.bodyGroup) this.bodyGroup.rotation.y = -0.78 + yaw;
    if (this.snowboardMesh) this.snowboardMesh.rotation.y = yaw;
  }

  snapRig(phys) {
    this.contact.reset();
    this.landingPulse = 0;
    if (this.actionRing) this.actionRing.visible = false;
    if (this.actionStreaks) this.actionStreaks.visible = false;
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
    const c=this.contact;
    this.updateStance(phys);
    if (!poseRider(this,phys,world,dt)) {
      // 降级占位低模动作
      const action=phys.action||{};
      const pop=Math.max(0,Math.min(1,action.pop||0));
      const pre=Math.max(0,Math.min(1,action.preload||0));
      const flight=Math.max(0,Math.min(1,action.flight||0));
      const side=action.side||1;
      const press=action.press || action.tailPress || 0;
      this.leanGroup.rotation.z = phys.leanAngle * 1.15;
      this.leanGroup.rotation.x = phys.grounded
        ? phys.tuckAmount * 0.32 - pre * .10
        : (phys.isGrabbing ? 0.56 : -0.18) + side * pop * .06;
      this.bodyGroup.position.y = phys.isGrabbing
        ? -0.34
        : -phys.tuckAmount * 0.22 - Math.abs(phys.leanAngle) * 0.14 - pre * .10 + flight * .035;
      this.bodyGroup.position.z = -press * .055;
      if (this.currentBoard === 'snowboard') {
        this.snowboardMesh.rotation.x = press * .12 - (action.rebound || 0) * .085;
      }
      if (this.upperGroup) {
        this.upperGroup.rotation.x = 0.15 + phys.tuckAmount * 0.42 + Math.abs(phys.leanAngle) * 0.22
          + pre * .12 - flight * .08;
        this.armL.rotation.z = phys.leanAngle * 0.75 + side * pop * .18;
        this.armR.rotation.z = phys.leanAngle * 0.75 - side * pop * .18;
        if (this.currentBoard === 'snowboard' && this.fallbackHead && this.fallbackGoggles) {
          // bodyGroup carries the snowboarder's side-on stance. Cancel that
          // local yaw on the head, including the automatic switch blend.
          const stanceYaw = Math.PI * THREE.MathUtils.clamp(phys.stanceBlend || 0, 0, 1);
          const forwardYaw = .78 - stanceYaw;
          this.fallbackHead.rotation.y = forwardYaw;
          this.fallbackGoggles.rotation.y = forwardYaw;
        }
      }
      this.leanGroup.rotation.z = THREE.MathUtils.lerp(this.leanGroup.rotation.z,1.15,c.fall);
    }
    const hit=Math.max(c.impact||0, (phys.action?.impact||0) * .82);
    if (hit>.08) this.landingPulse=Math.max(this.landingPulse,hit);
    else this.landingPulse*=Math.exp(-dt*7.4);
    if (this.actionRing) {
      const ringActive=this.currentBoard==='snowboard' && this.landingPulse>.015;
      this.actionRing.visible=ringActive;
      if (ringActive) {
        // Expand from the touchdown point instead of allowing a strong
        // impact to produce a negative scale and an inverted ring.
        const impact=THREE.MathUtils.clamp(this.landingPulse,0,1);
        const grow=1+(1-impact)*2.4;
        this.actionRing.scale.setScalar(grow);
        this.actionRing.position.y=-c.lift+.006;
        const style = phys.action?.style;
        const ringColor = phys.action?.switch ? 0xffd166
          : style === 'butter-pop' ? 0x55e6d2
          : style === 'spin-pop' || style === 'revert' ? 0xc9a4ff
          : style === 'method' ? 0xffc56b
          : 0xffd39a;
        this.actionRingMat.color.setHex(ringColor);
        this.actionRingMat.opacity=Math.min(.62,impact*.62);
      } else this.actionRingMat.opacity=0;
    }
    if (this.actionStreaks) {
      const action = phys.action || {};
      const flight = this.currentBoard === 'snowboard'
        ? THREE.MathUtils.clamp(
          (action.flight || 0) * .92 + (action.landingReach || 0) * .24 + (action.pop || 0) * .12,
          0, 1
        )
        : 0;
      const streakPower = flight * THREE.MathUtils.clamp(Math.abs(phys.speed || 0) / 12, .25, 1);
      const active = streakPower > .04;
      this.actionStreaks.visible = active;
      if (active) {
        const style = action.style;
        const streakColor = action.switch ? 0xffd166
          : style === 'butter-pop' ? 0x55e6d2
          : style === 'spin-pop' || style === 'revert' ? 0xc9a4ff
          : style === 'method' ? 0xffc56b
          : 0x7dd3fc;
        this.actionStreakMaterial.color.setHex(streakColor);
        this.actionStreakMaterial.opacity = Math.min(.46, .12 + streakPower * .34);
        const pos = this.actionStreakGeometry.attributes.position.array;
        const sway = Math.sin((phys.airTime || 0) * 18) * .026 * streakPower;
        const length = (.48 + Math.min(1, Math.abs(phys.speed || 0) / 16) * .62) * streakPower;
        for (let i = 0; i < 3; i++) {
          const x = (i - 1) * .16 + sway * (i - 1);
          const y = -.02 + i * .045 + flight * .08;
          const z = .04 + i * .035;
          const j = i * 6;
          pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
          pos[j + 3] = x - (i - 1) * .06; pos[j + 4] = y + .16 + length * .08;
          pos[j + 5] = z + length * (.62 + i * .13);
        }
        this.actionStreakGeometry.attributes.position.needsUpdate = true;
      } else this.actionStreakMaterial.opacity = 0;
    }
  }
}

// Share the exact contact, foot lock and shoulder solves with recorded
// riders. The projection owns its own skeleton and spring state.
export function poseRider(actor,phys,world,dt){
  const c = actor.contact;
  c.poles = actor.currentBoard === 'ski' ? actor.poleSet?.poles : null;
  c.update(phys, world, dt, Boolean(actor.skiRig?.decks));
  actor.root.position.copy(c.center).addScaledVector(c.normal, c.lift);
  actor.root.position.y += c.air;
  actor.root.quaternion.copy(c.ground);
  const activeRig = actor.currentBoard === 'ski' ? actor.skiRig : actor.snowboardRig;
  if (activeRig?.ready) {
    // Separate ski roll lets both inside edges touch the same tangent plane.
    const articulated = activeRig.decks && phys.grounded;
    actor.leanGroup.rotation.z = articulated ? 0 : c.roll;
    activeRig.edgeAngle = articulated ? c.roll : 0;
    if (activeRig.decks) {
      for (const ski of activeRig.decks) ski.rotation.z = activeRig.edgeAngle;
    }
    const flight = Math.min(1, c.air * 2.8);
    actor.leanGroup.rotation.x = flight * (phys.isGrabbing ? 0.21 : THREE.MathUtils.clamp(-phys.vel.y*0.03, -0.18, 0.20));
    actor.leanGroup.rotation.z = THREE.MathUtils.lerp(actor.leanGroup.rotation.z,1.05,c.fall);
    activeRig.update(dt, phys, c);
    if (activeRig.isSki) actor.poleSet?.update(world,phys,c,dt);
    if (activeRig.winterKit) actor.kitLight?.update(world, actor.root.position, dt);
    return true;
  }
  return false;
}

export {DualCameraRig} from './chase-camera.js';

export class ProceduralSkiAudio {
  constructor() {
    this.ctx = null; this.muted = false;
    this.landingLatch = 0;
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

  triggerLanding(intensity = 0.55) {
    if (!this.ctx || this.muted || !this.noiseBuf || this.ctx.state === 'suspended') return;
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const dur = .16;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(430, now);
      filter.frequency.exponentialRampToValueAtTime(120, now + dur);
      filter.Q.value = .9;
      const amp = Math.min(.16, .07 + Math.max(.25, intensity) * .09);
      gain.gain.setValueAtTime(.001, now);
      gain.gain.linearRampToValueAtTime(amp, now + .018);
      gain.gain.exponentialRampToValueAtTime(.001, now + dur);
      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start(now, Math.random() * .8, dur + .03);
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
    const landing = phys.action?.impact || 0;
    if (landing > .34 && !this.landingLatch) {
      this.triggerLanding(landing);
      this.landingLatch = 1;
    } else if (landing < .05) {
      this.landingLatch = 0;
    }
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
