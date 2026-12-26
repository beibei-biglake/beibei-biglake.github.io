import {installParkSurface} from './park-surface.js';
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
    this.surface=installParkSurface(world);

    this.trickScore = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.comboBest = 0;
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

    if(scene)this._buildPowderZoneProps();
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
    this.combo = 0;
    this.comboTimer = 0;
    this.comboBest = 0;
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
    this.lastJumpFeature=null;
    this.nearMissCooldown=0;
  }

  isInPowderZone(x, z) {
    if (!this.powder) return false;
    const dx = (x - this.powder.center[0]) / this.powder.radiusX;
    const dz = (z - this.powder.center[2]) / this.powder.radiusZ;
    return dx * dx + dz * dz <= 1.0;
  }

  cue(p,air,touch){
    if(!this.surface)return '';
    if(!p.grounded){
      const angle=Math.round(Math.abs(p.airSpinAngle)*180/Math.PI);
      return '离地 '+air.toFixed(1)+' m　·　'+p.airTime.toFixed(2)+' s　·　转体 '+angle+'°';
    }
    if(this.isJibbing){
      const name=this.activeBox.style==='flat'?'平箱':'弧箱';
      return name+'　·　已滑 '+this.jibDistance.toFixed(1)+' m　·　'+(this.jibDistance>3.5?'保持平衡':'滑满 3.5 m');
    }
    for(const f of this.surface.features){
      const v=f.v(p.pos.x,p.pos.z);
      const distance=f.type==='jump'?f.length*.5-v:-f.length*.5-v;
      if(distance<0)continue;
      const name=f.size?f.size+' 跳台':f.style==='flat'?'平箱':'弧箱';
      const tip=f.size?(touch?'长按跳跃键':'空中按住 E'):'对准中线';
      return '0'+(f.index+1)+' / 05　'+name+'　'+Math.ceil(distance)+' m　·　'+tip;
    }
    return '终点滑出区　·　保持平衡';
  }

  triggerToast(text) {
    this.lastEventText = text;
    this.lastEventTimer = 1.69;
  }

  /**
   * 60Hz 物理步进中处理：跳台起飞、箱子上箱吸附、空中转体抓板与落地判定、林间穿树加分
   */
  update(dt, phys, input) {
    if (this.lastEventTimer > 0) this.lastEventTimer = Math.max(0, this.lastEventTimer - dt);
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (!this.comboTimer) this.combo = 0;
    }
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
        this.triggerToast('穿林疾掠  +50');
      }
    }

    // The running surface has already raised the skis. Only an outward
    // crossing of the last few centimetres can release a jump.
    const {x,z}=phys.pos;
    const f=this.surface?.near(x,z);
    const cross=f?f.u(x,z):0,along=f?f.v(x,z):0;
    const inside=f&&Math.abs(cross)<=f.width*.5;
    if(!inside||f!==phys.parkPop)phys.parkPop=null;
    phys.onBox=false;
    let slide=0;
    if(inside&&phys.grounded){
      const half=f.length*.5;
      const forward=phys.vel.x*f.sin+phys.vel.z*f.cos;
      if(f.type==='jump'){
        const gap=half-along;
        if(gap<=.075&&gap>-.08-forward*dt&&forward>3.5&&phys.speed>5.5){
          phys.grounded=false;
          phys.vel.y=f.boostVel*(phys.parkPop===f?1.25:1);
          phys.parkPop=null;
          phys.airTime=phys.airSpinAngle=0;
          this.lastJumpFeature=f;
          this.airSpinAccum=0;
          this.didGrab=this.grabBonusGiven=false;
          this.triggerToast(f.size+' 台起跳');
        }
      }else{
        const length=Math.abs(along);
        const within=1-THREE.MathUtils.smoothstep(length,half-1.2,half+2.1);
        if(phys.boardType==='snowboard'&&phys.speed>2.5)slide=within;
        if(length<=half){
          const nudge=cross*(1-Math.exp(-8.74*dt));
          phys.pos.x-=nudge*f.cos;
          phys.pos.z+=nudge*f.sin;
          phys.pos.y=this.world.supportHeight(phys.pos.x,phys.pos.z);
          phys.onBox=true;
          this.isJibbing=true;
          this.activeBox=f;
          this.jibDistance+=Math.abs(forward)*dt;
        }
      }
    }
    phys.boxSlide=slide;
    if(this.isJibbing&&!phys.onBox){
      if(this.jibDistance>3.5){
        const points=this.activeBox.style==='rainbow'?320:250;
        this.trickScore+=points;
        this.triggerToast((phys.boardType==='snowboard'?'横板滑箱':'双板直滑')+'  +'+points);
      }
      this.isJibbing=false;
      this.jibDistance=0;
      this.activeBox=null;
    }

    // 3. 空中转体 + 抓板 + 落地顺坡判定
    if (!phys.grounded) {
      this.wasAirborne = true;
      this.airSpinAccum = Math.abs(phys.airSpinAngle);
      // The player's single freestyle button already selects a readable grab
      // pose. Count that authored cue as a grab as well, so the score and the
      // animation speak the same language without adding a second key.
      const autoGrab = phys.boardType === 'snowboard' && (phys.action?.grab || 0) > .46;
      if ((input.grab || autoGrab) && phys.airTime > 0.12) {
        this.didGrab = true;
        if (!this.grabBonusGiven) {
          this.grabBonusGiven = true;
          this.triggerToast(phys.boardType === 'snowboard'
            ? `${phys.action?.trickLabel || '抓板'}  ·  保持`
            : '双板收腿  TUCK');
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
      if(!rawPts)this.lastEventTimer=0;

      if (rawPts > 0) {
        const remDeg = Math.min(deg % 180, 180 - (deg % 180));
        if (remDeg < 38) {
          this.combo += 1;
          this.comboBest = Math.max(this.comboBest, this.combo);
          this.comboTimer = 2.6;
          const multiplier = 1 + Math.min(2, (this.combo - 1) * .25);
          const points = Math.round(rawPts * multiplier);
          this.trickScore += points;
          this.speedBoostTimer = 0.85;
          const multText = multiplier > 1 ? ` ×${multiplier.toFixed(2).replace(/0+$/,'').replace(/\.$/,'')}` : '';
          this.triggerToast(`稳稳落地  ${spinLabel}${multText} +${points}`);
        } else if (remDeg < 58) {
          const reduced = Math.round(rawPts * 0.6);
          this.combo = Math.max(1, this.combo);
          this.comboTimer = 1.35;
          const multiplier = 1 + Math.min(2, (this.combo - 1) * .25);
          const points = Math.round(reduced * multiplier);
          this.trickScore += points;
          this.triggerToast(`微晃落地 ${spinLabel} +${points}`);
        } else {
          this.combo = 0;
          this.comboTimer = 0;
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
